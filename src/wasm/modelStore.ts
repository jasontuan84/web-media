/**
 * A downloadable AI model: fetched once with progress from our own site
 * (`pnpm models`) or a CDN, checked against its SHA-256, kept in Cache
 * Storage for offline use, and exposed as a small state machine that the
 * shared ModelCard renders. The caller loads the bytes into its own worker.
 */
import { useSyncExternalStore } from 'react'

export type ModelSource = 'site' | 'cdn'
export type Backend = 'webgpu' | 'wasm'

export interface ModelFile {
  bytes: number
  sha256: string
  /** Tried in order; same file, same checksum. */
  sources: { id: ModelSource; url: string }[]
  /** Cache Storage key, the same whichever source the file came from. */
  cacheKey: string
}

export interface ModelInfo extends ModelFile {
  name: string
}

/** A model made of several files (weights, tokenizer, configs), downloaded as one. */
export interface ModelBundleInfo {
  name: string
  /** All files together. */
  bytes: number
  files: ModelFile[]
}

export type ModelState =
  | { status: 'checking' }
  | { status: 'absent' }
  | { status: 'cached' }
  | { status: 'downloading'; loaded: number; total: number; startedAt: number; source: ModelSource }
  | { status: 'verifying'; source: ModelSource }
  | { status: 'installing' }
  | { status: 'ready'; backend: Backend; threads: number }
  | { status: 'error'; message: string }

const CACHE = 'webmedia-models-v1'

/** Thrown when a source does not have the model; the next source is tried. */
class SourceMissing extends Error {}

const toHex = (buffer: ArrayBuffer) =>
  [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')

export interface ModelStore<Info = ModelInfo, Payload = ArrayBuffer> {
  info: Info
  getState: () => ModelState
  useState: () => ModelState
  /** Calls the listener on every state change; returns the unsubscribe. */
  subscribe: (listener: () => void) => () => void
  /** Looks for a copy downloaded on an earlier visit. */
  check: () => Promise<void>
  /**
   * Downloads (if needed), then hands the bytes to `load`, which builds the
   * inference session and reports its backend. Safe to call repeatedly.
   */
  install: (
    load: (model: Payload) => Promise<{ backend: Backend; threads: number }>,
  ) => Promise<void>
  cancel: () => void
  /** Deletes the copy in this browser; `unload` frees the session. */
  remove: (unload?: () => void) => Promise<void>
  /** The loaded model stopped working (its worker crashed). */
  fail: (message: string) => void
  /** The session was freed on purpose; the files stay saved. */
  unloaded: () => void
}

export function createModelStore(info: ModelInfo): ModelStore {
  const bundle = createModelBundle({ name: info.name, bytes: info.bytes, files: [info] })
  return {
    ...bundle,
    info,
    install: (load) => bundle.install((files) => load(files[0])),
  }
}

export function createModelBundle(
  info: ModelBundleInfo,
): ModelStore<ModelBundleInfo, ArrayBuffer[]> {
  let state: ModelState = { status: 'checking' }
  const listeners = new Set<() => void>()
  const set = (next: ModelState) => {
    state = next
    for (const l of listeners) l()
  }
  let installing: Promise<void> | null = null
  let abort: AbortController | null = null

  /** Bytes of the bundle already down (earlier files), and when the download began. */
  let progress = { before: 0, startedAt: 0 }

  async function download(file: ModelFile, source: { id: ModelSource; url: string }) {
    abort = new AbortController()
    const response = await fetch(source.url, { signal: abort.signal })
    const type = response.headers.get('content-type') ?? ''
    // A missing file on our own site comes back as the SPA's index.html.
    if (!response.ok || !response.body || type.includes('text/html')) {
      throw new SourceMissing(`${source.id}: HTTP ${response.status} ${type}`)
    }
    const header = Number(response.headers.get('content-length'))
    // Compressed responses report the compressed length; trust only an exact one.
    if (header && header !== file.bytes && !response.headers.get('content-encoding')) {
      throw new SourceMissing(`${source.id}: unexpected size ${header}`)
    }
    const total = info.bytes
    const bytes = new Uint8Array(file.bytes)
    let loaded = 0
    let lastPaint = 0
    const reader = response.body.getReader()
    const paint = () =>
      set({
        status: 'downloading',
        loaded: progress.before + loaded,
        total,
        startedAt: progress.startedAt,
        source: source.id,
      })
    paint()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (loaded + value.length > file.bytes)
        throw new SourceMissing(`${source.id}: the file is larger than expected`)
      bytes.set(value, loaded)
      loaded += value.length
      if (performance.now() - lastPaint > 100) {
        lastPaint = performance.now()
        paint()
      }
    }
    if (loaded !== file.bytes) throw new Error('The model download was interrupted. Try again.')
    set({ status: 'verifying', source: source.id })
    const digest = toHex(await crypto.subtle.digest('SHA-256', bytes))
    if (digest !== file.sha256)
      throw new SourceMissing(`The model from ${source.id} failed its integrity check.`)
    return bytes
  }

  async function fetchFile(cache: Cache, file: ModelFile): Promise<ArrayBuffer> {
    const cached = await cache.match(file.cacheKey)
    if (cached) return cached.arrayBuffer()
    let lastError: unknown
    for (const source of file.sources) {
      try {
        const bytes = await download(file, source)
        await cache.put(
          file.cacheKey,
          new Response(bytes, { headers: { 'content-type': 'application/octet-stream' } }),
        )
        return bytes.buffer
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error
        lastError = error
        console.warn(`${info.name}: model source failed, trying the next one`, error)
      }
    }
    throw lastError instanceof SourceMissing
      ? new Error('The AI model could not be downloaded. Check your connection and try again.')
      : lastError
  }

  async function fetchModel(): Promise<ArrayBuffer[]> {
    const cache = await caches.open(CACHE)
    progress = { before: 0, startedAt: performance.now() }
    const out: ArrayBuffer[] = []
    for (const file of info.files) {
      out.push(await fetchFile(cache, file))
      progress.before += file.bytes
    }
    return out
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }

  return {
    info,
    getState: () => state,
    subscribe,
    useState: () => useSyncExternalStore(subscribe, () => state),
    async check() {
      if (state.status !== 'checking' && state.status !== 'absent') return
      try {
        const cache = await caches.open(CACHE)
        const hits = await Promise.all(info.files.map((f) => cache.match(f.cacheKey)))
        set({ status: hits.every(Boolean) ? 'cached' : 'absent' })
      } catch {
        set({ status: 'absent' })
      }
    },
    install(load) {
      if (state.status === 'ready') return Promise.resolve()
      installing ??= (async () => {
        try {
          const model = await fetchModel()
          set({ status: 'installing' })
          const { backend, threads } = await load(model)
          set({ status: 'ready', backend, threads })
        } catch (error) {
          if ((error as Error).name === 'AbortError') set({ status: 'absent' })
          else set({ status: 'error', message: (error as Error).message })
          throw error
        } finally {
          installing = null
          abort = null
        }
      })()
      return installing
    },
    cancel() {
      abort?.abort()
    },
    fail(message) {
      set({ status: 'error', message })
    },
    unloaded() {
      if (state.status === 'ready') set({ status: 'cached' })
    },
    async remove(unload) {
      abort?.abort()
      unload?.()
      const cache = await caches.open(CACHE)
      await Promise.all(info.files.map((f) => cache.delete(f.cacheKey)))
      set({ status: 'absent' })
    },
  }
}
