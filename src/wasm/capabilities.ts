export interface WasmCapabilities {
  /** WebAssembly is available at all. */
  wasm: boolean
  /** Page is cross-origin isolated (COOP + COEP headers are active). */
  crossOriginIsolated: boolean
  /** Shared memory is available, required by multi-threaded WASM builds. */
  sharedArrayBuffer: boolean
  /** Native, hardware-accelerated codecs (complements WASM for decode/encode). */
  webCodecs: boolean
  /** Logical CPU cores, a hint for thread counts. */
  cores: number
}

let cached: WasmCapabilities | undefined

export function detectCapabilities(): WasmCapabilities {
  if (cached) return cached
  cached = {
    wasm: typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function',
    crossOriginIsolated: globalThis.crossOriginIsolated === true,
    sharedArrayBuffer: typeof SharedArrayBuffer === 'function',
    webCodecs: typeof globalThis.VideoDecoder === 'function',
    cores: globalThis.navigator?.hardwareConcurrency ?? 1,
  }
  return cached
}

/** Multi-threaded builds need both isolation and shared memory. */
export function canUseThreads(caps = detectCapabilities()): boolean {
  return caps.crossOriginIsolated && caps.sharedArrayBuffer && caps.cores > 1
}
