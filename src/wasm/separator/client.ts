/**
 * Main-thread side of the vocal separator: installs the AI model (download
 * with progress, kept in Cache Storage so it is fetched once), owns the
 * worker, and runs separations.
 */
import { useSyncExternalStore } from 'react'
import type { CenterOptions } from '@/lib/dsp/center'
import type { KeyAnalysis } from '@/lib/dsp/key'
import type { AiOptions, Backend, Engine, FromWorker, ToWorker } from './protocol'

export type ModelSource = 'site' | 'cdn'

export const MODEL = {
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
  ] as { id: ModelSource; url: string }[],
  /** Cache Storage key, the same whichever source the file came from. */
  cacheKey: '/models/htdemucs_fp16weights.onnx',
}
const CACHE = 'webmedia-models-v1'

export type ModelState =
  | { status: 'checking' }
  /** Not downloaded yet. */
  | { status: 'absent' }
  /** Downloaded earlier; loads from this device without network. */
  | { status: 'cached' }
  | { status: 'downloading'; loaded: number; total: number; startedAt: number; source: ModelSource }
  /** Checking the SHA-256 of the downloaded file. */
  | { status: 'verifying'; source: ModelSource }
  /** Building the inference session (and testing the GPU). */
  | { status: 'installing' }
  | { status: 'ready'; backend: Backend; threads: number }
  | { status: 'error'; message: string }

let state: ModelState = { status: 'checking' }
const listeners = new Set<() => void>()
const setState = (next: ModelState) => {
  state = next
  for (const l of listeners) l()
}

export const getModelState = (): ModelState => state

export function useModelState(): ModelState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

let worker: Worker | null = null
let installing: Promise<void> | null = null
let downloadAbort: AbortController | null = null
/** Where this session's copy came from, for display. */
let modelSource: ModelSource | 'cache' = 'cache'
export const getModelSource = () => modelSource

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./separator.worker.ts', import.meta.url), { type: 'module' })
    worker.addEventListener('error', (event) => {
      setState({ status: 'error', message: event.message || 'The AI worker crashed.' })
      worker?.terminate()
      worker = null
    })
  }
  return worker
}

const send = (message: ToWorker, transfer: Transferable[] = []) =>
  getWorker().postMessage(message, transfer)

/** Looks for a model downloaded on an earlier visit. */
export async function checkModel(): Promise<void> {
  if (state.status !== 'checking' && state.status !== 'absent') return
  try {
    const hit = await (await caches.open(CACHE)).match(MODEL.cacheKey)
    setState({ status: hit ? 'cached' : 'absent' })
  } catch {
    setState({ status: 'absent' })
  }
}

const toHex = (buffer: ArrayBuffer) =>
  [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')

/** Thrown when a source does not have the model; the next source is tried. */
class SourceMissing extends Error {}

async function download(source: {
  id: ModelSource
  url: string
}): Promise<Uint8Array<ArrayBuffer>> {
  downloadAbort = new AbortController()
  const response = await fetch(source.url, { signal: downloadAbort.signal })
  const type = response.headers.get('content-type') ?? ''
  // A missing file on our own site comes back as the SPA's index.html.
  if (!response.ok || !response.body || type.includes('text/html')) {
    throw new SourceMissing(`${source.id}: HTTP ${response.status} ${type}`)
  }
  const total = Number(response.headers.get('content-length')) || MODEL.bytes
  if (total !== MODEL.bytes) throw new SourceMissing(`${source.id}: unexpected size ${total}`)
  const startedAt = performance.now()
  const bytes = new Uint8Array(total)
  let loaded = 0
  let lastPaint = 0
  const reader = response.body.getReader()
  setState({ status: 'downloading', loaded, total, startedAt, source: source.id })
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (loaded + value.length > total)
      throw new Error('The model download is larger than expected.')
    bytes.set(value, loaded)
    loaded += value.length
    if (performance.now() - lastPaint > 100) {
      lastPaint = performance.now()
      setState({ status: 'downloading', loaded, total, startedAt, source: source.id })
    }
  }
  if (loaded !== total) throw new Error('The model download was interrupted. Try again.')
  setState({ status: 'verifying', source: source.id })
  const digest = toHex(await crypto.subtle.digest('SHA-256', bytes))
  if (digest !== MODEL.sha256)
    throw new Error(`The model from ${source.id} failed its integrity check.`)
  return bytes
}

async function fetchModel(): Promise<ArrayBuffer> {
  const cache = await caches.open(CACHE)
  const cached = await cache.match(MODEL.cacheKey)
  if (cached) return cached.arrayBuffer()

  let lastError: unknown
  for (const source of MODEL.sources) {
    try {
      const bytes = await download(source)
      modelSource = source.id
      await cache.put(
        MODEL.cacheKey,
        new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }),
      )
      return bytes.buffer
    } catch (error) {
      if ((error as Error).name === 'AbortError') throw error
      lastError = error
      console.warn('Vocal isolator: model source failed, trying the next one', error)
    }
  }
  throw lastError instanceof SourceMissing
    ? new Error('The AI model could not be downloaded. Check your connection and try again.')
    : lastError
}

/** Downloads (if needed) and loads the AI model. Safe to call repeatedly. */
export function installModel(device: 'auto' | 'cpu' = 'auto'): Promise<void> {
  if (state.status === 'ready') return Promise.resolve()
  installing ??= (async () => {
    try {
      const model = await fetchModel()
      setState({ status: 'installing' })
      const w = getWorker()
      const loaded = new Promise<void>((resolve, reject) => {
        const onMessage = (event: MessageEvent<FromWorker>) => {
          const m = event.data
          if (m.type === 'loaded') {
            w.removeEventListener('message', onMessage)
            setState({ status: 'ready', backend: m.backend, threads: m.threads })
            resolve()
          } else if (m.type === 'error' && m.id === undefined) {
            w.removeEventListener('message', onMessage)
            reject(new Error(m.message))
          }
        }
        w.addEventListener('message', onMessage)
      })
      send({ type: 'load', model, device }, [model])
      await loaded
    } catch (error) {
      if ((error as Error).name === 'AbortError') {
        setState({ status: 'absent' })
      } else {
        setState({ status: 'error', message: (error as Error).message })
      }
      throw error
    } finally {
      installing = null
      downloadAbort = null
    }
  })()
  return installing
}

export function cancelDownload() {
  downloadAbort?.abort()
}

/** Removes the model from this browser and frees its memory. */
export async function removeModel(): Promise<void> {
  cancelDownload()
  worker?.terminate()
  worker = null
  await (await caches.open(CACHE)).delete(MODEL.cacheKey)
  setState({ status: 'absent' })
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
