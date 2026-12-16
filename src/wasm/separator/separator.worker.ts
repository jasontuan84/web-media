/// <reference lib="webworker" />
/**
 * Vocal separation worker: HT-Demucs through onnxruntime-web (WebGPU when it
 * works, multi-threaded WASM otherwise), the Fast center-extraction engine,
 * and key detection. Runs off the main thread so the page stays responsive.
 */
import type { InferenceSession, Tensor } from 'onnxruntime-web'
// The default bundle (JSEP build) has the float64 kernels this graph needs
// (its iSTFT) and runs both the WebGPU and the WASM execution providers.
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import { extractCenter } from '@/lib/dsp/center'
import { analyzeKey } from '@/lib/dsp/key'
import { chunkWindow, planChunks } from '@/lib/dsp/overlap'
import {
  type Backend,
  type FromWorker,
  SEGMENT,
  type SeparateRequest,
  type ToWorker,
} from './protocol'

declare const self: DedicatedWorkerGlobalScope

type Ort = typeof import('onnxruntime-web')

let ort: Ort | null = null
let session: InferenceSession | null = null
let backend: Backend = 'wasm'
const cancelled = new Set<number>()

const post = (message: FromWorker, transfer: Transferable[] = []) =>
  self.postMessage(message, transfer)

class Cancelled extends Error {}

/**
 * Graph optimisation must stay off: constant folding turns the fp16 weights
 * into extra fp32 copies and the session no longer fits in 32-bit WASM memory.
 * Measured: ~4 s per 7.8 s chunk with 4 threads either way.
 */
const SESSION_OPTIONS = {
  graphOptimizationLevel: 'disabled',
  enableCpuMemArena: false,
} as const

async function createSession(model: ArrayBuffer, device: 'auto' | 'cpu') {
  ort ??= await import('onnxruntime-web')
  ort.env.wasm.wasmPaths = { wasm: ortWasm }
  const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
  ort.env.wasm.numThreads = threads

  const gpu = device === 'auto' && 'gpu' in navigator
  if (gpu) {
    try {
      const candidate = await ort.InferenceSession.create(model, {
        executionProviders: ['webgpu'],
        ...SESSION_OPTIONS,
      })
      // Some GPUs produce NaN with this graph: check a quiet test chunk first.
      const probe = new Float32Array(2 * SEGMENT)
      for (let i = 0; i < probe.length; i++) probe[i] = 0.05 * Math.sin(i / 20)
      const out = await candidate.run({
        [candidate.inputNames[0]]: new ort.Tensor('float32', probe, [1, 2, SEGMENT]),
      })
      const data = out[candidate.outputNames[0]].data as Float32Array
      if (data.every(Number.isFinite)) {
        session = candidate
        backend = 'webgpu'
        return { backend, threads }
      }
      await candidate.release()
    } catch (error) {
      console.warn('Vocal isolator: WebGPU unavailable, using CPU', error)
    }
  }
  session = await ort.InferenceSession.create(model, {
    executionProviders: ['wasm'],
    ...SESSION_OPTIONS,
  })
  backend = 'wasm'
  return { backend, threads }
}

