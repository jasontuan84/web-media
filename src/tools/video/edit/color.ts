/**
 * Adjust: the hand grade of a clip or an adjustment layer. Basic light and
 * color, tone curves, HSL by hue band, three color wheels, an imported LUT
 * and detail. Everything here is pure and unit-tested; the clip shader runs
 * the math in this order: Basic, the Filter look, Curves, Wheels, HSL, LUT,
 * then vignette and grain.
 */

/** Basic sliders, all -100..100 except exposure (stops, -4..4). */
export interface BasicAdjust {
  exposure: number
  contrast: number
  highlights: number
  shadows: number
  whites: number
  blacks: number
  temperature: number
  tint: number
  vibrance: number
  saturation: number
  clarity: number
  dehaze: number
  /** 0..100 */
  sharpen: number
  /** -100 (dark corners) .. 100 (light corners). */
  vignette: number
  /** 0..100 */
  grain: number
}

export type BasicKey = keyof BasicAdjust
export type BasicGroup = 'light' | 'color' | 'detail'

export const basicGroups: { id: BasicGroup; name: string; keys: BasicKey[] }[] = [
  {
    id: 'light',
    name: 'Light',
    keys: ['exposure', 'contrast', 'highlights', 'shadows', 'whites', 'blacks'],
  },
  { id: 'color', name: 'Color', keys: ['temperature', 'tint', 'vibrance', 'saturation'] },
  { id: 'detail', name: 'Detail', keys: ['clarity', 'dehaze', 'sharpen', 'vignette', 'grain'] },
]

export const basicLabels: Record<BasicKey, string> = {
  exposure: 'Exposure',
  contrast: 'Contrast',
  highlights: 'Highlights',
  shadows: 'Shadows',
  whites: 'Whites',
  blacks: 'Blacks',
  temperature: 'Temperature',
  tint: 'Tint',
  vibrance: 'Vibrance',
  saturation: 'Saturation',
  clarity: 'Clarity',
  dehaze: 'Dehaze',
  sharpen: 'Sharpen',
  vignette: 'Vignette',
  grain: 'Grain',
}

/** Slider range of each Basic value. */
export function basicRange(key: BasicKey): { min: number; max: number; step: number } {
  if (key === 'exposure') return { min: -4, max: 4, step: 0.01 }
  if (key === 'sharpen' || key === 'grain') return { min: 0, max: 100, step: 1 }
  return { min: -100, max: 100, step: 1 }
}

export const neutralBasic: BasicAdjust = {
  exposure: 0,
  contrast: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  temperature: 0,
  tint: 0,
  vibrance: 0,
  saturation: 0,
  clarity: 0,
  dehaze: 0,
  sharpen: 0,
  vignette: 0,
  grain: 0,
}

/* Curves. */

/** A curve point, input and output both 0..1. */
export type CurvePoint = [number, number]
export type CurveChannel = 'luma' | 'red' | 'green' | 'blue'
export const curveChannels: CurveChannel[] = ['luma', 'red', 'green', 'blue']
export type Curves = Record<CurveChannel, CurvePoint[]>

export const LINEAR: CurvePoint[] = [
  [0, 0],
  [1, 1],
]
export const MAX_CURVE_POINTS = 8

export const neutralCurves: Curves = { luma: LINEAR, red: LINEAR, green: LINEAR, blue: LINEAR }

