/**
 * The Camera node: where the camera stands and where it points. Direction
 * uses the same angle as Character Create's view dial (how far the person is
 * turned from facing the camera); height is in centimetres up a pole beside
 * a person of about 175 cm; tilt is up or down, pan to the side.
 */

import { normalizeAngle, viewOf } from '../character/spec'

export type Lens = '24mm' | '35mm' | '50mm' | '85mm'

/** How much of the subject the frame holds; a tool with its own framing ignores it. */
export type ShotSize = 'auto' | 'close' | 'medium' | 'full'

export interface CameraSettings {
  /** -179…180: the subject's turn, as in Character Create. */
  direction: number
  /** 0…220 cm above the floor. */
  height: number
  /** -90…90: positive looks up. */
  tilt: number
  /** -45…45: positive aims to the right of the picture. */
  pan: number
  lens: Lens
  shot: ShotSize
}

export const DEFAULT_CAMERA: CameraSettings = {
  direction: 0,
  height: 160,
  tilt: 0,
  pan: 0,
  lens: '35mm',
  shot: 'auto',
}

export const SHOT_SIZES: Record<ShotSize, { label: string; hint: string }> = {
  auto: { label: 'Auto', hint: 'As the prompt or the tool says' },
  close: { label: 'Close-up', hint: 'Head and shoulders' },
  medium: { label: 'Medium', hint: 'Waist up' },
  full: { label: 'Full body', hint: 'Head to toe' },
}

export const LENSES: Record<Lens, string> = {
  '24mm': 'Wide, more of the scene',
  '35mm': 'Natural, street and fashion',
  '50mm': 'Like the eye',
  '85mm': 'Portrait, flattering, soft background',
}

export const HEIGHT_MAX = 220
export const TILT_MAX = 90
export const PAN_MAX = 45

/** Named heights on the pole, for a person of about 175 cm. */
export const HEIGHT_MARKS: [number, string][] = [
  [0, 'Ground'],
  [50, 'Knee'],
  [100, 'Waist'],
  [130, 'Chest'],
  [160, 'Eye'],
  [200, 'Overhead'],
]

const clamp = (value: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, value))

/** The nearest named height. */
export function heightName(height: number): string {
  let best = HEIGHT_MARKS[0]
  for (const mark of HEIGHT_MARKS)
    if (Math.abs(mark[0] - height) < Math.abs(best[0] - height)) best = mark
  return best[1]
}

/** A dragged height: steps of 5 cm, pulled onto a named height within 4 cm. */
export function snapHeight(height: number): number {
  const stepped = clamp(Math.round(height / 5) * 5, 0, HEIGHT_MAX)
  const mark = HEIGHT_MARKS.find(([cm]) => Math.abs(cm - stepped) <= 4)
  return mark ? mark[0] : stepped
}

/** A dragged tilt or pan: whole degrees, level within 3°. */
export function snapAim(value: number, max: number): number {
  const v = clamp(Math.round(value), -max, max)
  return Math.abs(v) <= 3 ? 0 : v
}

export function tiltName(tilt: number): string {
  if (tilt >= 35) return `worm's-eye view, looking up ${tilt}°`
  if (tilt >= 8) return `low angle, looking up ${tilt}°`
  if (tilt > -8) return 'level'
  if (tilt > -35) return `high angle, looking down ${-tilt}°`
  return `top-down view, looking down ${-tilt}°`
}

export function tiltLabel(tilt: number): string {
  return tilt === 0 ? 'Level' : `Tilt ${Math.abs(tilt)}° ${tilt > 0 ? 'up' : 'down'}`
}

export function panLabel(pan: number): string {
  return pan === 0 ? 'Straight' : `Pan ${Math.abs(pan)}° ${pan > 0 ? 'right' : 'left'}`
}

/** Settings read from storage, every field checked. */
export function sanitizeCamera(value: unknown): CameraSettings {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<CameraSettings>
  const num = (x: unknown, fallback: number) =>
    typeof x === 'number' && Number.isFinite(x) ? x : fallback
  return {
    direction: normalizeAngle(num(v.direction, DEFAULT_CAMERA.direction)),
    height: clamp(num(v.height, DEFAULT_CAMERA.height), 0, HEIGHT_MAX),
    tilt: clamp(num(v.tilt, DEFAULT_CAMERA.tilt), -TILT_MAX, TILT_MAX),
    pan: clamp(num(v.pan, DEFAULT_CAMERA.pan), -PAN_MAX, PAN_MAX),
    lens: v.lens && v.lens in LENSES ? v.lens : DEFAULT_CAMERA.lens,
    shot: v.shot && v.shot in SHOT_SIZES ? v.shot : DEFAULT_CAMERA.shot,
  }
}

/** Two short lines for the node card. */
export function cameraSummary(c: CameraSettings): [string, string] {
  return [
    `${viewOf(c.direction).name} · ${heightName(c.height)} ${c.height} cm`,
    `${tiltLabel(c.tilt)} · ${panLabel(c.pan)} · ${c.lens}${c.shot === 'auto' ? '' : ` · ${SHOT_SIZES[c.shot].label}`}`,
  ]
}
