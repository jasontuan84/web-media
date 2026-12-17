/**
 * Masks and blend modes of a picture clip. A mask hides part of a clip: a
 * shape, the brightness or transparency of an image or video, or the
 * channel right above (a track matte). A blend mode says how the clip mixes
 * with what is drawn under it. Pure and unit-tested.
 */
import type { VClip, VProject } from './project'

/* Blend modes. */

export type BlendMode =
  | 'normal'
  | 'darken'
  | 'multiply'
  | 'color-burn'
  | 'lighten'
  | 'screen'
  | 'add'
  | 'color-dodge'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'difference'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity'

export interface BlendDef {
  id: BlendMode
  name: string
  group: 'Normal' | 'Darken' | 'Lighten' | 'Contrast' | 'Difference' | 'Color'
  /** What it does, in a few words. */
  hint: string
  /** Number the shader switches on. */
  code: number
}

export const blendModes: BlendDef[] = [
  { id: 'normal', name: 'Normal', group: 'Normal', hint: 'On top, as it is', code: 0 },
  { id: 'darken', name: 'Darken', group: 'Darken', hint: 'Keeps the darker of the two', code: 1 },
  {
    id: 'multiply',
    name: 'Multiply',
    group: 'Darken',
    hint: 'White disappears, dark adds up',
    code: 2,
  },
  {
    id: 'color-burn',
    name: 'Color burn',
    group: 'Darken',
    hint: 'Deep, contrasty darkening',
    code: 3,
  },
  {
    id: 'lighten',
    name: 'Lighten',
    group: 'Lighten',
    hint: 'Keeps the lighter of the two',
    code: 4,
  },
  {
    id: 'screen',
    name: 'Screen',
    group: 'Lighten',
    hint: 'Black disappears, light adds up',
    code: 5,
  },
  { id: 'add', name: 'Add', group: 'Lighten', hint: 'Glows, flares and fire on black', code: 6 },
  {
    id: 'color-dodge',
    name: 'Color dodge',
    group: 'Lighten',
    hint: 'Bright, burnt-out highlights',
    code: 7,
  },
  {
    id: 'overlay',
    name: 'Overlay',
    group: 'Contrast',
    hint: 'Textures that keep the shading',
    code: 8,
  },
  { id: 'soft-light', name: 'Soft light', group: 'Contrast', hint: 'A gentle overlay', code: 9 },
  { id: 'hard-light', name: 'Hard light', group: 'Contrast', hint: 'A strong overlay', code: 10 },
  {
    id: 'difference',
    name: 'Difference',
    group: 'Difference',
    hint: 'Inverts where it is bright',
    code: 11,
  },
  {
    id: 'exclusion',
    name: 'Exclusion',
    group: 'Difference',
    hint: 'A softer difference',
    code: 12,
  },
  { id: 'hue', name: 'Hue', group: 'Color', hint: 'Its hue on the picture below', code: 13 },
  { id: 'saturation', name: 'Saturation', group: 'Color', hint: 'Its saturation only', code: 14 },
  { id: 'color', name: 'Color', group: 'Color', hint: 'Tints the picture below', code: 15 },
  { id: 'luminosity', name: 'Luminosity', group: 'Color', hint: 'Its brightness only', code: 16 },
]

export const blendGroups = [
  'Normal',
  'Darken',
  'Lighten',
  'Contrast',
  'Difference',
  'Color',
] as const

export const blendById = (id: BlendMode | undefined): BlendDef =>
  blendModes.find((b) => b.id === id) ?? blendModes[0]

/* Masks. */

export type MaskKind = 'none' | 'shape' | 'media' | 'channel'

export type MaskShape =
  'rectangle' | 'rounded' | 'ellipse' | 'line' | 'mirror' | 'heart' | 'star' | 'polygon' | 'pen'

/**
 * A point of a pen mask, in the clip's box: 0 is the center, ±0.5 the edges.
 * Its handles are offsets from the point; both 0 make a sharp corner.
 */
export interface PathPoint {
  x: number
  y: number
  inX: number
  inY: number
  outX: number
  outY: number
}

export interface ShapeMask {
  shape: MaskShape
  /** Center offset from the clip's center, as a share of the clip's width and height. */
  x: number
  y: number
  /** Size as a share of the clip's width and height (the band height for line and mirror). */
  width: number
  height: number
  /** Degrees, clockwise. */
  rotation: number
  /** Soft edge, 0..1 of the shape's smaller half. */
  feather: number
  /** Corner rounding of rectangles, 0..1. */
  roundness: number
  /** Grows (or shrinks, below 0) the shape, as a share of its smaller half. */
  expand: number
  /** Sides of a polygon, points of a star. */
  points: number
  /** Pen masks: the closed outline (needs 3 points or more). */
  path?: PathPoint[]
}

