/**
 * Words the user typed that pull against the camera: "eye level" with a
 * low camera, "smiling at the camera" from behind. The model weighs them
 * against the camera words and often keeps them, so they are pointed out.
 */

import type { CameraSettings } from './camera'
import { describeShot, facingOf, type ShotClass } from './shot'

export interface Conflict {
  /** As found in the text. */
  phrase: string
  /** Why it pulls the other way. */
  reason: string
}

const LOW: ShotClass[] = ['worm', 'low']
const HIGH: ShotClass[] = ['high', 'bird']
const LEVEL: ShotClass[] = ['eye']

const patterns = {
  eyeLevel: /\beye[- ]level\b/i,
  fromAbove: /\b(high[- ]angle|from above|overhead|top[- ]down|bird'?s[- ]eye|looking down at)\b/i,
  fromBelow: /\b(low[- ]angle|from below|worm'?s[- ]eye|looking up at|ground[- ]level)\b/i,
  atCamera:
    /\b(looking (straight )?(at|into) (the )?(camera|lens|viewer)|eye contact|facing (the )?(camera|viewer)|smil(e|es|ing) at)\b/i,
  front: /\b(front view|frontal|straight[- ]on|face the camera)\b/i,
  back: /\b(back view|from behind|rear view|back to (the )?camera)\b/i,
  profile: /\b(side view|profile)\b/i,
  close: /\b(close[- ]?up|headshot|head and shoulders)\b/i,
  medium: /\b(medium shot|waist[- ]up|half[- ]body)\b/i,
  full: /\b(full[- ]body|full[- ]length|head to toe|whole body)\b/i,
  centred: /\b(cent(re|er)ed|in the (cent(re|er)|middle) of the (frame|picture|image))\b/i,
  onLeft: /\b(on|to|at) the left( side| third)?( of the (frame|picture|image))?\b/i,
  onRight: /\b(on|to|at) the right( side| third)?( of the (frame|picture|image))?\b/i,
}

function find(text: string, re: RegExp): string | undefined {
  return text.match(re)?.[0]
}

/**
 * The phrases of a text that contradict a camera. `ownFraming` is set for a
 * tool that frames on its own (Character Create): shot sizes and the subject's
 * place in the frame are its business.
 */
export function cameraConflicts(
  text: string,
  camera: CameraSettings,
  ownFraming = false,
): Conflict[] {
  if (!text.trim()) return []
  const out: Conflict[] = []
  const add = (re: RegExp, reason: string) => {
    const phrase = find(text, re)
    if (phrase) out.push({ phrase, reason })
  }
  const kind = describeShot(camera).kind
  if (LOW.includes(kind)) {
    add(patterns.eyeLevel, 'the camera looks up from below')
    add(patterns.fromAbove, 'the camera looks up from below')
  } else if (HIGH.includes(kind)) {
    add(patterns.eyeLevel, 'the camera looks down from above')
    add(patterns.fromBelow, 'the camera looks down from above')
  } else if (LEVEL.includes(kind)) {
    add(patterns.fromAbove, 'the camera is level')
    add(patterns.fromBelow, 'the camera is level')
  }
  const facing = facingOf(camera.direction)
  if (facing === 'back') {
    add(patterns.atCamera, 'the camera sees the back: the face is not visible')
    add(patterns.front, 'the camera sees the back')
    add(patterns.profile, 'the camera sees the back')
  } else if (facing === 'side') {
    add(patterns.front, 'the camera sees the side, in profile')
    add(patterns.back, 'the camera sees the side, in profile')
  } else {
    add(patterns.back, 'the camera sees the front')
    add(patterns.profile, 'the camera sees the front')
  }
  if (!ownFraming && camera.place !== 'center') {
    const side = camera.place
    add(patterns.centred, `the camera puts the subject in the ${side} third`)
    add(
      side === 'left' ? patterns.onRight : patterns.onLeft,
      `the camera puts the subject in the ${side} third`,
    )
  }
  if (!ownFraming && camera.shot !== 'auto') {
    const others = {
      close: ['medium', 'full'],
      medium: ['close', 'full'],
      full: ['close', 'medium'],
    }[camera.shot] as ('close' | 'medium' | 'full')[]
    for (const size of others) add(patterns[size], 'the camera’s shot size is different')
  }
  return out
}