export const curvePresets: { id: string; name: string; points: CurvePoint[] }[] = [
  { id: 'linear', name: 'Linear', points: LINEAR },
  {
    id: 's-curve',
    name: 'S-curve',
    points: [
      [0, 0],
      [0.25, 0.18],
      [0.75, 0.84],
      [1, 1],
    ],
  },
  {
    id: 'matte',
    name: 'Matte',
    points: [
      [0, 0.1],
      [0.3, 0.3],
      [0.75, 0.78],
      [1, 0.94],
    ],
  },
  {
    id: 'brighten',
    name: 'Brighten',
    points: [
      [0, 0],
      [0.45, 0.58],
      [1, 1],
    ],
  },
  {
    id: 'darken',
    name: 'Darken',
    points: [
      [0, 0],
      [0.55, 0.42],
      [1, 1],
    ],
  },
]

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Points sorted by input, inside 0..1, no two at one input, at most MAX_CURVE_POINTS. */
export function cleanCurve(points: CurvePoint[]): CurvePoint[] {
  const sorted = points
    .map(([x, y]) => [clamp(x, 0, 1), clamp(y, 0, 1)] as CurvePoint)
    .sort((a, b) => a[0] - b[0])
  const out: CurvePoint[] = []
  for (const p of sorted) {
    if (out.length && p[0] - out[out.length - 1][0] < 0.01) continue
    out.push(p)
  }
  if (out.length === 0) return LINEAR
  if (out.length === 1) return [out[0], [Math.min(1, out[0][0] + 0.1), out[0][1]]]
  return out.slice(0, MAX_CURVE_POINTS)
}

export const isLinear = (points: CurvePoint[]) =>
  points.length === 2 &&
  points[0][0] === 0 &&
  points[0][1] === 0 &&
  points[1][0] === 1 &&
  points[1][1] === 1

/**
 * Monotone cubic (Fritsch-Carlson) through the points: no overshoot between
 * them, so a curve never bends past its own points. Flat outside the ends.
 * Returns the curve sampled at `n` evenly spaced inputs.
 */
