/**
 * The 30 color filters. Each is a preset of the parameters one shader
 * understands; intensity blends from neutral to the preset, and the manual
 * adjustments stack on top. `css` is a CSS approximation used only for the
 * small tiles in the picker. Pure and unit-tested.
 */

export interface ColorParams {
  /** Added to every channel, -1..1. */
  brightness: number
  /** Multiplier around mid grey; 1 = unchanged. */
  contrast: number
  /** 0 = grey, 1 = unchanged. */
  saturation: number
  /** Warm (+) or cool (-), -1..1. */
  temperature: number
  /** Magenta (+) or green (-), -1..1. */
  tint: number
  /** Hue rotation in degrees. */
  hue: number
  /** 0..1 mix toward sepia. */
  sepia: number
  /** Raised blacks, 0..1. */
  fade: number
  /** Darkened corners, 0..1. */
  vignette: number
  /** Color added to the shadows and to the highlights, each channel -1..1. */
  shadows: [number, number, number]
  highlights: [number, number, number]
}

export const neutral: ColorParams = {
  brightness: 0,
  contrast: 1,
  saturation: 1,
  temperature: 0,
  tint: 0,
  hue: 0,
  sepia: 0,
  fade: 0,
  vignette: 0,
  shadows: [0, 0, 0],
  highlights: [0, 0, 0],
}

export type FilterGroup = 'Natural' | 'Warm' | 'Cool' | 'Mono' | 'Film' | 'Creative'
export const filterGroups: FilterGroup[] = ['Natural', 'Warm', 'Cool', 'Mono', 'Film', 'Creative']

export interface FilterPreset {
  id: string
  name: string
  group: FilterGroup
  params: Partial<ColorParams>
  css: string
}

const p = (
  id: string,
  name: string,
  group: FilterGroup,
  params: Partial<ColorParams>,
  css: string,
): FilterPreset => ({ id, name, group, params, css })

export const filterPresets: FilterPreset[] = [
  p('original', 'Original', 'Natural', {}, 'none'),
  p(
    'vivid',
    'Vivid',
    'Natural',
    { saturation: 1.55, contrast: 1.1 },
    'saturate(1.6) contrast(1.1)',
  ),
  p(
    'bright',
    'Bright',
    'Natural',
    { brightness: 0.1, contrast: 1.05 },
    'brightness(1.2) contrast(1.05)',
  ),
  p(
    'soft',
    'Soft',
    'Natural',
    { contrast: 0.85, brightness: 0.04, fade: 0.06 },
    'contrast(0.85) brightness(1.08)',
  ),
  p(
    'crisp',
    'Crisp',
    'Natural',
    { contrast: 1.3, saturation: 1.15 },
    'contrast(1.3) saturate(1.15)',
  ),
  p(
    'warm',
    'Warm',
    'Warm',
    { temperature: 0.35, saturation: 1.1 },
    'sepia(0.25) saturate(1.3) hue-rotate(-8deg)',
  ),
  p(
    'golden-hour',
    'Golden Hour',
    'Warm',
    { temperature: 0.5, saturation: 1.25, brightness: 0.05, highlights: [0.08, 0.05, -0.04] },
    'sepia(0.35) saturate(1.5) brightness(1.08) hue-rotate(-10deg)',
  ),
  p(
    'sunset',
    'Sunset',
    'Warm',
    { temperature: 0.55, tint: 0.15, saturation: 1.4, contrast: 1.1 },
    'sepia(0.3) saturate(1.8) hue-rotate(-20deg) contrast(1.1)',
  ),
  p(
    'autumn',
    'Autumn',
    'Warm',
    { temperature: 0.45, hue: -8, saturation: 1.2, shadows: [0.04, 0.01, -0.03] },
    'sepia(0.5) saturate(1.4) hue-rotate(-15deg)',
  ),
  p(
    'rose',
    'Rose',
    'Warm',
    { tint: 0.3, temperature: 0.1, brightness: 0.03 },
    'hue-rotate(-25deg) saturate(1.2) brightness(1.05)',
  ),
  p('cool', 'Cool', 'Cool', { temperature: -0.35 }, 'hue-rotate(18deg) saturate(0.9)'),
  p(
    'moonlight',
    'Moonlight',
    'Cool',
    { temperature: -0.5, saturation: 0.6, brightness: -0.06, contrast: 1.1 },
    'hue-rotate(30deg) saturate(0.6) brightness(0.9) contrast(1.1)',
  ),
  p(
    'winter',
    'Winter',
    'Cool',
    { temperature: -0.4, saturation: 0.75, brightness: 0.06 },
    'hue-rotate(25deg) saturate(0.7) brightness(1.1)',
  ),
  p(
    'emerald',
    'Emerald',
    'Cool',
    { tint: -0.3, hue: 12, saturation: 1.15 },
    'hue-rotate(60deg) saturate(1.2)',
  ),
  p(
    'lavender',
    'Lavender',
    'Cool',
    { tint: 0.2, temperature: -0.25, saturation: 0.85, brightness: 0.04 },
    'hue-rotate(-40deg) saturate(0.8) brightness(1.08)',
  ),
  p('bw', 'B&W', 'Mono', { saturation: 0 }, 'grayscale(1)'),
  p(
    'noir',
    'Noir',
    'Mono',
    { saturation: 0, contrast: 1.5, brightness: -0.06, vignette: 0.4 },
    'grayscale(1) contrast(1.5) brightness(0.85)',
  ),
  p(
    'silver',
    'Silver',
    'Mono',
    { saturation: 0, contrast: 0.9, brightness: 0.07, fade: 0.08 },
    'grayscale(1) brightness(1.15) contrast(0.9)',
  ),
  p('sepia', 'Sepia', 'Mono', { sepia: 0.9 }, 'sepia(0.9)'),
  p(
    'vintage',
    'Vintage',
    'Film',
    { sepia: 0.35, contrast: 0.9, saturation: 0.85, fade: 0.1, vignette: 0.3 },
    'sepia(0.45) contrast(0.9) brightness(1.05) saturate(0.8)',
  ),
  p(
    'faded',
    'Faded',
    'Film',
    { contrast: 0.78, saturation: 0.72, fade: 0.15 },
    'contrast(0.75) brightness(1.1) saturate(0.7)',
  ),
  p(
    'matte',
    'Matte',
    'Film',
    { contrast: 0.85, saturation: 0.88, fade: 0.1, shadows: [0.02, 0.02, 0.04] },
    'contrast(0.8) saturate(0.85) brightness(1.05)',
  ),
  p(
    'instant',
    'Instant',
    'Film',
    {
      contrast: 1.08,
      saturation: 1.15,
      temperature: 0.15,
      fade: 0.06,
      highlights: [0.04, 0.03, 0],
    },
    'sepia(0.2) contrast(1.1) saturate(1.2) brightness(1.05) hue-rotate(-5deg)',
  ),
  p(
    'cinematic',
    'Cinematic',
    'Film',
    {
      contrast: 1.2,
      saturation: 0.85,
      shadows: [-0.02, 0.03, 0.06],
      highlights: [0.05, 0.02, -0.03],
      vignette: 0.25,
    },
    'contrast(1.2) saturate(0.85) hue-rotate(-12deg)',
  ),
  p(
    'teal-orange',
    'Teal & Orange',
    'Film',
    {
      contrast: 1.15,
      saturation: 1.25,
      shadows: [-0.05, 0.04, 0.08],
      highlights: [0.08, 0.03, -0.06],
    },
    'contrast(1.15) saturate(1.3) hue-rotate(-10deg) sepia(0.15)',
  ),
  p(
    'dramatic',
    'Dramatic',
    'Creative',
    { contrast: 1.45, saturation: 1.1, brightness: -0.05, vignette: 0.45 },
    'contrast(1.45) saturate(1.1) brightness(0.9)',
  ),
  p(
    'dreamy',
    'Dreamy',
    'Creative',
    { brightness: 0.08, saturation: 1.2, contrast: 0.85, fade: 0.08, tint: 0.08 },
    'brightness(1.15) saturate(1.2) contrast(0.85)',
  ),
  p(
    'pastel',
    'Pastel',
    'Creative',
    { saturation: 0.6, brightness: 0.1, contrast: 0.85, fade: 0.12 },
    'saturate(0.6) brightness(1.2) contrast(0.85)',
  ),
  p(
    'cross-process',
    'Cross Process',
    'Creative',
    {
      contrast: 1.2,
      saturation: 1.5,
      shadows: [0, 0.03, 0.08],
      highlights: [0.06, 0.06, -0.08],
      hue: -10,
    },
    'hue-rotate(-30deg) saturate(1.6) contrast(1.2)',
  ),
  p(
    'neon',
    'Neon',
    'Creative',
    { saturation: 1.9, contrast: 1.2, hue: 25, tint: 0.15 },
    'saturate(2) hue-rotate(40deg) contrast(1.2)',
  ),
]

