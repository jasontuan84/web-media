import type { ServiceId } from '@/ai/connections'
/**
 * Clone Pose: a photo of anyone in, a plain white mannequin in exactly the
 * same pose out, on a grey studio backdrop that makes the pose stand out.
 * Free of React and network code, so the prompts and prices can be tested.
 *
 * Two steps. A vision model reads the photo into a few fields (who, the pose,
 * the camera, the crop, what to keep and what to leave out); the edit prompt
 * is those fields in one fixed template. The template follows hand-written
 * prompts that worked: short, "recreate the first image exactly", the pose as
 * one concrete sentence, and the photo's own props and clutter named. A
 * generic prompt, however long, let the model invent the hidden legs and
 * reframe the shot.
 */

import type { Seat } from '../character/refs'
import { listPriceOn, type ModelId, referencesCost } from '../prompt/options'
import { bodyProportions, DEFAULT_HEIGHTS } from '../remix/body'

export const MAX_DETAILS = 500

export type Gender = 'female' | 'male'

export const genders: Record<Gender, { label: string; proportions: string }> = {
  female: { label: 'Female', proportions: 'slender feminine' },
  male: { label: 'Male', proportions: 'athletic masculine' },
}

/** The mannequin photos' size, as sent: for the price. */
export const MANNEQUIN_SIZE = { width: 640, height: 1024 }

/**
 * The model that reads the pose first, through fal's OpenRouter vision
 * endpoint: billed by tokens, a fraction of a cent. The next one is tried
 * when a model fails; with none, the template is filled with plain defaults.
 */
export const DESCRIBE_ENDPOINT = 'openrouter/router/vision'
export const DESCRIBE_MODELS = ['google/gemini-3.8-flash', 'google/gemini-2.5-flash']

/** What the vision model reads from the photo. */
export interface PoseReading {
  /** "the young woman": who the mannequin replaces. */
  subject: string
  /** One sentence, the pose part by part, hidden parts worked out. */
  pose: string
  /** "slightly high, close eye-level selfie-style angle". */
  camera: string
  /** "at the knees and forearms", or empty for a full figure. */
  crop: string
  /** Objects held or leaned on: "the round café table she leans on". */
  props: string[]
  /** Everything else in the photo, as "no …" items: "saucer", "brick wall". */
  remove: string[]
  /** Feet on the ground in the frame: the backdrop gets a floor and a contact shadow. */
  floor: boolean
  /** "Crouching chin on hand": a short name, as the pose sheets' cells have. */
  label: string
  /** What the body rests on, as Character Create's custom poses say it. */
  seat: Seat
}

export const DESCRIBE_PROMPT = `You write the variable parts of an image-edit prompt that replaces the main person in this photo with a faceless white mannequin in exactly the same pose, camera and crop. Look carefully and answer with one JSON object only, no markdown, with these keys:

"subject": who to replace, as "the woman", "the young man", "the girl".
"pose": one detailed sentence, without the subject, describing the pose part by part so a 3D artist could match it: overall action (standing, seated on a chair, crouching, kneeling, lying, leaning over something), lean and angle of the torso and shoulders, head tilt and turn and where the face points, each arm, elbow, forearm, hand and fingers (what each hand touches, rests on or holds, finger shapes such as a V sign), each leg, knee and foot, and where the weight rests. Use the person's own right and left. When legs or other parts are hidden or cut off by the frame, never say unknown: work out the most likely position from what is visible (knee and hip height, where the elbows rest, the camera height) and state it plainly, for example "crouching/squatting with knees raised close to the chest".
"camera": camera height and angle and the shot type, for example "slightly high, close eye-level selfie-style angle" or "slightly low eye level, full body".
"crop": where the frame cuts the body, for example "at the knees and forearms", or "" when the whole figure is in the frame.
"props": a list of the objects the person holds, sits, leans or rests on, each with its place, for example ["the round café table she leans on", "the cup in her left hand"]; [] when none.
"remove": a list of everything else visible in the photo that must go, short nouns, for example ["saucer", "chairs", "brick wall", "pavement", "text"]; include the person's hair, clothing items and jewellery by name.
"floor": true when the feet stand or rest on the ground inside the frame, else false.
"label": two to five words naming the pose, as a sheet of poses would, for example "Crouching, chin on hand".
"seat": what the body's weight rests on: "none" when standing (walking, leaning while standing included); "chair" for a chair, armchair or sofa with a back; "block" for a stool, bench, box, step or ledge without a back; "floor" when sitting, kneeling, crouching or lying on the ground.

Example answer:
{"subject":"the young woman","pose":"seated low, crouching/squatting with knees raised close to the chest, upper body leaning slightly forward toward the camera; head tilted gently to her right, resting the side of the cheek and jaw against the back of the raised right hand, right elbow bent and propped on the right knee; left forearm lying horizontally across the top of the knees with the left hand relaxed; shoulders soft and relaxed","camera":"slightly high, close eye-level selfie-style angle","crop":"at the knees and forearms","props":[],"remove":["long hair","black top","bracelets","buildings","brick wall","chairs","barrels","pavement","plants"],"floor":false,"label":"Crouching, chin on hand","seat":"floor"}`

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

const list = (value: unknown, max: number) =>
  Array.isArray(value)
    ? value
        .map((v) => text(v, 120))
        .filter(Boolean)
        .slice(0, max)
    : []

const SEATS: Seat[] = ['none', 'chair', 'block', 'floor']

