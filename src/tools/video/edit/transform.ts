/**
 * Where a picture sits in the frame: position, scale, rotation, flips and
 * opacity, plus the geometry the preview's transform box and the renderer
 * share. Frame pixels, origin at the top-left. Pure and unit-tested.
 */

export interface Transform {
  /** Offset of the picture's center from the frame's center, in frame pixels. */
  x: number
  y: number
  /** 1 = the picture fits inside the frame (contain). */
  scale: number
  /** Degrees, clockwise. */
  rotation: number
  flipX: boolean
  flipY: boolean
  /** 0..1 */
  opacity: number
}

export const identityTransform: Transform = {
  x: 0,
  y: 0,
  scale: 1,
  rotation: 0,
  flipX: false,
  flipY: false,
  opacity: 1,
}

export const MIN_SCALE = 0.05
export const MAX_SCALE = 10

export interface Size {
  width: number
  height: number
}

/** The picture's size at scale 1: as large as fits inside the frame, ratio kept. */
export function fitSize(media: Size, frame: Size): Size {
  const k = Math.min(frame.width / media.width, frame.height / media.height)
  return { width: media.width * k, height: media.height * k }
}

/** Scale at which the picture covers the whole frame. */
export function fillScale(media: Size, frame: Size): number {
  const fit = fitSize(media, frame)
  return Math.max(frame.width / fit.width, frame.height / fit.height)
}

export interface Box {
  /** Center in frame pixels. */
  cx: number
  cy: number
  /** Unrotated size in frame pixels. */
  width: number
  height: number
  /** Radians, clockwise. */
  angle: number
}

/**
 * The picture's box in the frame. `natural` pictures (text) are `media`
 * frame pixels big at scale 1 instead of fitting the frame.
 */
export function boxOf(t: Transform, media: Size, frame: Size, natural = false): Box {
  const fit = natural ? media : fitSize(media, frame)
  return {
    cx: frame.width / 2 + t.x,
    cy: frame.height / 2 + t.y,
    width: fit.width * t.scale,
    height: fit.height * t.scale,
    angle: (t.rotation * Math.PI) / 180,
  }
}

/**
 * Where a frame point falls on the picture, 0..1 from its top-left (flips
 * included), or null when the point is off the picture.
 */
export function uvAt(
  box: Box,
  px: number,
  py: number,
  flip: { flipX: boolean; flipY: boolean } = { flipX: false, flipY: false },
): { u: number; v: number } | null {
  const dx = px - box.cx
  const dy = py - box.cy
  const cos = Math.cos(-box.angle)
  const sin = Math.sin(-box.angle)
  let u = (dx * cos - dy * sin) / box.width + 0.5
  let v = (dx * sin + dy * cos) / box.height + 0.5
  if (u < 0 || u > 1 || v < 0 || v > 1) return null
  if (flip.flipX) u = 1 - u
  if (flip.flipY) v = 1 - v
  return { u, v }
}

/** The four corners, clockwise from top-left, in frame pixels. */
export function corners(box: Box): [number, number][] {
  const cos = Math.cos(box.angle)
  const sin = Math.sin(box.angle)
  const hw = box.width / 2
  const hh = box.height / 2
  return (
    [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
    ] as [number, number][]
  ).map(([x, y]) => [box.cx + x * cos - y * sin, box.cy + x * sin + y * cos])
}

/** True when the frame point lies inside the (rotated) box. */
export function hitBox(box: Box, px: number, py: number): boolean {
  const dx = px - box.cx
  const dy = py - box.cy
  const cos = Math.cos(-box.angle)
  const sin = Math.sin(-box.angle)
  const lx = dx * cos - dy * sin
  const ly = dx * sin + dy * cos
  return Math.abs(lx) <= box.width / 2 && Math.abs(ly) <= box.height / 2
}

/**
 * Column-major 3×3 matrix taking the unit quad (-0.5..0.5) to WebGL clip
 * space for this box in a frame. Y is flipped: frame pixels grow down.
 */
export function quadMatrix(box: Box, frame: Size): number[] {
  const cos = Math.cos(box.angle)
  const sin = Math.sin(box.angle)
  // Unit quad → frame pixels: scale, rotate, translate.
  const a = cos * box.width
  const b = sin * box.width
  const c = -sin * box.height
  const d = cos * box.height
  // Frame pixels → clip space: x' = 2x/W - 1, y' = 1 - 2y/H.
  const sx = 2 / frame.width
  const sy = -2 / frame.height
  return [a * sx, b * sy, 0, c * sx, d * sy, 0, box.cx * sx - 1, box.cy * sy + 1, 1]
}

/* Snapping while dragging in the preview. */

export interface Guide {
  axis: 'x' | 'y'
  /** Frame pixels. */
  at: number
}

/**
 * Snaps a moved box so its center or edges meet the frame's center or edges,
 * within `threshold` frame pixels. Rotated boxes snap by their center only.
 * Returns the adjusted offset and the guides to draw.
 */
export function snapMove(
  box: Box,
  frame: Size,
  threshold: number,
): { dx: number; dy: number; guides: Guide[] } {
  const rotated = Math.abs(Math.sin(box.angle)) > 1e-3
  const pick = (
    axis: 'x' | 'y',
    center: number,
    half: number,
    size: number,
  ): { d: number; guide?: Guide } => {
    const candidates: { from: number; to: number }[] = [{ from: center, to: size / 2 }]
    if (!rotated) {
      candidates.push(
        { from: center - half, to: 0 },
        { from: center + half, to: size },
        { from: center - half, to: size / 2 },
        { from: center + half, to: size / 2 },
      )
    }
    let best: { d: number; guide?: Guide } = { d: 0 }
    let bestDist = threshold
    for (const c of candidates) {
      const dist = Math.abs(c.to - c.from)
      if (dist <= bestDist) {
        bestDist = dist
        best = { d: c.to - c.from, guide: { axis, at: c.to } }
      }
    }
    return best
  }
  const x = pick('x', box.cx, box.width / 2, frame.width)
  const y = pick('y', box.cy, box.height / 2, frame.height)
  return {
    dx: x.d,
    dy: y.d,
    guides: [x.guide, y.guide].filter((g): g is Guide => g !== undefined),
  }
}

/** Snaps an angle in degrees to the nearest multiple of `step`. */
export function snapAngle(degrees: number, step = 15): number {
  return Math.round(degrees / step) * step
}

/** Keeps the angle in -180..180. */
export function normalizeAngle(degrees: number): number {
  const a = ((((degrees + 180) % 360) + 360) % 360) - 180
  return Math.abs(a) < 1e-9 ? 0 : a
}

export function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale))
}