export type MatteUse = 'luma' | 'alpha'

export interface MediaMask {
  /** A media item of the bin, or null until one is picked. */
  mediaId: string | null
  /** What the picked media is, so a video plays and an image holds. */
  mediaKind: 'image' | 'video'
  use: MatteUse
  fit: 'fill' | 'fit' | 'stretch'
  /** Video masks: play along with the clip, loop, or hold the first frame. */
  timing: 'play' | 'loop' | 'freeze'
  /** Tightens soft luma mattes, 0..1. */
  contrast: number
}

export interface ClipMask {
  kind: MaskKind
  /** Shows what the mask hides and hides what it shows. */
  invert: boolean
  shape: ShapeMask
  media: MediaMask
  /** Channel above: what of it makes the stencil. */
  channelUse: MatteUse
}

export const defaultShape: ShapeMask = {
  shape: 'ellipse',
  x: 0,
  y: 0,
  width: 0.6,
  height: 0.6,
  rotation: 0,
  feather: 0.08,
  roundness: 0.2,
  expand: 0,
  points: 5,
}

export const defaultMask: ClipMask = {
  kind: 'none',
  invert: false,
  shape: defaultShape,
  media: {
    mediaId: null,
    mediaKind: 'image',
    use: 'luma',
    fit: 'fill',
    timing: 'play',
    contrast: 0,
  },
  channelUse: 'alpha',
}

export const maskShapes: { id: MaskShape; name: string; code: number }[] = [
  { id: 'rectangle', name: 'Rectangle', code: 0 },
  { id: 'rounded', name: 'Rounded', code: 1 },
  { id: 'ellipse', name: 'Ellipse', code: 2 },
  { id: 'line', name: 'Line', code: 3 },
  { id: 'mirror', name: 'Mirror', code: 4 },
  { id: 'heart', name: 'Heart', code: 5 },
  { id: 'star', name: 'Star', code: 6 },
  { id: 'polygon', name: 'Polygon', code: 7 },
  { id: 'pen', name: 'Pen', code: 8 },
]

/** A pen mask with a closed outline to draw: three points or more. */
export const penReady = (s: ShapeMask) => s.shape === 'pen' && (s.path?.length ?? 0) >= 3

/** A point with no handles: a sharp corner. */
export const cornerPoint = (x: number, y: number): PathPoint => ({
  x,
  y,
  inX: 0,
  inY: 0,
  outX: 0,
  outY: 0,
})

/** Cubic Bezier between two path points, at u in 0..1. */
export function segmentAt(a: PathPoint, b: PathPoint, u: number): { x: number; y: number } {
  const p1 = { x: a.x + a.outX, y: a.y + a.outY }
  const p2 = { x: b.x + b.inX, y: b.y + b.inY }
  const v = 1 - u
  const k0 = v * v * v
  const k1 = 3 * v * v * u
  const k2 = 3 * v * u * u
  const k3 = u * u * u
  return {
    x: k0 * a.x + k1 * p1.x + k2 * p2.x + k3 * b.x,
    y: k0 * a.y + k1 * p1.y + k2 * p2.y + k3 * b.y,
  }
}

/**
 * Puts a point on the segment after `index`, at u, without changing the
 * outline (de Casteljau split).
 */
export function insertPoint(path: PathPoint[], index: number, u: number): PathPoint[] {
  const a = path[index]
  const b = path[(index + 1) % path.length]
  const lerp = (p: { x: number; y: number }, q: { x: number; y: number }) => ({
    x: p.x + (q.x - p.x) * u,
    y: p.y + (q.y - p.y) * u,
  })
  const p0 = { x: a.x, y: a.y }
  const p1 = { x: a.x + a.outX, y: a.y + a.outY }
  const p2 = { x: b.x + b.inX, y: b.y + b.inY }
  const p3 = { x: b.x, y: b.y }
  const q0 = lerp(p0, p1)
  const q1 = lerp(p1, p2)
  const q2 = lerp(p2, p3)
  const r0 = lerp(q0, q1)
  const r1 = lerp(q1, q2)
  const m = lerp(r0, r1)
  const next = path.map((p) => ({ ...p }))
  next[index] = { ...a, outX: q0.x - a.x, outY: q0.y - a.y }
  const bi = (index + 1) % path.length
  next[bi] = { ...next[bi], inX: q2.x - b.x, inY: q2.y - b.y }
  const point: PathPoint = {
    x: m.x,
    y: m.y,
    inX: r0.x - m.x,
    inY: r0.y - m.y,
    outX: r1.x - m.x,
    outY: r1.y - m.y,
  }
  next.splice(index + 1, 0, point)
  return next
}

