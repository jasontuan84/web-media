/**
 * Background removal settings and the math behind them, without WebGL:
 * the chroma key (the shader does the same per pixel), finding the screen
 * color, and how AI masks are sampled over time. Unit-tested.
 */

export type RemovalMode = 'off' | 'chroma' | 'ai'

export interface ChromaKey {
  /** The screen color, "#rrggbb". */
  color: string
  /** How far from the key color still counts as background, 0..1. */
  similarity: number
  /** Width of the soft edge past `similarity`, 0..1. */
  smoothness: number
  /** How much of the screen's tint is taken off the subject, 0..1. */
  spill: number
}

export interface AiCutout {
  /** Grows (+) or shrinks (-) the subject's edge, -1..1. */
  edge: number
  /** Softens the mask's edge, 0..1. */
  softness: number
}

export interface BackgroundRemoval {
  mode: RemovalMode
  chroma: ChromaKey
  ai: AiCutout
}

/** Chroma green, the usual screen; values in the range OBS starts from. */
export const GREEN = '#00b140'
export const BLUE = '#0047bb'

export const defaultChroma: ChromaKey = {
  color: GREEN,
  similarity: 0.4,
  smoothness: 0.08,
  spill: 0.5,
}
export const defaultAi: AiCutout = { edge: 0, softness: 0.3 }
export const noRemoval: BackgroundRemoval = { mode: 'off', chroma: defaultChroma, ai: defaultAi }

/* Colors. */

export type Rgb = [number, number, number]

export function hexToRgb(hex: string): Rgb {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  const n = m ? Number.parseInt(m[1], 16) : 0
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export const rgbToHex = ([r, g, b]: Rgb) =>
  `#${[r, g, b]
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`

/** Chroma (Cb, Cr) of an 0..1 color, BT.601, centered on 0. Brightness is left out on purpose. */
export function chromaOf(r: number, g: number, b: number): [number, number] {
  return [-0.168736 * r - 0.331264 * g + 0.5 * b, 0.5 * r - 0.418688 * g - 0.081312 * b]
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / Math.max(1e-6, b - a)))
  return t * t * (3 - 2 * t)
}

/**
 * Opacity a pixel keeps under a chroma key, 0 (removed) to 1 (kept), and
 * its color with the screen's tint taken off. Same formulas as the shader.
 */
export function applyChroma(rgb: Rgb, key: ChromaKey): { alpha: number; rgb: Rgb } {
  const [r, g, b] = rgb.map((v) => v / 255)
  const [kr, kg, kb] = hexToRgb(key.color).map((v) => v / 255)
  const [cb, cr] = chromaOf(r, g, b)
  const [kcb, kcr] = chromaOf(kr, kg, kb)
  // Chroma distance, scaled so similarity 0..1 spans the useful range.
  const distance = Math.hypot(cb - kcb, cr - kcr) * 2
  const alpha = smoothstep(
    key.similarity * 0.5,
    key.similarity * 0.5 + key.smoothness * 0.5 + 1e-3,
    distance,
  )
  // Spill: the channel the screen is strongest in may not exceed the other two.
  let out: Rgb = [r, g, b]
  const keyChannel = kg >= kr && kg >= kb ? 1 : kb >= kr ? 2 : 0
  const others = [0, 1, 2].filter((c) => c !== keyChannel)
  const limit = Math.max(out[others[0]], out[others[1]])
  if (out[keyChannel] > limit) {
    const fixed: Rgb = [...out]
    fixed[keyChannel] = limit
    out = out.map((v, c) => v + (fixed[c] - v) * key.spill) as Rgb
  }
  return { alpha, rgb: out.map((v) => Math.round(v * 255)) as Rgb }
}

/**
 * The screen color from pixels along a frame's border: the average of the
 * strongly green or strongly blue ones, whichever there are more of. Null
 * when the border shows no screen.
 */
export function detectScreenColor(pixels: Rgb[]): string | null {
  const greens: Rgb[] = []
  const blues: Rgb[] = []
  for (const [r, g, b] of pixels) {
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    if (max < 40 || max - min < 50) continue // dark or grey
    if (g === max && g - Math.max(r, b) > 30) greens.push([r, g, b])
    else if (b === max && b - Math.max(r, g) > 30) blues.push([r, g, b])
  }
  const group = greens.length >= blues.length ? greens : blues
  // A screen fills much of the border; a few tinted pixels are not one.
  if (group.length < pixels.length * 0.25) return null
  const sum = group.reduce<Rgb>((s, p) => [s[0] + p[0], s[1] + p[1], s[2] + p[2]], [0, 0, 0])
  return rgbToHex(sum.map((v) => v / group.length) as Rgb)
}

/* AI masks. */

/** Masks are made this many times a second; the preview blends between two. */
export const MASK_FPS = 15
/** The model sees frames this big on the long side (multiples of 32). */
export const MODEL_LONG_SIDE = 512

/** Model input size for a picture: long side MODEL_LONG_SIDE, both sides multiples of 32. */
export function modelInputSize(width: number, height: number, long = MODEL_LONG_SIDE) {
  const k = long / Math.max(width, height, 1)
  const round32 = (v: number) => Math.max(32, Math.round((v * k) / 32) * 32)
  return { width: round32(width), height: round32(height) }
}

/** Mask frame indices a source range needs, with one frame of margin each side. */
export function maskFramesFor(
  from: number,
  to: number,
  mediaDuration: number,
  fps = MASK_FPS,
): number[] {
  const last = Math.max(0, Math.ceil(mediaDuration * fps) - 1)
  const first = Math.max(0, Math.floor(from * fps) - 1)
  const end = Math.min(last, Math.ceil(to * fps) + 1)
  const out: number[] = []
  for (let i = first; i <= end; i++) out.push(i)
  return out
}

/** The two mask frames around a source time and how far between them it is. */
export function maskBlend(time: number, frames: number, fps = MASK_FPS) {
  const at = Math.min(Math.max(0, time * fps), Math.max(0, frames - 1))
  const a = Math.floor(at)
  return { a, b: Math.min(frames - 1, a + 1), mix: at - a }
}