/** The manual sliders in the inspector, each -100..100. */
export interface Adjustments {
  brightness: number
  contrast: number
  saturation: number
  temperature: number
}

export const noAdjustments: Adjustments = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
}

export interface FilterSettings {
  preset: string
  /** 0..1 */
  intensity: number
  adjust: Adjustments
}

export const defaultFilter: FilterSettings = {
  preset: 'original',
  intensity: 1,
  adjust: noAdjustments,
}

export const presetById = (id: string) => filterPresets.find((f) => f.id === id) ?? filterPresets[0]

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** The shader parameters for a clip's filter: preset at its intensity, then adjustments. */
export function resolveFilter(filter: FilterSettings): ColorParams {
  const preset = { ...neutral, ...presetById(filter.preset).params }
  const k = Math.min(1, Math.max(0, filter.intensity))
  const mix = (key: Exclude<keyof ColorParams, 'shadows' | 'highlights'>) =>
    lerp(neutral[key], preset[key], k)
  const a = filter.adjust
  return {
    brightness: mix('brightness') + a.brightness / 400,
    contrast: mix('contrast') * (1 + a.contrast / 200),
    saturation: Math.max(0, mix('saturation') * (1 + a.saturation / 100)),
    temperature: mix('temperature') + a.temperature / 200,
    tint: mix('tint'),
    hue: mix('hue'),
    sepia: mix('sepia'),
    fade: mix('fade'),
    vignette: mix('vignette'),
    shadows: preset.shadows.map((v) => v * k) as [number, number, number],
    highlights: preset.highlights.map((v) => v * k) as [number, number, number],
  }
}

/** True when the filter changes nothing, so the renderer can skip the math. */
export function isNeutral(filter: FilterSettings): boolean {
  const a = filter.adjust
  return (
    (filter.preset === 'original' || filter.intensity === 0) &&
    a.brightness === 0 &&
    a.contrast === 0 &&
    a.saturation === 0 &&
    a.temperature === 0
  )
}
