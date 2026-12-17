/// <reference lib="webworker" />
/**
 * Speech recognition worker: Whisper (encoder + merged decoder, int8)
 * through onnxruntime-web, WebGPU when it works, multi-threaded WASM
 * otherwise. Takes 16 kHz audio, streams back timed segments.
 */
import type { InferenceSession } from 'onnxruntime-web'
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import type { Backend } from '../modelStore'
import { createTokenizer, type OrtLike, type SessionLike, Whisper } from './core'
import type { FromWorker, ToWorker } from './protocol'

declare const self: DedicatedWorkerGlobalScope

let whisper: Whisper | null = null
const stopped = new Set<number>()

const post = (message: FromWorker) => self.postMessage(message)
const json = (buffer: ArrayBuffer) => JSON.parse(new TextDecoder().decode(buffer))

async function load(files: ArrayBuffer[], device: 'auto' | 'cpu') {
  const ort = await import('onnxruntime-web')
  ort.env.wasm.wasmPaths = { wasm: ortWasm }
  const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
  ort.env.wasm.numThreads = threads
  const [encoderBytes, decoderBytes, tokenizer, config, generation] = files
  let backend: Backend = 'wasm'
  let encoder: InferenceSession | null = null
  // The encoder does the heavy lifting; int8 decoders run best on the CPU.
  if (device === 'auto' && 'gpu' in navigator) {
    try {
      encoder = await ort.InferenceSession.create(encoderBytes, { executionProviders: ['webgpu'] })
      backend = 'webgpu'
    } catch (error) {
      console.warn('Captions: WebGPU unavailable, using CPU', error)
      encoder = null
    }
  }
  encoder ??= await ort.InferenceSession.create(encoderBytes, { executionProviders: ['wasm'] })
  const decoder = await ort.InferenceSession.create(decoderBytes, { executionProviders: ['wasm'] })
  whisper = new Whisper(
    ort as unknown as OrtLike,
    encoder as unknown as SessionLike,
    decoder as unknown as SessionLike,
    json(config),
    json(generation),
    createTokenizer(json(tokenizer)),
  )
  return { backend, threads }
}

async function transcribe(id: number, audio: Float32Array, language?: string) {
  if (!whisper) throw new Error('The AI model is not loaded.')
  const signal = {
    get aborted() {
      return stopped.has(id)
    },
  }
  const result = await whisper.transcribe(audio, {
    language,
    signal,
    onProgress: (done, total) => post({ type: 'progress', id, done, total }),
    onSegments: (segments) => post({ type: 'segments', id, segments }),
  })
  post({ type: 'done', id, ...result })
}

self.addEventListener('message', (event: MessageEvent<ToWorker>) => {
  const m = event.data
  if (m.type === 'load') {
    load(m.files, m.device).then(
      (info) => post({ type: 'loaded', ...info }),
      (error: Error) => post({ type: 'error', message: error.message }),
    )
  } else if (m.type === 'transcribe') {
    transcribe(m.id, m.audio, m.language)
      .catch((error: Error) =>
        post({
          type: 'error',
          id: m.id,
          message: error.message,
          aborted: error.name === 'AbortError',
        }),
      )
      .finally(() => stopped.delete(m.id))
  } else if (m.type === 'stop') {
    stopped.add(m.id)
  }
})
