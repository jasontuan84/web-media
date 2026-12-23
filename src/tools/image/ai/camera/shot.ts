/**
 * The Camera node in words. Image models know shots by their photographic
 * names (eye level, low angle, bird's-eye view) and lenses by their look,
 * and follow plain numbers poorly; so the words name the shot, say where the
 * camera is against the body, and say what that looks like in the picture.
 * See docs/image-workflow-camera.md.
 *
 * The one piece of geometry kept: the lens and the frame set the distance
 * (a full-frame sensor is 36 mm on its long side, upright for a person),
 * which with the frame's size on the subject holds the crop.
 */

import { normalizeAngle, viewOf } from '../character/spec'
import {
  type CameraLevel,
  type CameraSettings,
  LENSES,
  type Lens,
  type Placement,
  type ShotSize,
} from './camera'

/** Who the camera points at, in cm from the floor. */
export interface Subject {
  /** How the words name them: "the person", "the subject". */
  noun: string
  /** Top of the head. */
  topCm: number
  eyeCm: number
  /** Body landmarks the camera's place is named by, top to bottom. */
  marks: [number, string][]
  /** How tall the frame is on them, when the framing is known. */
  frameCm?: number
}

/** Anyone, when the tool does not know who is in the picture: a standing adult. */
export const STANDING_ADULT: Subject = {
  noun: 'the subject',
  topCm: 170,
  eyeCm: 158,
  marks: [
    [158, "a standing adult's eyes"],
    [130, "a standing adult's chest"],
    [105, "a standing adult's waist"],
    [88, "a standing adult's hips"],
    [50, "a standing adult's knees"],
  ],
}

const SENSOR_MM = 36

/** One shot for each camera level. */
export type ShotClass = 'worm' | 'low' | 'eye' | 'high' | 'bird'

const kindOf: Record<CameraLevel, ShotClass> = {
  ground: 'worm',
  low: 'low',
  eye: 'eye',
  high: 'high',
  top: 'bird',
}

