/**
 * The 31 effects: animated looks drawn by the effect shader, either as a
 * segment on an effect channel (applied to every channel below it) or
 * stacked on one clip. Settings, fades and limits live here. Pure and
 * unit-tested.
 */

export type EffectGroup = 'Camera' | 'Retro' | 'Glitch' | 'Light' | 'Stylize' | 'Particles'
export const effectGroups: EffectGroup[] = [
  'Camera',
  'Retro',
  'Glitch',
  'Light',
  'Stylize',
  'Particles',
]

export type ParamFormat = 'percent' | 'int' | 'deg' | 'times'

export interface EffectParam {
  label: string
  min: number
  max: number
  step: number
  default: number
  format: ParamFormat
}

export interface EffectDef {
  id: string
  name: string
  group: EffectGroup
  /** Case number in the effect shader. */
  shader: number
  /** Up to two settings of its own, sent to the shader as u_params.xy. */
  params: EffectParam[]
  /** Adds light or particles on top: a clip-only effect keeps them inside the clip. */
  overlay?: boolean
}

const pct = (label: string, value: number): EffectParam => ({
  label,
  min: 0,
  max: 1,
  step: 0.01,
  default: value,
  format: 'percent',
})
const int = (label: string, min: number, max: number, value: number): EffectParam => ({
  label,
  min,
  max,
  step: 1,
  default: value,
  format: 'int',
})
const deg = (label: string, value: number): EffectParam => ({
  label,
  min: 0,
  max: 360,
  step: 1,
  default: value,
  format: 'deg',
})

const e = (
  id: string,
  name: string,
  group: EffectGroup,
  shader: number,
  params: EffectParam[] = [],
  overlay = false,
): EffectDef => ({ id, name, group, shader, params, overlay })

export const effects: EffectDef[] = [
  // Camera.
  e('shake', 'Shake', 'Camera', 1, [pct('Amount', 0.5)]),
  e('zoom-pulse', 'Zoom Pulse', 'Camera', 2, [pct('Zoom', 0.4)]),
  e('slow-zoom', 'Slow Zoom', 'Camera', 3, [pct('Zoom', 0.3), int('Direction', 0, 1, 0)]),
  e('defocus', 'Defocus', 'Camera', 4, [pct('Blur', 0.5)]),
  e('fisheye', 'Fisheye', 'Camera', 5, [pct('Bulge', 0.5)]),
  // Retro.
  e('vhs', 'VHS', 'Retro', 6, [pct('Tracking', 0.5), pct('Color bleed', 0.5)]),
  e('old-film', 'Old Film', 'Retro', 7, [pct('Scratches', 0.5), pct('Flicker', 0.5)]),
  e('crt', 'CRT Scanlines', 'Retro', 8, [pct('Lines', 0.5), pct('Curve', 0.4)]),
  e('grain', 'Film Grain', 'Retro', 9, [pct('Amount', 0.4), pct('Size', 0.3)]),
  e('light-leak', 'Light Leak', 'Retro', 10, [pct('Warmth', 0.6)], true),
  // Glitch.
  e('rgb-split', 'RGB Split', 'Glitch', 11, [pct('Amount', 0.4), deg('Angle', 0)]),
  e('glitch-blocks', 'Glitch Blocks', 'Glitch', 12, [pct('Amount', 0.5), pct('Block size', 0.4)]),
  e('wave', 'Wave', 'Glitch', 13, [pct('Amplitude', 0.4), pct('Frequency', 0.4)]),
  e('tv-static', 'TV Static', 'Glitch', 14, [pct('Noise', 0.5)]),
  e('jitter', 'Jitter', 'Glitch', 15, [pct('Amount', 0.5)]),
  // Light.
  e('glow', 'Glow', 'Light', 16, [pct('Radius', 0.5), pct('Threshold', 0.5)]),
  e('flash', 'Flash', 'Light', 17, [pct('Brightness', 0.7)]),
  e('rainbow', 'Rainbow', 'Light', 18, [pct('Mix', 0.5)]),
  e('neon-edges', 'Neon Edges', 'Light', 19, [deg('Hue', 290), pct('Keep picture', 0.3)]),
  e('lens-flare', 'Lens Flare', 'Light', 20, [pct('Position', 0.3), pct('Size', 0.5)], true),
  e('neon', 'Neon', 'Light', 31, [deg('Color', 320), pct('Glow', 0.6)]),
  // Stylize.
  e('mirror', 'Mirror', 'Stylize', 21, [int('Mode', 0, 2, 0)]),
  e('split-screen', 'Split Screen', 'Stylize', 22, [int('Grid', 2, 4, 2)]),
  e('kaleidoscope', 'Kaleidoscope', 'Stylize', 23, [int('Segments', 3, 12, 6)]),
  e('halftone', 'Halftone', 'Stylize', 24, [pct('Dot size', 0.4)]),
  e('pixelate', 'Pixelate', 'Stylize', 25, [pct('Block size', 0.4)]),
  // Particles.
  e('snow', 'Snow', 'Particles', 26, [pct('Density', 0.5), pct('Size', 0.4)], true),
  e('rain', 'Rain', 'Particles', 27, [pct('Density', 0.5), deg('Angle', 15)], true),
  e('sparkles', 'Sparkles', 'Particles', 28, [pct('Density', 0.5)], true),
  e('bokeh', 'Bokeh', 'Particles', 29, [pct('Density', 0.4), pct('Size', 0.5)], true),
  e('confetti', 'Confetti', 'Particles', 30, [pct('Density', 0.5)], true),
]