export function sampleCurve(points: CurvePoint[], n = 256): Float32Array {
  const pts = cleanCurve(points)
  const out = new Float32Array(n)
  const k = pts.length
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  const d: number[] = []
  for (let i = 0; i < k - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
  const m: number[] = new Array(k)
  m[0] = d[0]
  m[k - 1] = d[k - 2]
  for (let i = 1; i < k - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2
  for (let i = 0; i < k - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0
      m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const s = a * a + b * b
    if (s > 9) {
      const t = 3 / Math.sqrt(s)
      m[i] = t * a * d[i]
      m[i + 1] = t * b * d[i]
    }
  }
  let seg = 0
  for (let j = 0; j < n; j++) {
    const x = j / (n - 1)
    if (x <= xs[0]) {
      out[j] = ys[0]
      continue
    }
    if (x >= xs[k - 1]) {
      out[j] = ys[k - 1]
      continue
    }
    while (seg < k - 2 && x > xs[seg + 1]) seg++
    const h = xs[seg + 1] - xs[seg]
    const t = (x - xs[seg]) / h
    const t2 = t * t
    const t3 = t2 * t
    const y =
      (2 * t3 - 3 * t2 + 1) * ys[seg] +
      (t3 - 2 * t2 + t) * h * m[seg] +
      (-2 * t3 + 3 * t2) * ys[seg + 1] +
      (t3 - t2) * h * m[seg + 1]
    out[j] = clamp(y, 0, 1)
  }
  return out
}

/** The four curves as one 256 × 1 RGBA table: red, green, blue, and luma in alpha. */
export function curveTable(curves: Curves): Float32Array {
  const r = sampleCurve(curves.red)
  const g = sampleCurve(curves.green)
  const b = sampleCurve(curves.blue)
  const l = sampleCurve(curves.luma)
  const out = new Float32Array(256 * 4)
  for (let i = 0; i < 256; i++) {
    out[i * 4] = r[i]
    out[i * 4 + 1] = g[i]
    out[i * 4 + 2] = b[i]
    out[i * 4 + 3] = l[i]
  }
  return out
}

/* HSL. */

export const hslBands = [
  { id: 'red', name: 'Red', hue: 0, swatch: '#ef4444' },
  { id: 'orange', name: 'Orange', hue: 30, swatch: '#f97316' },
  { id: 'yellow', name: 'Yellow', hue: 60, swatch: '#eab308' },
  { id: 'green', name: 'Green', hue: 120, swatch: '#22c55e' },
  { id: 'aqua', name: 'Aqua', hue: 180, swatch: '#06b6d4' },
  { id: 'blue', name: 'Blue', hue: 240, swatch: '#3b82f6' },
  { id: 'purple', name: 'Purple', hue: 270, swatch: '#a855f7' },
  { id: 'magenta', name: 'Magenta', hue: 300, swatch: '#ec4899' },
] as const

/** Hue shift, saturation and luminance of one band, each -100..100. */
export interface HslBand {
  h: number
  s: number
  l: number
}

export const neutralBand: HslBand = { h: 0, s: 0, l: 0 }
export const neutralHsl: HslBand[] = hslBands.map(() => neutralBand)

/**
 * How much each band acts on a hue (degrees): the two bands around it share
 * it, smoothly, so the weights always sum to 1. The shader does the same.
 */
export function bandWeights(hue: number): number[] {
  const h = ((hue % 360) + 360) % 360
  const w = hslBands.map(() => 0)
  const n = hslBands.length
  for (let i = 0; i < n; i++) {
    const a = hslBands[i].hue
    const b = i === n - 1 ? 360 : hslBands[i + 1].hue
    if (h >= a && h < b) {
      const t = (h - a) / (b - a)
      const s = t * t * (3 - 2 * t)
      w[i] = 1 - s
      w[(i + 1) % n] += s
      break
    }
  }
  return w
}

/** The band closest to a hue. */
export function nearestBand(hue: number): number {
  const w = bandWeights(hue)
  return w.indexOf(Math.max(...w))
}

/* Color wheels. */

/** A wheel: a push toward a hue (x, y in the unit disc, x = red) and a luminance shift. */
export interface Wheel {
  x: number
  y: number
  /** -100..100 */
  luma: number
}
export type WheelRange = 'shadows' | 'midtones' | 'highlights'
export const wheelRanges: { id: WheelRange; name: string }[] = [
  { id: 'shadows', name: 'Shadows' },
  { id: 'midtones', name: 'Midtones' },
  { id: 'highlights', name: 'Highlights' },
]
export const neutralWheel: Wheel = { x: 0, y: 0, luma: 0 }
export type Wheels = Record<WheelRange, Wheel>
export const neutralWheels: Wheels = {
  shadows: neutralWheel,
  midtones: neutralWheel,
  highlights: neutralWheel,
}

/** The color a wheel pushes toward, as an RGB offset around grey (sums to ~0). */
export function wheelOffset(w: Wheel): [number, number, number] {
  const r = Math.min(1, Math.hypot(w.x, w.y))
  if (r === 0) return [0, 0, 0]
  const angle = Math.atan2(w.y, w.x)
  // Hue 0 (red) on the right, turning counterclockwise.
  const rgb = [0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((p) => Math.cos(angle - p))
  return rgb.map((v) => (v * r * 2) / 3) as [number, number, number]
}

/* LUT. */

export interface LutRef {
  /** Key of the loaded table in the LUT registry (lut.ts). */
  id: string
  name: string
  /** 0..1 */
  intensity: number
}

/* The whole grade. */

export type AdjustGroup = BasicGroup | 'curves' | 'hsl' | 'wheels' | 'lut'

export interface ColorAdjust {
  basic: BasicAdjust
  curves: Curves
  /** One per hslBands entry, in order. */
  hsl: HslBand[]
  wheels: Wheels
  lut?: LutRef
  /** Groups switched off for a moment, to compare (kept, not applied). */
  off?: Partial<Record<AdjustGroup, boolean>>
}

export const neutralColor: ColorAdjust = {
  basic: neutralBasic,
  curves: neutralCurves,
  hsl: neutralHsl,
  wheels: neutralWheels,
}

const zero = (o: Record<string, number>) => Object.values(o).every((v) => v === 0)

/** Which groups of a grade change the picture (switched off ones count as unchanged). */
export function changedGroups(c: ColorAdjust | undefined): Set<AdjustGroup> {
  const out = new Set<AdjustGroup>()
  if (!c) return out
  for (const g of basicGroups) if (g.keys.some((k) => c.basic[k] !== 0)) out.add(g.id)
  if (curveChannels.some((ch) => !isLinear(c.curves[ch]))) out.add('curves')
  if (c.hsl.some((b) => !zero({ ...b }))) out.add('hsl')
  if (Object.values(c.wheels).some((w) => !zero({ ...w }))) out.add('wheels')
  if (c.lut && c.lut.intensity > 0) out.add('lut')
  return out
}

/** Like changedGroups, without the ones switched off: what the renderer must do. */
export function activeGroups(c: ColorAdjust | undefined): Set<AdjustGroup> {
  const out = changedGroups(c)
  for (const [g, off] of Object.entries(c?.off ?? {})) if (off) out.delete(g as AdjustGroup)
  return out
}

export const isNeutralColor = (c: ColorAdjust | undefined) => activeGroups(c).size === 0

/** Resets one group of a grade. */
export function resetGroup(c: ColorAdjust, group: AdjustGroup): ColorAdjust {
  const off = c.off ? { ...c.off, [group]: false } : undefined
  if (group === 'curves') return { ...c, curves: neutralCurves, off }
  if (group === 'hsl') return { ...c, hsl: neutralHsl, off }
  if (group === 'wheels') return { ...c, wheels: neutralWheels, off }
  if (group === 'lut') return { ...c, lut: undefined, off }
  const keys = basicGroups.find((g) => g.id === group)?.keys ?? []
  return {
    ...c,
    basic: { ...c.basic, ...Object.fromEntries(keys.map((k) => [k, 0])) },
    off,
  }
}

/** A stored grade made safe: missing parts neutral, values in range. */
export function parseColor(raw: unknown): ColorAdjust | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Partial<ColorAdjust>
  const basic = { ...neutralBasic }
  for (const k of Object.keys(neutralBasic) as BasicKey[]) {
    const v = Number(r.basic?.[k])
    const { min, max } = basicRange(k)
    if (Number.isFinite(v)) basic[k] = clamp(v, min, max)
  }
  const curves = { ...neutralCurves }
  for (const ch of curveChannels) {
    const pts = r.curves?.[ch]
    if (Array.isArray(pts) && pts.length >= 2)
      curves[ch] = cleanCurve(pts.map((p) => [Number(p[0]) || 0, Number(p[1]) || 0]))
  }
  const hsl = hslBands.map((_, i) => {
    const b = r.hsl?.[i]
    return b
      ? {
          h: clamp(Number(b.h) || 0, -100, 100),
          s: clamp(Number(b.s) || 0, -100, 100),
          l: clamp(Number(b.l) || 0, -100, 100),
        }
      : neutralBand
  })
  const wheels = { ...neutralWheels }
  for (const { id } of wheelRanges) {
    const w = r.wheels?.[id]
    if (w) {
      const x = Number(w.x) || 0
      const y = Number(w.y) || 0
      const len = Math.hypot(x, y)
      const k = len > 1 ? 1 / len : 1
      wheels[id] = { x: x * k, y: y * k, luma: clamp(Number(w.luma) || 0, -100, 100) }
    }
  }
  return { basic, curves, hsl, wheels, ...(r.lut ? { lut: r.lut } : {}) }
}

/* Shader values. */

/** What the clip shader gets for a grade; every slider scaled to -1..1. */
export interface ColorUniforms {
  /** exposure (stops), contrast, highlights, shadows */
  light: [number, number, number, number]
  /** whites, blacks, clarity, dehaze */
  tone: [number, number, number, number]
  /** temperature, tint, vibrance, saturation */
  color: [number, number, number, number]
  /** sharpen, vignette, grain */
  detail: [number, number, number, number]
  /** 256 × 1 RGBA table, or null when every curve is linear (or Curves is off). */
  curves: Float32Array | null
  /** Hue, saturation, luminance per band, -1..1, 8 × 3; null when neutral. */
  hsl: Float32Array | null
  /** Per wheel: RGB offset and luminance; null when neutral. */
  wheels: Float32Array | null
  lut: LutRef | null
}

/** Shader values of a grade, leaving out switched off groups. */
export function colorUniforms(c: ColorAdjust): ColorUniforms {
  const on = activeGroups(c)
  const b = c.basic
  const n = (v: number) => v / 100
  const light = on.has('light')
  const color = on.has('color')
  const detail = on.has('detail')
  let hsl: Float32Array | null = null
  if (on.has('hsl')) {
    hsl = new Float32Array(24)
    c.hsl.forEach((band, i) => {
      hsl?.set([n(band.h), n(band.s), n(band.l)], i * 3)
    })
  }
  let wheels: Float32Array | null = null
  if (on.has('wheels')) {
    wheels = new Float32Array(12)
    wheelRanges.forEach(({ id }, i) => {
      const w = c.wheels[id]
      wheels?.set([...wheelOffset(w), n(w.luma)], i * 4)
    })
  }
  return {
    light: light ? [b.exposure, n(b.contrast), n(b.highlights), n(b.shadows)] : [0, 0, 0, 0],
    tone: [
      light ? n(b.whites) : 0,
      light ? n(b.blacks) : 0,
      detail ? n(b.clarity) : 0,
      detail ? n(b.dehaze) : 0,
    ],
    color: color ? [n(b.temperature), n(b.tint), n(b.vibrance), n(b.saturation)] : [0, 0, 0, 0],
    detail: detail ? [n(b.sharpen), n(b.vignette), n(b.grain), 0] : [0, 0, 0, 0],
    curves: on.has('curves') ? curveTable(c.curves) : null,
    hsl,
    wheels,
    lut: on.has('lut') && c.lut ? c.lut : null,
  }
}

/* White balance and Auto. */

/**
 * Temperature and tint (-100..100) that make a picked color neutral grey,
 * given the values in use. The shader multiplies by
 * (1 + 0.25 t, 1 - 0.25 g, 1 - 0.25 t), t and g in -1..1.
 */
export function whiteBalanceFrom(rgb: [number, number, number]): {
  temperature: number
  tint: number
} {
  const [r, g, b] = rgb.map((v) => Math.max(1, v))
  // r (1 + k t) = b (1 - k t)  →  t = (b - r) / (k (b + r))
  const t = clamp((b - r) / (0.25 * (b + r)), -1, 1)
  const rb = (r * (1 + 0.25 * t) + b * (1 - 0.25 * t)) / 2
  // g (1 - k m) = rb  →  m = (1 - rb / g) / k
  const m = clamp((1 - rb / g) / 0.25, -1, 1)
  return { temperature: Math.round(t * 100), tint: Math.round(m * 100) }
}

/** A luminance histogram's level under which `share` of the pixels fall, 0..1. */
export function percentile(hist: ArrayLike<number>, share: number): number {
  let total = 0
  for (let i = 0; i < hist.length; i++) total += hist[i]
  if (total === 0) return 0
  let acc = 0
  for (let i = 0; i < hist.length; i++) {
    acc += hist[i]
    if (acc >= total * share) return i / (hist.length - 1)
  }
  return 1
}

/**
 * Auto: nudges exposure, whites and blacks so the frame (its luminance
 * histogram, as shown now) spans the range with a mid grey middle. Works
 * from what is on screen, so a second press changes little.
 */
export function autoTone(basic: BasicAdjust, luma: ArrayLike<number>): BasicAdjust {
  const lo = percentile(luma, 0.005)
  const mid = percentile(luma, 0.5)
  const hi = percentile(luma, 0.995)
  const exposure = clamp(
    basic.exposure + clamp(Math.log2(0.46 / Math.max(0.02, mid)), -1.5, 1.5),
    -4,
    4,
  )
  const whites = clamp(Math.round(basic.whites + (0.97 - hi) * 220), -100, 100)
  const blacks = clamp(Math.round(basic.blacks + (0.03 - lo) * 220), -100, 100)
  return { ...basic, exposure: Math.round(exposure * 100) / 100, whites, blacks }
}
