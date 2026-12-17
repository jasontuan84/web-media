/**
 * Main-thread side of the vocal separator: installs the AI model (download
 * with progress, kept in Cache Storage so it is fetched once), owns the
 * worker, and runs separations.
 */
import type { CenterOptions } from '@/lib/dsp/center'
import type { KeyAnalysis } from '@/lib/dsp/key'
import { createModelStore } from '../modelStore'
import type { AiOptions, Engine, FromWorker, ToWorker } from './protocol'

export type { ModelState } from '../modelStore'

/** HT-Demucs v4 (MIT, facebookresearch/demucs), ONNX export with STFT in the graph. */
export const separatorModel = createModelStore({
  name: 'HT-Demucs v4',
  bytes: 165_612_636,
  sha256: 'd05c269d0178d2a72ad484b10b11dd370193fc923201c3b27a99f848745db70a',
  /** Tried in order: our own copy (`pnpm models`), then Hugging Face. Same file, same checksum. */
  sources: [
    { id: 'site', url: '/models/htdemucs_fp16weights.onnx' },
    {
      id: 'cdn',
      url: 'https://huggingface.co/StemSplitio/htdemucs-onnx/resolve/main/htdemucs_fp16weights.onnx',
    },
  ],
  cacheKey: '/models/htdemucs_fp16weights.onnx',
})

export const MODEL = separatorModel.info
export const getModelState = separatorModel.getState
export const useModelState = separatorModel.useState
/** Looks for a model downloaded on an earlier visit. */
export const checkModel = separatorModel.check
export const cancelDownload = separatorModel.cancel

let worker: Worker | null = null

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./separator.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('error', (event) => {
      separatorModel.fail(event.message || 'The AI worker crashed.')
      worker?.terminate()
      worker = null
    })
  }
  return worker
}

const send = (message: ToWorker, transfer: Transferable[] = []) =>
  getWorker().postMessage(message, transfer)

/** Downloads (if needed) and loads the AI model. Safe to call repeatedly. */
export function installModel(device: 'auto' | 'cpu' = 'auto'): Promise<void> {
  return separatorModel.install(
    (model) =>
      new Promise((resolve, reject) => {
        const w = getWorker()
        const onMessage = (event: MessageEvent<FromWorker>) => {
          const m = event.data
          if (m.type === 'loaded') {
            w.removeEventListener('message', onMessage)
            resolve({ backend: m.backend, threads: m.threads })
          } else if (m.type === 'error' && m.id === undefined) {
            w.removeEventListener('message', onMessage)
            reject(new Error(m.message))
          }
        }
        w.addEventListener('message', onMessage)
        send({ type: 'load', model, device }, [model])
      }),
  )
}

/** Removes the model from this browser and frees its memory. */
export function removeModel(): Promise<void> {
  return separatorModel.remove(() => {
    worker?.terminate()
    worker = null
  })
}

export interface SeparateOptions {
  engine: Engine
  ai: AiOptions
  fast: CenterOptions
  analyzeKey: boolean
  onProgress?: (stage: 'separating' | 'analyzing', ratio: number) => void
  signal?: AbortSignal
}

export interface Separation {
  vocals: [Float32Array, Float32Array]
  music: [Float32Array, Float32Array]
  key: KeyAnalysis | null
}

let nextId = 1

/** Separates a stereo track. The AI engine needs installModel() first. */
export function separate(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  options: SeparateOptions,
): Promise<Separation> {
  const id = nextId++
  const w = getWorker()
  return new Promise((resolve, reject) => {
    const onMessage = (event: MessageEvent<FromWorker>) => {
      const m = event.data
      if (!('id' in m) || m.id !== id) return
      if (m.type === 'progress') return options.onProgress?.(m.stage, m.ratio)
      w.removeEventListener('message', onMessage)
      options.signal?.removeEventListener('abort', onAbort)
      if (m.type === 'done') resolve({ vocals: m.vocals, music: m.music, key: m.key })
      else if (m.type === 'cancelled') reject(new DOMException('Cancelled', 'AbortError'))
      else if (m.type === 'error') reject(new Error(m.message))
    }
    const onAbort = () => send({ type: 'cancel', id })
    options.signal?.addEventListener('abort', onAbort)
    w.addEventListener('message', onMessage)
    send(
      {
        type: 'separate',
        id,
        engine: options.engine,
        left,
        right,
        sampleRate,
        ai: options.ai,
        fast: options.fast,
        analyzeKey: options.analyzeKey,
      },
      [left.buffer, right.buffer],
    )
  })
}