export const shotNames: Record<ShotClass, string> = {
  worm: "Worm's-eye view",
  low: 'Low-angle shot',
  eye: 'Eye-level shot',
  high: 'High-angle shot',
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
 * Seen from behind, nothing is said of a face the picture does not show; in
 * a close-up or a waist-up frame, nothing of legs, feet or floor either.
 */
function lookOf(kind: ShotClass, n: string, facing: Facing, tight: boolean): string {
  if (tight) {
    switch (kind) {
      case 'worm':
        return `Seen from far below looking steeply up: ${n} towers over the camera and the head looks small above the shoulders; ${pick(facing, 'the jaw and the underside of the chin show', 'the jaw line and the underside of the chin show in profile', 'the back of the head and the nape are seen from below')}; the backdrop or ceiling rises behind.`
      case 'low':
        return `Looking up at ${n}: the head looks a little smaller above the shoulders; ${pick(facing, 'some of the underside of the chin shows', 'some of the underside of the chin shows in profile', 'the back of the head is seen a little from below')}.`
      case 'high':
        return `Looking down at ${n}: the head and shoulders nearest the lens look larger; ${pick(facing, 'the top of the head and the forehead show more than the chin', 'the top of the head and the near shoulder show more', 'the top of the head, the shoulders and the upper back show most')}.`
      default:
    }
  }
  switch (kind) {
    case 'worm':
      return `Seen from the floor looking up: ${n} towers over the camera, the feet and legs nearest the lens loom large and the body tapers up to a small head; ${pick(facing, 'the jaw and the underside of the chin show', 'the jaw line and the underside of the chin show in profile', 'the back of the head and the nape are seen from below')}; the backdrop or ceiling rises behind with almost no floor in view.`
    case 'low':
      return `Looking up at ${n}: the legs look long and the head a little smaller; ${pick(facing, 'some of the underside of the chin shows', 'some of the underside of the chin shows in profile', 'the back of the head is seen a little from below')}; less floor shows than in a level photo.`
    case 'eye':
      return `Level with the ${facing === 'back' ? 'head' : 'eyes'} of ${n}: neither above nor below, the horizon at eye height.`
    case 'high':
      return `Looking down at ${n}: the head and shoulders nearest the lens look larger, the body tapers toward smaller feet and the legs look shorter; ${pick(facing, 'the top of the head and the forehead show more than the chin', 'the top of the head and the near shoulder show more', 'the top of the head, the shoulders and the upper back show most')}; the floor fills the background behind the feet.`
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
  low: 'from a low angle, looking up',
  high: 'from a high angle, looking down',
  bird: "from directly above, a bird's-eye view looking straight down",
}

/**
 * Said with the body's measurements, which otherwise ask for a level view:
 * they are the real body, and the angle changes how it looks.
 */
const perspectives: Partial<Record<ShotClass, string>> = {
  worm: 'seen from the floor, the feet and legs nearest the camera look much longer and larger, the body tapers strongly upward, and the head looks small',
  low: 'seen from below, the legs look longer and the head a little smaller',
  high: 'seen from above, the head and shoulders look larger, the body tapers downward and the legs look shorter',
  bird: 'seen from straight above, the head and shoulders hide most of the body below them',
}

/** How the words name each lens: the focal length with what it is. */
const lensNames: Record<Lens, string> = {
  wide: 'a 24 mm wide-angle lens',
  normal: 'a 50 mm lens',
  tele: 'an 85 mm telephoto lens',
}

/** Each lens's look, near or far. */
function lensLook(lens: Lens, distanceCm: number | undefined): string {
  switch (lens) {
    case 'wide':
      return distanceCm !== undefined && distanceCm < 120
        ? 'Wide-angle up close: what is nearest the camera looks clearly larger and the perspective is deep; a real wide-angle look, not corrected.'
        : 'Wide-angle: a lot of the surroundings in the frame and a deep perspective; whatever is nearest the camera looks larger.'
    case 'normal':
      return 'Natural perspective, as the eye sees it: no wide-angle stretching, no telephoto flattening.'
    case 'tele':
      return 'A portrait lens: true, flattering proportions, the background compressed and softly out of focus.'
  }
}

/**
 * Where the subject sits in the frame. Said as the result in the picture,
 * not as a turn of the camera, which reads the other way round.
 */
const placeWords: Record<Exclude<Placement, 'center'>, string> = {
  left: 'is in the left third of the frame, with open space on the right',
  right: 'is in the right third of the frame, with open space on the left',
}

export interface Shot {
  kind: ShotClass
  name: string
  /** Camera to subject, when the frame on the subject is known. */
  distanceCm?: number
  /** Eye level, as a reference sheet is shot: a straight-on guide image still fits. */
  level: boolean
  /** The CAMERA line of the prompt. */
  words: string
  /** For the first sentence: "from a low angle, looking up"; none when level. */
  lead?: string
  /** How the angle changes the body's look, for the proportions; none when level. */
  perspective?: string
  /** The shot size, when the camera sets it. */
  sizeWords?: string
  /** "The subject is in the left third of the frame…", when the camera places it off-centre. */
  placeWords?: string
}

/** Camera to subject for this lens to fill this frame. */
export function distanceFor(lens: Lens, frameCm: number): number {
  return (frameCm * LENSES[lens].mm) / SENSOR_MM
}

/** "level with the person's hips": the body landmark nearest a height. */
function levelWith(cm: number, subject: Subject): string {
  let best = subject.marks[0]
  for (const mark of subject.marks) if (Math.abs(mark[0] - cm) < Math.abs(best[0] - cm)) best = mark
  return `level with ${best[1]}`
}

/** Where the camera is, against the body, and how it points. */
function standWords(level: CameraLevel, subject: Subject): { where: string; aim: string } {
  const n = subject.noun
  switch (level) {
    case 'ground':
      return {
        where: 'on the floor, at the level of the feet',
        aim: `pointing up at ${n}, so vertical lines converge toward the top of the picture`,
      }
    case 'low':
      return {
        // About the hips of someone standing; lower on a seated or floor pose.
        where: `low, ${levelWith(subject.topCm * 0.52, subject)}`,
        aim: `tilted up toward the head of ${n}, so vertical lines converge toward the top of the picture`,
      }
    case 'eye':
      return {
        where: levelWith(subject.eyeCm, subject),
        aim: 'held level, not tilted, so vertical lines stay straight and parallel',
      }
    case 'high':
      return {
        where: `above the head of ${n}`,
        aim: `tilted down toward ${n}, so vertical lines converge toward the bottom of the picture`,
      }
    case 'top':
      return { where: `directly above ${n}`, aim: 'pointing straight down at the floor' }
  }
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The shot of a Camera node on a subject, named and in words. */
export function describeShot(camera: CameraSettings, subject: Subject = STANDING_ADULT): Shot {
  // A tool that frames on its own (Character Create) sets the frame and the
  // subject's place in it; otherwise the camera's shot size and placement do.
  const ownFraming = subject.frameCm !== undefined
  const size = !ownFraming && camera.shot !== 'auto' ? camera.shot : undefined
  const frameCm = subject.frameCm ?? (size ? sizeFrame[size] : undefined)
  const kind = kindOf[camera.level]
  // Straight down, the frame lies on the floor: no distance to the subject, no frame on them.
  const distanceCm = frameCm && kind !== 'bird' ? distanceFor(camera.lens, frameCm) : undefined
  const { where, aim } = standWords(camera.level, subject)
  const away =
    distanceCm === undefined
      ? ''
      : `, about ${(distanceCm / 100).toFixed(1)} m from ${subject.noun}`
  const frame =
    distanceCm === undefined || frameCm === undefined
      ? ''
      : ` At that distance the frame is about ${Math.round(frameCm)} cm tall on ${subject.noun}: keep the framing, do not step back or move in.`
  const words = [
    `CAMERA: ${shotNames[kind].toLowerCase()}${size ? `, ${sizeWords[size]}` : ''}.`,
    `The camera is ${where}${away}, with ${lensNames[camera.lens]} on a full-frame camera, ${aim}.`,
    // Up to a waist-up frame, the legs and the floor are out of the picture.
    lookOf(kind, subject.noun, facingOf(camera.direction), frameCm !== undefined && frameCm < 120),
    lensLook(camera.lens, distanceCm) + frame,
    'A clean photo: no measuring lines, rulers, numbers or labels.',
  ].join(' ')
  return {
    kind,
    name: shotNames[kind],
    distanceCm,
    level: kind === 'eye',
    words,
    lead: leads[kind],
    perspective: perspectives[kind],
    sizeWords: size ? sizeWords[size] : undefined,
    placeWords:
      !ownFraming && camera.place !== 'center'
        ? `${capital(subject.noun)} ${placeWords[camera.place]}.`
        : undefined,
  }
}

/** What a tool that does not know who is pictured adds: a first sentence and the CAMERA block. */
export function cameraParts(camera: CameraSettings): { lead?: string; words: string } {
  const shot = describeShot(camera)
  const angle =
    shot.sizeWords && shot.lead
      ? `Shot as ${shot.sizeWords}, photographed ${shot.lead}.`
      : shot.sizeWords
        ? `Shot as ${shot.sizeWords}.`
        : shot.lead
          ? `Photographed ${shot.lead}.`
          : undefined
  // Each thing is said once: the angle and the place lead, the CAMERA block has the rest.
  const lead = [angle, shot.placeWords].filter(Boolean).join(' ') || undefined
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
