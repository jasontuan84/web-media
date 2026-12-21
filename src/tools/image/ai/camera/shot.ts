/**
 * The Camera node in words. Image models know shots by their photographic
 * names (eye level, low angle, bird's-eye view) and lenses by focal length,
 * and follow plain numbers poorly on their own; so the words name the shot,
 * give the geometry behind it, and say what that looks like in the picture.
 * See docs/image-workflow-camera.md.
 *
 * The geometry: the lens and the frame set the distance (a full-frame
 * sensor is 36 mm on its long side, upright for a person), and the distance
 * with the camera height sets the angle at which the face is seen. That
 * angle, not the height alone, is what makes a shot low or high: a camera
 * at the waist is nearly level from 6 m away, and steeply low from 1 m.
 */

import { normalizeAngle, viewOf } from '../character/spec'
import { type CameraSettings, HEIGHT_MARKS, type Lens, type ShotSize } from './camera'

/** Who the camera points at, in cm from the floor. */
export interface Subject {
  /** How the words name them: "the person", "the subject". */
  noun: string
  /** Top of the head. */
  topCm: number
  eyeCm: number
  /** Body landmarks the camera height is compared with, top to bottom. */
  marks: [number, string][]
  /** How tall the frame is on them, when the framing is known. */
  frameCm?: number
}

/** Anyone, when the tool does not know who is in the picture: a standing adult. */
export const STANDING_ADULT: Subject = {
  noun: 'the subject',
  topCm: 170,
  eyeCm: 158,
  marks: HEIGHT_MARKS.slice()
    .reverse()
    .filter(([cm]) => cm > 0 && cm <= 170)
    .map(([cm, name]) => [cm, `a standing adult's ${name.toLowerCase()}`]),
}

/** Without a known frame, the angle is worked out from this far away. */
const DEFAULT_DISTANCE_CM = 300
const SENSOR_MM = 36

export type ShotClass =
  | 'worm'
  | 'extremeLow'
  | 'low'
  | 'slightlyLow'
  | 'eye'
  | 'straight'
  | 'slightlyHigh'
  | 'high'
  | 'extremeHigh'
  | 'bird'

export const shotNames: Record<ShotClass, string> = {
  worm: "Worm's-eye view",
  extremeLow: 'Extreme low angle',
  low: 'Low-angle shot',
  slightlyLow: 'Slightly low angle',
  eye: 'Eye-level shot',
  straight: 'Straight-on, level shot',
  slightlyHigh: 'Slightly high angle',
  high: 'High-angle shot',
  extremeHigh: 'Steep high angle',
  bird: "Bird's-eye view",
}

/** Which side of the subject the camera sees: what the words may say of the face. */
export type Facing = 'front' | 'side' | 'back'

export function facingOf(direction: number): Facing {
  const abs = Math.abs(normalizeAngle(direction))
  return abs <= 60 ? 'front' : abs < 120 ? 'side' : 'back'
}

const pick = (facing: Facing, front: string, side: string, back: string) =>
  facing === 'front' ? front : facing === 'side' ? side : back

/**
 * What each shot looks like: models follow consequences better than angles.
 * Seen from behind, nothing is said of a face the picture does not show.
 */
function lookOf(kind: ShotClass, n: string, facing: Facing): string {
  switch (kind) {
    case 'worm':
      return `Seen from the floor looking up: ${n} towers over the camera, the feet and legs nearest the lens loom large and the body tapers up to a small head; ${pick(facing, 'the jaw and the underside of the chin show', 'the jaw line and the underside of the chin show in profile', 'the back of the head and the nape are seen from below')}; the backdrop or ceiling rises behind with almost no floor in view.`
    case 'extremeLow':
      return `Looking steeply up at ${n}: the legs nearest the lens look long and large and the body tapers toward a smaller head; ${pick(facing, 'the underside of the chin shows', 'the underside of the chin shows in profile', 'the back of the head is seen from below')}; the backdrop rises behind with little floor in view.`
    case 'low':
      return `Looking up at ${n}: the legs look long and the head a little smaller; ${pick(facing, 'some of the underside of the chin shows', 'some of the underside of the chin shows in profile', 'the back of the head is seen a little from below')}; less floor shows than in a level photo.`
    case 'slightlyLow':
      return `Looking a little up at ${n}: ${facing === 'back' ? 'the head is' : 'the eyes are'} just above the camera.`
    case 'eye':
      return `Level with the ${facing === 'back' ? 'head' : 'eyes'} of ${n}: neither above nor below, the horizon at eye height.`
    case 'straight':
      return `Seen nearly straight on, neither from above nor below: ${n} keeps true proportions, the head not enlarged and the legs not shortened.`
    case 'slightlyHigh':
      return `Looking a little down at ${n}: ${facing === 'back' ? 'the head is' : 'the eyes are'} just below the camera.`
    case 'high':
      return `Looking down at ${n}: the head and shoulders nearest the lens look larger, the body tapers toward smaller feet and the legs look shorter; ${pick(facing, 'the top of the head and the forehead show more than the chin', 'the top of the head and the near shoulder show more', 'the top of the head, the shoulders and the upper back show most')}; the floor fills the background behind the feet.`
    case 'extremeHigh':
      return `Looking steeply down at ${n}: the head and shoulders are large and near and the body foreshortens sharply toward small feet; ${pick(facing, 'the top of the head and the face are seen from above', 'the head and shoulder are seen from above, in profile', 'the top of the head, the shoulders and the back are seen from above')}; the floor is the whole background.`
    case 'bird':
      return `From directly above, looking straight down: the top of the head and the shoulders of ${n} are nearest the camera, the body foreshortened below them, the feet barely showing, the floor all around as the background.`
  }
}