export const effectById = (id: string) => effects.find((x) => x.id === id)

/** One use of an effect, on an effect segment or a clip. */
export interface EffectInstance {
  /** Tells instances on one clip apart. */
  key: string
  id: string
  enabled: boolean
  intensity: number
  speed: number
  /** The effect's own settings, in the order of its def's params. */
  params: number[]
  /** Seconds to ramp the intensity up at the start and down at the end. */
  fadeIn: number
  fadeOut: number
  /** Varies random effects (glitch, particles). */
  seed: number
}

export const MIN_SPEED = 0.25
export const MAX_SPEED = 4
/** Effects one clip can carry. */
export const MAX_CLIP_EFFECTS = 3
/** Length of a new effect segment, in seconds. */
export const DEFAULT_EFFECT_DURATION = 2

let counter = 0
const nextKey = () => `fx${Date.now().toString(36)}${(counter++).toString(36)}`

export function newEffect(id: string, seed = 1): EffectInstance {
  const def = effectById(id)
  return {
    key: nextKey(),
    id,
    enabled: true,
    intensity: 1,
    speed: 1,
    params: def ? def.params.map((p) => p.default) : [],
    fadeIn: 0,
    fadeOut: 0,
    seed,
  }
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Keeps every setting in range; fades share the length. */
export function clampEffect(fx: EffectInstance, length: number): EffectInstance {
  const def = effectById(fx.id)
  const params = def
    ? def.params.map((p, i) => clamp(fx.params[i] ?? p.default, p.min, p.max))
    : fx.params
  const fadeIn = clamp(fx.fadeIn, 0, Math.max(0, length))
  const fadeOut = clamp(fx.fadeOut, 0, Math.max(0, length - fadeIn))
  return {
    ...fx,
    intensity: clamp(fx.intensity, 0, 1),
    speed: clamp(fx.speed, MIN_SPEED, MAX_SPEED),
    params,
    fadeIn,
    fadeOut,
  }
}

/** How strong an effect is `local` seconds into a segment of `length`: intensity, faded at the ends. */
export function effectStrength(fx: EffectInstance, local: number, length: number): number {
  if (!fx.enabled || local < 0 || local > length) return 0
  let k = 1
  if (fx.fadeIn > 0 && local < fx.fadeIn) k = Math.min(k, local / fx.fadeIn)
  if (fx.fadeOut > 0 && length - local < fx.fadeOut) k = Math.min(k, (length - local) / fx.fadeOut)
  return fx.intensity * Math.max(0, k)
}

/** What the shader gets for one effect at one moment. */
export interface EffectUniforms {
  type: number
  /** Effect time in seconds, scaled by speed. */
  time: number
  /** 0..1 through the segment (Slow Zoom uses it). */
  progress: number
  strength: number
  params: [number, number, number, number]
  seed: number
  overlay: boolean
}

export function effectUniforms(
  fx: EffectInstance,
  local: number,
  length: number,
): EffectUniforms | null {
  const def = effectById(fx.id)
  const strength = effectStrength(fx, local, length)
  if (!def || strength <= 0) return null
  const p = def.params.map((d, i) => fx.params[i] ?? d.default)
  return {
    type: def.shader,
    time: local * fx.speed,
    progress: length > 0 ? clamp(local / length, 0, 1) : 0,
    strength,
    params: [p[0] ?? 0, p[1] ?? 0, 0, 0],
    seed: fx.seed,
    overlay: def.overlay === true,
  }
}

/** Text of a setting for its slider. */
export function formatParam(p: EffectParam, v: number, defId?: string): string {
  if (defId === 'mirror') return ['Left ↔ right', 'Top ↕ bottom', 'Four ways'][Math.round(v)] ?? ''
  if (defId === 'slow-zoom' && p.label === 'Direction') return v < 0.5 ? 'In' : 'Out'
  if (p.format === 'percent') return `${Math.round(v * 100)}%`
  if (p.format === 'deg') return `${Math.round(v)}°`
  if (p.format === 'times') return `${v.toFixed(2)}×`
  return `${Math.round(v)}`
}
