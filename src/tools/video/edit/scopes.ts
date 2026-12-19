/**
 * Scopes of the frame on screen: RGB and luminance histograms, clipped
 * shares, a luminance waveform and a vectorscope, all from one small copy
 * of the finished frame. The math is pure and unit-tested; a tiny store
 * hands the latest result from the preview to the Adjust panel.
 */
import { useSyncExternalStore } from 'react'

export const WAVE_W = 120
export const WAVE_H = 64
export const VECTOR_SIZE = 72

export interface Scopes {
  r: Uint32Array
  g: Uint32Array
  b: Uint32Array
  luma: Uint32Array
  /** Share of pixels crushed to black (any channel at 0 with luma ≤ 2/255) and blown to white. */
  clipLow: number
  clipHigh: number
  /** WAVE_W columns × WAVE_H luminance rows, top row brightest. */
  waveform: Uint32Array
  /** VECTOR_SIZE² cells, Cb right, Cr up. */
  vector: Uint32Array
  /** Pixels counted. */
  total: number
}

/** Scopes of RGBA pixels (bottom row first, as read from WebGL). */
export function computeScopes(pixels: Uint8Array, width: number, height: number): Scopes {
  const r = new Uint32Array(256)
  const g = new Uint32Array(256)
  const b = new Uint32Array(256)
  const luma = new Uint32Array(256)
  const waveform = new Uint32Array(WAVE_W * WAVE_H)
  const vector = new Uint32Array(VECTOR_SIZE * VECTOR_SIZE)
  let low = 0
  let high = 0
  const total = width * height
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const R = pixels[i]
      const G = pixels[i + 1]
      const B = pixels[i + 2]
      r[R]++
      g[G]++
      b[B]++
      const L = Math.round(0.2126 * R + 0.7152 * G + 0.0722 * B)
      luma[L]++
      if (L <= 2) low++
      if (R >= 254 || G >= 254 || B >= 254) high++
      const col = Math.min(WAVE_W - 1, Math.floor((x / width) * WAVE_W))
      const row = WAVE_H - 1 - Math.min(WAVE_H - 1, Math.floor((L / 256) * WAVE_H))
      waveform[row * WAVE_W + col]++
      const cb = -0.1146 * R - 0.3854 * G + 0.5 * B
      const cr = 0.5 * R - 0.4542 * G - 0.0458 * B
      // ±128 maps to the whole square; most colors sit well inside.
      const vx = Math.min(
        VECTOR_SIZE - 1,
        Math.max(0, Math.floor(((cb + 128) / 256) * VECTOR_SIZE)),
      )
      const vy = Math.min(
        VECTOR_SIZE - 1,
        Math.max(0, Math.floor(((128 - cr) / 256) * VECTOR_SIZE)),
      )
      vector[vy * VECTOR_SIZE + vx]++
    }
  }
  return {
    r,
    g,
    b,
    luma,
    clipLow: total ? low / total : 0,
    clipHigh: total ? high / total : 0,
    waveform,
    vector,
    total,
  }
}

/* The latest scopes, shared between the preview and the panel. */

let latest: Scopes | null = null
const listeners = new Set<() => void>()

export function publishScopes(s: Scopes | null) {
  latest = s
  for (const l of listeners) l()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export const useScopes = () => useSyncExternalStore(subscribe, () => latest)