/** The frame a shot size puts on a standing adult, when the tool sets none. */
const sizeFrame: Record<Exclude<ShotSize, 'auto'>, number> = { close: 45, medium: 95, full: 195 }

const sizeWords: Record<Exclude<ShotSize, 'auto'>, string> = {
  close: 'a close-up, head and shoulders',
  medium: 'a medium shot, from the head to the waist',
  full: 'a full-body shot, head to toe, nothing cropped',
}

/** The first sentence's few words, where the model weighs the shot most. */
const leads: Partial<Record<ShotClass, string>> = {
  worm: "from the floor, a worm's-eye view looking up",
  extremeLow: 'from a steep low angle, looking up',
  low: 'from a low angle, looking up',
  slightlyLow: 'from a slightly low angle',
  slightlyHigh: 'from a slightly high angle',
  high: 'from a high angle, looking down',
  extremeHigh: 'from a steep high angle, looking down',
  bird: "from directly above, a bird's-eye view looking straight down",
}

/**
 * Said with the body's measurements, which otherwise ask for a level view:
 * they are the real body, and the angle changes how it looks.
 */
const perspectives: Partial<Record<ShotClass, string>> = {
  worm: 'seen from the floor, the feet and legs nearest the camera look much longer and larger, the body tapers strongly upward, and the head looks small',
  extremeLow:
    'seen steeply from below, the legs nearest the camera look clearly longer, the body tapers upward and the head looks smaller',
  low: 'seen from below, the legs look longer and the head a little smaller',
  high: 'seen from above, the head and shoulders look larger, the body tapers downward and the legs look shorter',
  extremeHigh:
    'seen steeply from above, the head and shoulders look much larger and the body foreshortens sharply toward small feet',
  bird: 'seen from straight above, the head and shoulders hide most of the body below them',
}

/** Each lens's look, near or far. */
function lensLook(lens: Lens, distanceCm: number | undefined): string {
  const close = distanceCm !== undefined && distanceCm < 120
  switch (lens) {
    case '24mm':
      return close
        ? 'Wide-angle up close: what is nearest the camera looks clearly larger and the perspective is deep; a real wide-angle look, not corrected.'
        : 'Wide-angle: a lot of the surroundings in the frame and a deep perspective; whatever is nearest the camera looks larger.'
    case '35mm':
      return close
        ? 'A slightly wide, documentary look: up close, what is nearest the camera looks a little larger.'
        : 'A slightly wide, documentary look with some of the surroundings in the frame.'
    case '50mm':
      return 'Natural perspective, as the eye sees it: no wide-angle stretching, no telephoto flattening.'
    case '85mm':
      return 'A portrait lens: true, flattering proportions, the background compressed and softly out of focus.'
  }
}

export interface Shot {
  kind: ShotClass
  name: string
  /** The angle at which the eyes are seen: positive looks up at them. */
  elevation: number
  /** Camera to subject, when the frame on the subject is known. */
  distanceCm?: number
  /** Near level, as a reference sheet is shot: a straight-on guide image still fits. */
  level: boolean
  /** The CAMERA line of the prompt. */
  words: string
  /** For the first sentence: "from a low angle, looking up"; none when level. */
  lead?: string
  /** How the angle changes the body's look, for the proportions; none when mild. */
  perspective?: string
  /** The shot size, when the camera sets it. */
  sizeWords?: string
}

/** Camera to subject for this lens to fill this frame. */
export function distanceFor(lens: Lens, frameCm: number): number {
  return (frameCm * Number.parseInt(lens, 10)) / SENSOR_MM
}

/**
 * How strongly the shot looks up or down: the angle to the eyes, or the
 * camera's tilt when it points the same way and further (a camera above the
 * head tilted 30° down reads as a high angle, whatever the angle to the eyes).
 */
export function effectiveAngle(elevation: number, tilt: number): number {
  const sameWay = Math.sign(elevation) === Math.sign(tilt) || Math.abs(elevation) <= 6
  return sameWay && Math.abs(tilt) > Math.abs(elevation) ? tilt : elevation
}

