/// <reference lib="webworker" />
/**
 * Background removal worker: MODNet portrait matting through onnxruntime-web
 * (WebGPU when it works, multi-threaded WASM otherwise). Takes RGBA frames,
 * returns one-byte foreground masks. Off the main thread, so the editor
 * stays responsive while a clip is analysed.
 */
import type { InferenceSession } from 'onnxruntime-web'
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.jsep.wasm?url'
import type { Backend } from '../modelStore'
import type { FromWorker, MatteRequest, ToWorker } from './protocol'

declare const self: DedicatedWorkerGlobalScope

type Ort = typeof import('onnxruntime-web')

let ort: Ort | null = null
let session: InferenceSession | null = null

const post = (message: FromWorker, transfer: Transferable[] = []) =>
  self.postMessage(message, transfer)

/** RGBA bytes to the planar, (x - 0.5) / 0.5 normalised tensor MODNet expects. */
function toInput(rgba: Uint8ClampedArray, pixels: number): Float32Array {
  const input = new Float32Array(3 * pixels)
  for (let i = 0; i < pixels; i++) {
    input[i] = rgba[i * 4] / 127.5 - 1
    input[pixels + i] = rgba[i * 4 + 1] / 127.5 - 1
    input[2 * pixels + i] = rgba[i * 4 + 2] / 127.5 - 1
  }
  return input
}

async function run(width: number, height: number, rgba: Uint8ClampedArray) {
  if (!session || !ort) throw new Error('The AI model is not loaded.')
  const pixels = width * height
  const tensor = new ort.Tensor('float32', toInput(rgba, pixels), [1, 3, height, width])
  const result = await session.run({ [session.inputNames[0]]: tensor })
  return result[session.outputNames[0]].data as Float32Array
}

async function load(model: ArrayBuffer, device: 'auto' | 'cpu') {
  ort ??= await import('onnxruntime-web')
  ort.env.wasm.wasmPaths = { wasm: ortWasm }
  const threads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1
  ort.env.wasm.numThreads = threads
  let backend: Backend = 'wasm'
  if (device === 'auto' && 'gpu' in navigator) {
    try {
      session = await ort.InferenceSession.create(model, { executionProviders: ['webgpu'] })
      // Check the GPU gives sane numbers before trusting it.
      const probe = new Uint8ClampedArray(64 * 64 * 4).fill(128)
      const out = await run(64, 64, probe)
      if (out.every(Number.isFinite)) backend = 'webgpu'
      else {
        await session.release()
        session = null
      }
    } catch (error) {
      console.warn('Background removal: WebGPU unavailable, using CPU', error)
      session = null
    }
  }
  if (!session) session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] })
  return { backend, threads }
}

async function matte(request: MatteRequest) {
  const out = await run(request.width, request.height, request.rgba)
  const mask = new Uint8Array(out.length)
  for (let i = 0; i < out.length; i++) mask[i] = Math.round(Math.min(1, Math.max(0, out[i])) * 255)
  post({ type: 'matte', id: request.id, mask }, [mask.buffer])
}

self.addEventListener('message', (event: MessageEvent<ToWorker>) => {
  const m = event.data
  if (m.type === 'load') {
    load(m.model, m.device).then(
      (info) => post({ type: 'loaded', ...info }),
      (error: Error) => post({ type: 'error', message: error.message }),
    )
  } else if (m.type === 'matte') {
    matte(m).catch((error: Error) => post({ type: 'error', id: m.id, message: error.message }))
  }
})