/** Corner points become smooth (handles along their neighbors), smooth ones become corners. */
export function toggleSmooth(path: PathPoint[], index: number): PathPoint[] {
  const p = path[index]
  const sharp = p.inX === 0 && p.inY === 0 && p.outX === 0 && p.outY === 0
  if (!sharp) return path.map((q, i) => (i === index ? cornerPoint(q.x, q.y) : q))
  const prev = path[(index - 1 + path.length) % path.length]
  const next = path[(index + 1) % path.length]
  const dx = (next.x - prev.x) / 6
  const dy = (next.y - prev.y) / 6
  return path.map((q, i) => (i === index ? { ...q, inX: -dx, inY: -dy, outX: dx, outY: dy } : q))
}

export const shapeCode = (s: MaskShape) => maskShapes.find((m) => m.id === s)?.code ?? 0

/** Good starting sizes per shape: lines are bands, stars and hearts square. */
export function shapeDefaults(shape: MaskShape, current: ShapeMask): ShapeMask {
  const next = { ...current, shape }
  if (shape === 'line') return { ...next, width: 1, height: 0, rotation: 0 }
  if (shape === 'mirror') return { ...next, width: 1, height: 0.4, rotation: 0 }
  if (current.shape === 'line' || current.shape === 'mirror')
    return { ...next, width: 0.6, height: 0.6 }
  if (shape === 'star') return { ...next, points: Math.max(5, Math.min(12, current.points)) }
  if (shape === 'polygon')
    return { ...next, points: Math.max(3, Math.min(12, current.points === 5 ? 6 : current.points)) }
  return next
}

export const maskOf = (clip: VClip): ClipMask => clip.mask ?? defaultMask

/** Keeps edited values in range. */
export function clampMask(m: ClipMask): ClipMask {
  const c = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
  const s = m.shape
  return {
    ...m,
    shape: {
      ...s,
      x: c(s.x, -2, 2),
      y: c(s.y, -2, 2),
      width: c(s.width, 0, 4),
      height: c(s.height, 0, 4),
      rotation: ((((s.rotation + 180) % 360) + 360) % 360) - 180,
      feather: c(s.feather, 0, 1),
      roundness: c(s.roundness, 0, 1),
      expand: c(s.expand, -1, 1),
      points: Math.round(c(s.points, 3, 12)),
    },
    media: { ...m.media, contrast: c(m.media.contrast, 0, 1) },
  }
}

/** Short label for the clip's badge on the timeline, or null without a mask. */
export function maskLabel(clip: VClip): string | null {
  const m = clip.mask
  if (!m || m.kind === 'none') return null
  if (m.kind === 'shape' && m.shape.shape === 'pen') return penReady(m.shape) ? 'Pen' : null
  if (m.kind === 'shape') return maskShapes.find((s) => s.id === m.shape.shape)?.name ?? 'Mask'
  if (m.kind === 'media') return m.media.mediaId ? 'Media mask' : null
  return 'Track matte'
}

/**
 * Channels used as a stencil: the visual channel right above any channel
 * with a clip masked by "channel above". They are not drawn themselves.
 */
export function matteChannels(p: VProject): Set<string> {
  const out = new Set<string>()
  p.tracks.forEach((track, i) => {
    if (i === 0 || track.kind !== 'visual') return
    const above = p.tracks[i - 1]
    if (above.kind !== 'visual') return
    if (p.clips.some((c) => c.trackId === track.id && c.mask?.kind === 'channel')) out.add(above.id)
  })
  return out
}

/**
 * Seconds into a mask video `local` seconds into its clip: along with the
 * clip (holding the last frame), looping, or frozen on the first frame.
 */
export function matteTime(media: MediaMask, local: number, length: number | undefined): number {
  if (media.mediaKind === 'image' || media.timing === 'freeze') return 0
  const end = Math.max(0, (length ?? Number.POSITIVE_INFINITY) - 1e-3)
  if (media.timing === 'loop' && length && length > 0.05) return local % length
  return Math.min(Math.max(0, local), end)
}

/**
 * Scale from the clip's box to the mask picture's coordinates around the
 * center, for fill (cover), fit (contain) and stretch.
 */
export function matteScale(fit: MediaMask['fit'], box: number, matte: number): [number, number] {
  if (fit === 'stretch' || !(box > 0) || !(matte > 0)) return [1, 1]
  const wider = matte > box
  if (fit === 'fill') return wider ? [box / matte, 1] : [1, matte / box]
  return wider ? [1, matte / box] : [box / matte, 1]
}