export function classify(
  elevation: number,
  cameraCm: number,
  tilt: number,
  subject: Subject,
): ShotClass {
  if (cameraCm >= subject.topCm + 30 && tilt <= -75) return 'bird'
  const angle = effectiveAngle(elevation, tilt)
  if (cameraCm <= 25 && angle > 15) return 'worm'
  if (angle > 40) return 'extremeLow'
  if (angle > 15) return 'low'
  if (angle > 6) return 'slightlyLow'
  // Nearly level: eye level only when the camera is at the eyes.
  if (angle >= -6) return Math.abs(cameraCm - subject.eyeCm) <= 15 ? 'eye' : 'straight'
  if (angle >= -15) return 'slightlyHigh'
  if (angle >= -40) return 'high'
  return 'extremeHigh'
}

/** "level with the person's chest", "above the head of the person". */
function heightRelation(cameraCm: number, subject: Subject): string {
  if (cameraCm > subject.topCm + 10) return `above the head of ${subject.noun}`
  if (cameraCm <= 15) return 'on the floor'
  let best = subject.marks[0]
  for (const mark of subject.marks)
    if (Math.abs(mark[0] - cameraCm) < Math.abs(best[0] - cameraCm)) best = mark
  return `level with ${best[1]}`
}

function aimWords(tilt: number, pan: number): string {
  const up =
    tilt === 0
      ? 'held level, not tilted, so vertical lines stay straight and parallel'
      : tilt > 0
        ? `tilted ${tilt}° up, so vertical lines converge toward the top of the picture`
        : `tilted ${-tilt}° down, so vertical lines converge toward the bottom of the picture`
  const side =
    pan === 0
      ? ''
      : `, and turned ${Math.abs(pan)}° to the ${pan > 0 ? 'right' : 'left'}, so the subject sits off-centre toward the ${pan > 0 ? 'left' : 'right'} of the frame`
  return up + side
}

/** The shot of a Camera node on a subject, named and in words. */
export function describeShot(camera: CameraSettings, subject: Subject = STANDING_ADULT): Shot {
  // A tool that frames on its own (Character Create) sets the frame; otherwise the shot size does.
  const size = subject.frameCm === undefined && camera.shot !== 'auto' ? camera.shot : undefined
  const frameCm = subject.frameCm ?? (size ? sizeFrame[size] : undefined)
  const distanceCm = frameCm ? distanceFor(camera.lens, frameCm) : undefined
  const along = distanceCm ?? DEFAULT_DISTANCE_CM
  const elevation = Math.round((Math.atan2(subject.eyeCm - camera.height, along) * 180) / Math.PI)
  const kind = classify(elevation, camera.height, camera.tilt, subject)
  const level = Math.abs(effectiveAngle(elevation, camera.tilt)) <= 8 && Math.abs(camera.tilt) <= 8
  const away =
    distanceCm === undefined
      ? ''
      : `, about ${(distanceCm / 100).toFixed(1)} m from ${subject.noun}`
  const frame =
    frameCm === undefined
      ? ''
      : ` At that distance the frame is about ${Math.round(frameCm)} cm tall on ${subject.noun}: keep the framing, do not step back or move in.`
  const words = [
    `CAMERA: ${shotNames[kind].toLowerCase()}${size ? `, ${sizeWords[size]}` : ''}.`,
    `The camera is about ${camera.height} cm above the floor, ${heightRelation(camera.height, subject)}${away}, with ${camera.lens === '85mm' ? 'an' : 'a'} ${camera.lens} lens on a full-frame camera; it is ${aimWords(camera.tilt, camera.pan)}.`,
    lookOf(kind, subject.noun, facingOf(camera.direction)),
    lensLook(camera.lens, distanceCm) + frame,
    'A clean photo: no measuring lines, rulers, numbers or labels.',
  ].join(' ')
  return {
    kind,
    name: shotNames[kind],
    elevation,
    distanceCm,
    level,
    words,
    lead: leads[kind],
    perspective: perspectives[kind],
    sizeWords: size ? sizeWords[size] : undefined,
  }
}

/** What a tool that does not know who is pictured adds: a first sentence and the CAMERA block. */
export function cameraParts(camera: CameraSettings): { lead?: string; words: string } {
  const shot = describeShot(camera)
  const lead =
    shot.sizeWords && shot.lead
      ? `Shot as ${shot.sizeWords}, photographed ${shot.lead}.`
      : shot.sizeWords
        ? `Shot as ${shot.sizeWords}.`
        : shot.lead
          ? `Photographed ${shot.lead}.`
          : undefined
  return { lead, words: `${shot.words} VIEW: ${viewOf(camera.direction).prompt}` }
}

/** The camera in one piece: lead first, then the CAMERA block. */
export function cameraPrompt(camera: CameraSettings): string {
  const { lead, words } = cameraParts(camera)
  return lead ? `${lead} ${words}` : words
}

/**
 * A free prompt with a camera, as Prompt to Image sends it: the angle first,
 * where the model weighs it most, then the prompt, then the CAMERA block.
 */
export function withCamera(prompt: string, camera?: CameraSettings): string {
  if (!camera) return prompt
  const { lead, words } = cameraParts(camera)
  return [lead, prompt.trim(), words].filter(Boolean).join('\n')
}