/** Runs HT-Demucs over the whole track; returns vocals and the other three stems summed. */
async function runDemucs(request: SeparateRequest) {
  if (!session || !ort) throw new Error('The AI model is not loaded.')
  const { left, right, ai, id } = request
  const total = left.length

  // Whole-track normalisation, as Demucs does before splitting into chunks.
  let mean = 0
  for (let i = 0; i < total; i++) mean += (left[i] + right[i]) / 2
  mean /= total || 1
  let variance = 0
  for (let i = 0; i < total; i++) variance += ((left[i] + right[i]) / 2 - mean) ** 2
  const std = Math.sqrt(variance / (total || 1)) || 1

  const vocals = [new Float32Array(total), new Float32Array(total)]
  const others = [new Float32Array(total), new Float32Array(total)]
  const passes = Math.max(1, Math.round(ai.passes))
  const window = chunkWindow(SEGMENT, ai.overlap)
  const input = new Float32Array(2 * SEGMENT)
  let done = 0

  for (let pass = 0; pass < passes; pass++) {
    // Later passes shift the input so chunk edges fall elsewhere (Demucs "shifts").
    const shift = Math.round((pass * 0.37 * SEGMENT) / passes)
    const length = total + shift
    const chunks = planChunks(length, SEGMENT, ai.overlap)
    const weight = new Float32Array(total)
    const passVocals = [new Float32Array(total), new Float32Array(total)]
    const passOthers = [new Float32Array(total), new Float32Array(total)]
    const all = chunks.length * passes

    for (const chunk of chunks) {
      if (cancelled.has(id)) throw new Cancelled()
      input.fill(0)
      for (let i = 0; i < chunk.length; i++) {
        const src = chunk.offset + i - shift
        if (src < 0 || src >= total) continue
        input[i] = (left[src] - mean) / std
        input[SEGMENT + i] = (right[src] - mean) / std
      }
      const feeds: Record<string, Tensor> = {
        [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 2, SEGMENT]),
      }
      const result = await session.run(feeds)
      const stems = result[session.outputNames[0]].data as Float32Array
      // Layout (1, 4, 2, SEGMENT): drums, bass, other, vocals.
      const at = (stem: number, channel: number, i: number) =>
        stems[(stem * 2 + channel) * SEGMENT + i]
      for (let i = 0; i < chunk.length; i++) {
        const dst = chunk.offset + i - shift
        if (dst < 0 || dst >= total) continue
        const w = window[i]
        weight[dst] += w
        for (let c = 0; c < 2; c++) {
          passVocals[c][dst] += w * at(3, c, i)
          passOthers[c][dst] += w * (at(0, c, i) + at(1, c, i) + at(2, c, i))
        }
      }
      result[session.outputNames[0]].dispose?.()
      done++
      post({ type: 'progress', id, stage: 'separating', ratio: done / all })
    }
    for (let c = 0; c < 2; c++) {
      for (let i = 0; i < total; i++) {
        const w = weight[i] > 1e-8 ? weight[i] : 1
        vocals[c][i] += (passVocals[c][i] / w) * (std / passes)
        others[c][i] += (passOthers[c][i] / w) * (std / passes)
      }
    }
  }

  const source = [left, right]
  const music =
    ai.music === 'minus' ? source.map((x, c) => x.map((v, i) => v - vocals[c][i])) : others
  return {
    vocals: vocals as [Float32Array, Float32Array],
    music: music as [Float32Array, Float32Array],
  }
}

async function separate(request: SeparateRequest) {
  const { id } = request
  try {
    const { vocals, music } =
      request.engine === 'ai'
        ? await runDemucs(request)
        : extractCenter(request.left, request.right, request.sampleRate, request.fast, (ratio) =>
            post({ type: 'progress', id, stage: 'separating', ratio }),
          )
    if (cancelled.has(id)) throw new Cancelled()

    let key = null
    if (request.analyzeKey) {
      post({ type: 'progress', id, stage: 'analyzing', ratio: 0 })
      const mono = (pair: Float32Array[]) => pair[0].map((v, i) => (v + pair[1][i]) / 2)
      key = analyzeKey(mono(vocals), mono(music), request.sampleRate)
    }
    post({ type: 'done', id, vocals, music, key }, [
      vocals[0].buffer,
      vocals[1].buffer,
      music[0].buffer,
      music[1].buffer,
    ])
  } catch (error) {
    if (error instanceof Cancelled) post({ type: 'cancelled', id })
    else
      post({ type: 'error', id, message: error instanceof Error ? error.message : String(error) })
  } finally {
    cancelled.delete(id)
  }
}

self.onmessage = async (event: MessageEvent<ToWorker>) => {
  const message = event.data
  switch (message.type) {
    case 'load':
      try {
        await session?.release()
        session = null
        const info = await createSession(message.model, message.device)
        post({ type: 'loaded', ...info })
      } catch (error) {
        post({ type: 'error', message: error instanceof Error ? error.message : String(error) })
      }
      break
    case 'separate':
      void separate(message)
      break
    case 'cancel':
      cancelled.add(message.id)
      break
  }
}