/** The seat in the note's words, as Character Create's custom poses name them. */
export const SEAT_WORDS: Record<Seat, string> = {
  none: 'standing',
  chair: 'on a chair',
  block: 'on a seat',
  floor: 'on the floor',
}

/**
 * The note shown on a result: "Crouching, chin on hand · on the floor", then
 * the mannequin's height when it has one, "· 175 cm".
 */
export function noteOf(reading: PoseReading, cm?: number): string {
  return `${reading.label} · ${SEAT_WORDS[reading.seat]}${cm ? ` · ${cm} cm` : ''}`
}

/** The name a result is saved under: the first part of its note. */
export const labelOfNote = (note?: string) => note?.split(' · ')[0]?.trim() || 'Pose'

/** What a result rests on, from its note; standing when the note does not say. */
export function seatOfNote(note?: string): Seat {
  const words = note?.split(' · ')[1]?.trim()
  return SEATS.find((s) => SEAT_WORDS[s] === words) ?? 'none'
}

/** The vision model's answer, checked; undefined when it holds no pose. */
export function parseReading(answer: string): PoseReading | undefined {
  const start = answer.indexOf('{')
  const end = answer.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    const v = JSON.parse(answer.slice(start, end + 1))
    const pose = text(v.pose, 1500).replace(/\.$/, '')
    if (!pose) return undefined
    return {
      subject: text(v.subject, 60) || 'the person',
      pose,
      camera: text(v.camera, 200),
      crop: text(v.crop, 200).replace(/^crop(ped)?\s+/i, ''),
      props: list(v.props, 6),
      remove: list(v.remove, 20),
      floor: v.floor === true,
      label: text(v.label, 40).replace(/\.$/, '') || 'Pose',
      seat: SEATS.find((s) => s === text(v.seat, 10).toLowerCase()) ?? 'none',
    }
  } catch {
    return undefined
  }
}

/** Without a reading: the same template, with the pose left to the image. */
export const NO_READING: PoseReading = {
  subject: 'the person',
  pose: 'every part of the body exactly as in the first image: head tilt and turn, shoulders, torso, each arm, hand and finger, each leg and foot',
  camera: '',
  crop: '',
  props: [],
  remove: ['furniture', 'scenery', 'other people'],
  floor: false,
  label: 'Pose',
  seat: 'none',
}

/** One request: the result at the model's price, plus the two images sent to it. */
export function clonePoseCost(
  model: ModelId,
  output: { width: number; height: number },
  photo: { width: number; height: number },
  service: ServiceId = 'fal',
): number {
  return (
    listPriceOn(service, model, output) + referencesCost(model, [photo, MANNEQUIN_SIZE], service)
  )
}

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function joinAnd(items: string[]): string {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/**
 * The edit prompt: the reading in the fixed template. Image 1 is the photo,
 * image 2 the mannequin, drawn at the height's proportions (as Fashion
 * Extract's is): the photo gives no scale, so the height is said as head
 * lengths and leg length, and the crop and framing stay the photo's.
 */
export function buildClonePosePrompt(
  gender: Gender,
  details = '',
  reading: PoseReading = NO_READING,
  cm: number = DEFAULT_HEIGHTS[gender],
): string {
  const { subject, pose, camera, crop, props, remove, floor } = reading
  const proportions = bodyProportions(cm, gender)
  const always = ['hair', 'clothing', 'shoes', 'jewelry', 'watch', 'accessories']
  const gone = [...new Set([...always, ...remove.map((r) => r.toLowerCase())])]
  const cameraPart = [
    `the exact same camera angle${camera ? ` (${camera})` : ''}`,
    'lens perspective',
    'framing',
    `crop${crop ? ` ${crop}` : ''}`,
    'and figure size and position in the frame as the first image',
  ].join(', ')

  const lines = [
    `Recreate the first image exactly, but replace ${subject} with the faceless glossy white mannequin from the second image (egg-shaped head with no facial features, smooth glossy white material, same ${genders[gender].proportions} proportions as the second image, no hair, no clothing, no shoes, no accessories).`,
    `The mannequin is ${cm} cm tall, shown through its proportions exactly as drawn in the second image: about ${proportions.heads} head lengths tall, legs (soles to crotch) about ${Math.round(proportions.legShare * 100)}% of its height. It keeps these proportions in the pose; the crop and the figure's size in the frame still follow the first image.`,
    `Match ${subject}'s pose precisely: ${pose}. The mannequin's smooth featureless head has the same angle, tilt and facing direction.`,
    `Keep ${cameraPart}. Take only the mannequin's look from the second image, not its standing pose or its framing.`,
  ]
  if (props.length)
    lines.push(
      `${sentence(joinAnd(props))} ${props.length > 1 ? 'are' : 'is'} rendered as clean 3D ${props.length > 1 ? 'objects' : 'object'} in the same shape and position, in the same smooth white material as the mannequin, no text, no pattern.`,
    )
  lines.push(
    `Plain seamless medium neutral gray studio background${floor ? ' and gray floor, with a soft natural contact shadow under the feet' : ''}, darker than the mannequin so the pose stands out${props.length ? '' : ', no other objects'}.`,
    `Remove everything else: ${gone.map((g) => `no ${g}`).join(', ')}, no text, no watermark, no logo.`,
  )
  const extra = details.trim()
  if (extra) lines.push(`Also: ${extra}`)
  lines.push('Clean, soft even studio lighting with gentle shadows, photorealistic 3D render.')
  return lines.join('\n')
}
