/**
 * A downloadable AI model: fetched once with progress from our own site
 * (`pnpm models`) or a CDN, checked against its SHA-256, kept in Cache
 * Storage for offline use, and exposed as a small state machine that the
 * shared ModelCard renders. The caller loads the bytes into its own worker.
 */
import { useSyncExternalStore } from 'react'

export type ModelSource = 'site' | 'cdn'
export type Backend = 'webgpu' | 'wasm'

export interface ModelInfo {
  name: string
  bytes: number
  sha256: string
  /** Tried in order; same file, same checksum. */
  sources: { id: ModelSource; url: string }[]
  /** Cache Storage key, the same whichever source the file came from. */
  cacheKey: string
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

export interface ModelStore {
  info: ModelInfo
  getState: () => ModelState
  useState: () => ModelState
  /** Looks for a copy downloaded on an earlier visit. */
  check: () => Promise<void>
  /**
   * Downloads (if needed), then hands the bytes to `load`, which builds the
   * inference session and reports its backend. Safe to call repeatedly.
   */
  install: (
    load: (model: ArrayBuffer) => Promise<{ backend: Backend; threads: number }>,
  ) => Promise<void>
  cancel: () => void
  /** Deletes the copy in this browser; `unload` frees the session. */
  remove: (unload?: () => void) => Promise<void>
  /** The loaded model stopped working (its worker crashed). */
  fail: (message: string) => void
}

export function createModelStore(info: ModelInfo): ModelStore {
  let state: ModelState = { status: 'checking' }
  const listeners = new Set<() => void>()
  const set = (next: ModelState) => {
    state = next
    for (const l of listeners) l()
  }
  let installing: Promise<void> | null = null
  let abort: AbortController | null = null

  async function download(source: { id: ModelSource; url: string }) {
    abort = new AbortController()
    const response = await fetch(source.url, { signal: abort.signal })
    const type = response.headers.get('content-type') ?? ''
    // A missing file on our own site comes back as the SPA's index.html.
    if (!response.ok || !response.body || type.includes('text/html')) {
      throw new SourceMissing(`${source.id}: HTTP ${response.status} ${type}`)
    }
    const total = Number(response.headers.get('content-length')) || info.bytes
    if (total !== info.bytes) throw new SourceMissing(`${source.id}: unexpected size ${total}`)
    const startedAt = performance.now()
    const bytes = new Uint8Array(total)
    let loaded = 0
    let lastPaint = 0
    const reader = response.body.getReader()
    set({ status: 'downloading', loaded, total, startedAt, source: source.id })
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (loaded + value.length > total)
        throw new Error('The model download is larger than expected.')
      bytes.set(value, loaded)
      loaded += value.length
      if (performance.now() - lastPaint > 100) {
        lastPaint = performance.now()
        set({ status: 'downloading', loaded, total, startedAt, source: source.id })
      }
    }
    if (loaded !== total) throw new Error('The model download was interrupted. Try again.')
    set({ status: 'verifying', source: source.id })
    const digest = toHex(await crypto.subtle.digest('SHA-256', bytes))
    if (digest !== info.sha256)
      throw new Error(`The model from ${source.id} failed its integrity check.`)
    return bytes
  }

  async function fetchModel(): Promise<ArrayBuffer> {
    const cache = await caches.open(CACHE)
    const cached = await cache.match(info.cacheKey)
    if (cached) return cached.arrayBuffer()
    let lastError: unknown
    for (const source of info.sources) {
      try {
        const bytes = await download(source)
        await cache.put(
          info.cacheKey,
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

  return {
    info,
    getState: () => state,
    useState: () =>
      useSyncExternalStore(
        (l) => {
          listeners.add(l)
          return () => listeners.delete(l)
        },
        () => state,
      ),
    async check() {
      if (state.status !== 'checking' && state.status !== 'absent') return
      try {
        const hit = await (await caches.open(CACHE)).match(info.cacheKey)
        set({ status: hit ? 'cached' : 'absent' })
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
    async remove(unload) {
      abort?.abort()
      unload?.()
      await (await caches.open(CACHE)).delete(info.cacheKey)
      set({ status: 'absent' })
    },
  }
}
