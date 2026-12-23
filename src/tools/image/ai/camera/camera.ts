/**
 * The Camera node: where the camera stands and how it sees the subject.
 * Every choice is one of a few named steps, because the image models take
 * the camera as words and tell apart "low" from "eye level", not 50 cm from
 * 70 cm or 15° from 20°. Direction uses the same angle as Character Create's
 * view dial (how far the person is turned from facing the camera), in steps
 * of 45°. See docs/image-workflow-camera.md.
 */

import { normalizeAngle, viewOf } from '../character/spec'

/** Where the camera is, top to bottom; it always points at the subject. */
export type CameraLevel = 'ground' | 'low' | 'eye' | 'high' | 'top'

export type Lens = 'wide' | 'normal' | 'tele'

/** Where the subject sits in the frame; a tool with its own framing ignores it. */
export type Placement = 'left' | 'center' | 'right'

/** How much of the subject the frame holds; a tool with its own framing ignores it. */
export type ShotSize = 'auto' | 'close' | 'medium' | 'full'

export interface CameraSettings {
  /** -135…180 in steps of 45: the subject's turn, as in Character Create. */
  direction: number
  level: CameraLevel
  lens: Lens
  place: Placement
  shot: ShotSize
}

/**
 * The camera a new Camera starts with: a fashion model shot. The whole
 * figure from the front, level, on a long lens from far back, which keeps
 * the proportions true and the background soft, with the model in the centre.
 */
export const DEFAULT_CAMERA: CameraSettings = {
  direction: 0,
  level: 'eye',
  lens: 'tele',
  place: 'center',
  shot: 'full',
}

export const LEVELS: Record<CameraLevel, { label: string; hint: string }> = {
  ground: { label: 'Ground', hint: 'On the floor, looking up: a worm’s-eye view' },
  low: { label: 'Low', hint: 'Around hip height, looking up: a low angle' },
  eye: { label: 'Eye', hint: 'Level with the eyes, held level' },
  high: { label: 'High', hint: 'Above the head, looking down: a high angle' },
  top: { label: 'Top', hint: 'Straight down from overhead: a bird’s-eye view' },
}

export const LEVEL_ORDER: CameraLevel[] = ['ground', 'low', 'eye', 'high', 'top']

/** Each lens with the focal length its words and its distance use. */
export const LENSES: Record<Lens, { label: string; mm: number; hint: string }> = {
  wide: { label: 'Wide', mm: 24, hint: '24 mm: more of the scene, deep perspective' },
  normal: { label: 'Natural', mm: 50, hint: '50 mm: as the eye sees it' },
  tele: { label: 'Tele', mm: 85, hint: '85 mm: portrait, soft compressed background' },
}

export const LENS_ORDER: Lens[] = ['wide', 'normal', 'tele']

export const PLACEMENTS: Record<Placement, { label: string; hint: string }> = {
  left: { label: 'Left', hint: 'In the left third, open space on the right' },
  center: { label: 'Centre', hint: 'In the middle of the frame' },
  right: { label: 'Right', hint: 'In the right third, open space on the left' },
}

export const PLACEMENT_ORDER: Placement[] = ['left', 'center', 'right']

export const SHOT_SIZES: Record<ShotSize, { label: string; hint: string }> = {
  auto: { label: 'Auto', hint: 'As the prompt or the tool says' },
  close: { label: 'Close-up', hint: 'Head and shoulders' },
  medium: { label: 'Medium', hint: 'Waist up' },
  full: { label: 'Full body', hint: 'Head to toe' },
}

/** A direction on one of the dial's eight marks. */
export function snapDirection(angle: number): number {
  return normalizeAngle(Math.round(normalizeAngle(angle) / 45) * 45)
}

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)

/**
 * The level of a camera saved before the named steps, from its height in cm
 * and its tilt in degrees: the same reading as its words had then, for a
 * standing adult seen from 3 m.
 */
function levelOfOld(height: unknown, tilt: unknown): CameraLevel | undefined {
  if (!finite(height) && !finite(tilt)) return undefined
  const h = finite(height) ? height : 160
  const t = finite(tilt) ? tilt : 0
  if (h >= 190 && t <= -75) return 'top'
  const toEyes = (Math.atan2(158 - h, 300) * 180) / Math.PI
  const sameWay = Math.sign(toEyes) === Math.sign(t) || Math.abs(toEyes) <= 6
  const angle = sameWay && Math.abs(t) > Math.abs(toEyes) ? t : toEyes
  if (angle > 15) return h <= 25 || angle > 40 ? 'ground' : 'low'
  if (angle < -15) return 'high'
  return 'eye'
}

const OLD_LENSES: Record<string, Lens> = {
  '24mm': 'wide',
  '35mm': 'normal',
  '50mm': 'normal',
  '85mm': 'tele',
}

/**
 * Settings read from storage, every field checked. A camera saved with a
 * height, tilt, pan and focal length is read into the nearest named steps.
 */
export function sanitizeCamera(value: unknown): CameraSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  const lens = typeof v.lens === 'string' ? v.lens : ''
  // A pan to the right put the subject on the left of the frame.
  const pan = finite(v.pan) ? v.pan : 0
  return {
    direction: snapDirection(finite(v.direction) ? v.direction : DEFAULT_CAMERA.direction),
    level:
      typeof v.level === 'string' && v.level in LEVELS
        ? (v.level as CameraLevel)
        : (levelOfOld(v.height, v.tilt) ?? DEFAULT_CAMERA.level),
    lens: lens in LENSES ? (lens as Lens) : (OLD_LENSES[lens] ?? DEFAULT_CAMERA.lens),
    place:
      typeof v.place === 'string' && v.place in PLACEMENTS
        ? (v.place as Placement)
        : pan >= 10
          ? 'left'
          : pan <= -10
            ? 'right'
            : DEFAULT_CAMERA.place,
    shot:
      typeof v.shot === 'string' && v.shot in SHOT_SIZES
        ? (v.shot as ShotSize)
        : DEFAULT_CAMERA.shot,
  }
}

/** Two short lines for the node card. */
export function cameraSummary(c: CameraSettings): [string, string] {
  return [
    `${viewOf(c.direction).name} · ${LEVELS[c.level].label}`,
    [
      `${LENSES[c.lens].label} ${LENSES[c.lens].mm} mm`,
      c.place === 'center' ? '' : `${PLACEMENTS[c.place].label} third`,
      c.shot === 'auto' ? '' : SHOT_SIZES[c.shot].label,
    ]
      .filter(Boolean)
      .join(' · '),
  ]
}
