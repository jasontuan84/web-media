import type { ServiceId } from '@/ai/connections'
/**
 * Clone Hair: a photo of anyone in, their hairstyle on a faceless white
 * mannequin out, as one sheet of three views (front, side, back) on the grey
 * studio backdrop of the other clone tools. Free of React and network code,
 * so the prompts, the sizes and the prices can be tested.
 *
 * Two steps, as Clone Pose: a vision model reads the hair into a few fields
 * (how long, the style in words, each view, which side says more, what is in
 * the hair); the edit prompt is those fields in one fixed template. The
 * reading comes before the run is listed, because the sheet's shape depends
 * on it: long hair gets a taller sheet, so a short cut is not shown small.
 */

import { listPriceOn, type ModelId, referencesCost, type SizePreset } from '../prompt/options'
import { type Resolution, resolutions } from '../remix/recipe'

export type { Resolution } from '../remix/recipe'
export { resolutions } from '../remix/recipe'

export const MAX_DETAILS = 500
/** The photo of the hair, and up to this many more of the same hair from other angles. */
export const MAX_ANGLES = 2

export type Gender = 'female' | 'male'

export const genders: Record<Gender, { label: string; build: string }> = {
  female: { label: 'Female', build: 'slender feminine' },
  male: { label: 'Male', build: 'athletic masculine' },
}

/** The mannequin photos' size, as sent: for the price. */
export const MANNEQUIN_SIZE = { width: 640, height: 1024 }

/** Where the hair ends, as read from the photo. */
export type Length = 'short' | 'shoulder' | 'chest' | 'waist' | 'hip'

export const LENGTHS: Length[] = ['short', 'shoulder', 'chest', 'waist', 'hip']

export const lengthWords: Record<Length, string> = {
  short: 'short',
  shoulder: 'to the shoulders',
  chest: 'to the chest',
  waist: 'to the waist',
  hip: 'to the hips',
}

/** How much of the mannequin each view shows. */
export type Framing = 'head' | 'bust' | 'half'
/** The form's choice: a framing, or the one that fits the hair read from the photo. */
export type FramingChoice = 'auto' | Framing

export const framings: Record<
  Framing,
  { label: string; hint: string; ratio: [number, number]; shows: string; ends: string }
> = {
  head: {
    label: 'Head',
    hint: 'Short, tied up, to the shoulders',
    ratio: [16, 9],
    shows: 'the head, the neck and the shoulders',
    ends: 'just below the shoulders',
  },
  bust: {
    label: 'Bust',
    hint: 'To the chest or mid back',
    ratio: [3, 2],
    shows: 'the head and the upper body down to the bottom of the ribs',
    ends: 'at the bottom of the ribs',
  },
  half: {
    label: 'Half body',
    hint: 'To the waist or the hips',
    ratio: [4, 3],
    shows: 'the head and the body down to the top of the thighs',
    ends: 'at the top of the thighs',
  },
}

export const framingOrder: Framing[] = ['head', 'bust', 'half']
export const DEFAULT_FRAMING: FramingChoice = 'auto'

/** The framing that shows hair of a length whole, without showing more of the body than it needs. */
export function framingFor(length: Length): Framing {
  if (length === 'short' || length === 'shoulder') return 'head'
  return length === 'chest' ? 'bust' : 'half'
}

/** The framing a run uses: the chosen one, or the one the reading's length asks for. */
export const resolveFraming = (choice: FramingChoice, reading: HairReading): Framing =>
  choice === 'auto' ? framingFor(reading.length) : choice

/** The three views, left to right. */
export const VIEWS = ['front', 'side', 'back'] as const
export type View = (typeof VIEWS)[number]

const roundTo16 = (value: number) => Math.max(16, Math.round(value / 16) * 16)

/**
 * The sheet's size: three views side by side, each a third of the width, so
 * the width is a multiple of 48 (three times the 16 the models want) and a
 * view can be cut out exactly. 2K is 2016 px wide, not 2048.
 */
export function sheetSize(framing: Framing, res: Resolution) {
  const [w, h] = framings[framing].ratio
  const width = Math.floor(resolutions[res].side / 48) * 48
  const height = roundTo16((width * h) / w)
  return {
    // Runs keep this; the id only has to be stable for display.
    id: 'full_hd',
    label: `${resolutions[res].label} ${framings[framing].label.toLowerCase()}`,
    ratio: `${w}:${h}`,
    width,
    height,
    hint: 'Front, side, back',
  } satisfies SizePreset
}

/** One view's place in the sheet, in pixels. */
export function viewBox(sheet: { width: number; height: number }, index: number) {
  const width = Math.floor(sheet.width / VIEWS.length)
  return { x: index * width, y: 0, width, height: sheet.height }
}

/**
 * The model that reads the hair first, through the service's vision
 * endpoint: billed by tokens, a fraction of a cent. The next one is tried
 * when a model fails; with none, the template is filled with plain defaults.
 */
export const DESCRIBE_MODELS = ['google/gemini-3.8-flash', 'google/gemini-2.5-flash']

/** What the vision model reads from the photo. */
export interface HairReading {
  /** "Long layered waves": a short name for the style. */
  label: string
  /** Where the hair ends. */
  length: Length
  /** The whole style in one or two sentences: cut, texture, volume, parting, fringe, how it is tied, colour. */
  style: string
  /** What each view shows; hidden sides are worked out from what is visible. */
  front: string
  side: string
  back: string
  /** The side of the person's own head that says more about the style (the parting, a swept fringe). */
  profile: 'left' | 'right'
  /** Decorations in the hair, each with its place: "a red ribbon bow at the back of the crown". */
  accessories: string[]
  /** What holds the style together when the decorations go: "the ponytail is held at the crown". */
  holds: string[]
  /** Everything else on the head that is not hair: "sunglasses", "earrings", "a cap". */
  remove: string[]
}

export const DESCRIBE_PROMPT = `You write the variable parts of an image prompt that recreates the hairstyle of the main person in the attached photo or photos on a faceless white mannequin, shown from the front, the side and the back. All photos show the same person and the same hairstyle. Look carefully and answer with one JSON object only, no markdown, with these keys:

"label": two to five words naming the hairstyle, as a hairdresser's lookbook would, for example "Long layered waves" or "High sleek ponytail".
"length": where the longest hair ends when it hangs or as it is worn: "short" (above the chin), "shoulder" (chin to shoulders, and any style tied up on the head such as a bun), "chest" (below the shoulders to the chest or mid back), "waist" or "hip". A ponytail or braid counts by where its end reaches.
"style": one or two detailed sentences so a wig maker could build it: the cut and silhouette, the length, the texture (straight, wavy, curly, coily) and thickness, the volume and where it sits, the parting (centre, left, right, none) using the person's own left and right, the fringe or face-framing strands, how it is tied, braided, pinned or twisted and where, and the colour with any highlights or roots.
"front": one sentence: what the hair looks like from straight in front: hairline, parting, fringe, how it frames the face, what falls in front of the shoulders.
"side": one sentence: the hair in profile: how it covers or clears the ear, the shape at the crown and the nape, where a tie, bun or braid sits.
"back": one sentence: the hair from directly behind: the outline at the bottom (straight, U, V, layered), how it falls or is gathered, the back of any bun, braid or ponytail. When the back is not visible, never say unknown: work out the most likely back from the front and side and state it plainly.
"profile": "left" or "right": which side of the person's own head shows more of the style (the side of the parting, a side-swept fringe, a side braid). "left" when both sides are alike.
"accessories": a list of the decorations worn in the hair, each with its colour and place, for example ["a red satin ribbon bow at the back of the crown", "two gold hair clips above the right temple"]; [] when none. Hair ties, scrunchies, headbands, clips, pins, ribbons, flowers and hair jewellery count; hats, caps, hoods, helmets, glasses and headphones do not.
"holds": for a style that an accessory holds in place, where it is held, for example ["the ponytail is gathered at the crown", "the braid is fastened at its end"]; [] when the hair is loose.
"remove": a list of everything else on or near the head that is not hair, short nouns, for example ["sunglasses", "earrings", "cap", "headphones"]; [] when none.

Example answer:
{"label":"Long layered waves","length":"chest","style":"Long, thick hair to the chest in soft loose waves from the cheekbones down, long layers with the ends curling inward, a deep parting on her left, long face-framing strands swept to her right, glossy dark brown with warm caramel highlights through the lengths.","front":"From the front the parting sits above her left eye, a long sweep of hair crosses the forehead toward her right temple, and wavy lengths fall in front of both shoulders to the chest.","side":"In profile the hair lifts softly at the crown, covers the ear completely and falls in waves past the collarbone.","back":"From behind the hair hangs in a soft U-shaped outline at mid back, in loose layered waves with no parting visible at the crown.","profile":"left","accessories":[],"holds":[],"remove":["earrings"]}`

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

const list = (value: unknown, max: number) =>
  Array.isArray(value)
    ? value
        .map((v) => text(v, 160))
        .filter(Boolean)
        .slice(0, max)
    : []

/** The vision model's answer, checked; undefined when it holds no hairstyle. */
export function parseReading(answer: string): HairReading | undefined {
  const start = answer.indexOf('{')
  const end = answer.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    const v = JSON.parse(answer.slice(start, end + 1))
    const style = text(v.style, 1200)
    if (!style) return undefined
    const length = text(v.length, 12).toLowerCase()
    return {
      label: text(v.label, 40).replace(/\.$/, '') || 'Hairstyle',
      length: LENGTHS.find((l) => l === length) ?? 'chest',
      style,
      front: text(v.front, 500),
      side: text(v.side, 500),
      back: text(v.back, 500),
      profile: text(v.profile, 8).toLowerCase() === 'right' ? 'right' : 'left',
      accessories: list(v.accessories, 8),
      holds: list(v.holds, 4),
      remove: list(v.remove, 12),
    }
  } catch {
    return undefined
  }
}

/** Without a reading: the same template, with the hair left to the photo, framed for the middle length. */
export const NO_READING: HairReading = {
  label: 'Hairstyle',
  length: 'chest',
  style:
    'exactly the hairstyle of the first image: the same cut, length, texture, volume, parting, fringe and colour, tied or loose as it is there',
  front: '',
  side: '',
  back: '',
  profile: 'left',
  accessories: [],
  holds: [],
  remove: [],
}

/** The note shown on a result: "Long layered waves · to the chest · bust". */
export function noteOf(reading: HairReading, framing: Framing, accessories: boolean): string {
  const kept = accessories && reading.accessories.length ? ' · with accessories' : ''
  return `${reading.label} · ${lengthWords[reading.length]} · ${framings[framing].label.toLowerCase()}${kept}`
}

/** The name a result is saved under: the first part of its note. */
export const labelOfNote = (note?: string) => note?.split(' · ')[0]?.trim() || 'Hairstyle'

/** A run's title. */
export const titleFor = (gender: Gender, label?: string) =>
  `${label && label !== NO_READING.label ? label : 'Hairstyle'} on a ${genders[gender].label.toLowerCase()} mannequin`

/** One request: the sheet at the model's price, plus the photos and the mannequin sent to it. */
export function cloneHairCost(
  model: ModelId,
  output: { width: number; height: number },
  photos: { width: number; height: number }[],
  service: ServiceId = 'fal',
): number {
  return (
    listPriceOn(service, model, output) +
    referencesCost(model, [...photos, MANNEQUIN_SIZE], service)
  )
}

function joinAnd(items: string[]): string {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

const stop = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`)

/**
 * The edit prompt: the reading in the fixed template. The photos of the hair
 * come first (image 1, and 2 and 3 when more angles were added), the
 * mannequin last. What matters most comes first: one sheet, three views of
 * one head; then the hair; then each view; then what stays out.
 */
export function buildCloneHairPrompt(
  gender: Gender,
  framing: Framing,
  keepAccessories: boolean,
  details = '',
  reading: HairReading = NO_READING,
  photos = 1,
): string {
  const { style, front, side, back, profile, accessories, holds, remove } = reading
  const frame = framings[framing]
  const mannequin = photos + 1
  const source =
    photos > 1
      ? `Images 1 to ${photos} are photos of the same person from different angles: together they show the hairstyle to copy`
      : 'Image 1 is a photo of a person: it shows the hairstyle to copy'
  // Seen from its left side, a head points to the left of the picture.
  const faces =
    profile === 'right'
      ? 'its right side to the camera, the head pointing to the right of the picture'
      : 'its left side to the camera, the head pointing to the left of the picture'
  const wears = keepAccessories && accessories.length > 0

  const lines = [
    `${source}. Image ${mannequin} is a faceless glossy white mannequin. Make a new image: a hairstyle reference sheet, one wide picture with three views of the same mannequin wearing this hairstyle, side by side in three equal columns, left to right: front view, side view, back view.`,
    `The mannequin is the one of image ${mannequin}: egg-shaped head with no facial features, no eyes, no eyebrows, no mouth, smooth glossy white material, ${genders[gender].build} build, no clothing, no jewellery. Take only its look from image ${mannequin}, not its pose or its framing. In all three views it stands upright with a level head and relaxed shoulders, arms down.`,
    `The hair is real hair, not white and not sculpted: ${stop(style)} It is the same hair in all three views: the same length, colour, texture, volume and parting, each strand group where it would be when the head is turned.`,
    `Left column, front view: the mannequin faces the camera straight on. ${front}`.trim(),
    `Middle column, side view: a true profile, the mannequin turned 90 degrees, ${faces}. ${side}`.trim(),
    `Right column, back view: the mannequin seen from directly behind. ${back}`.trim(),
    `Each column shows ${frame.shows}, cut ${frame.ends}, with the whole hairstyle inside the column and clear space above the head and beside the hair. The three heads are the same size, with the eye line at the same height, each centred in its column. The same camera height (eye level) and lens in all three.`,
  ]
  if (wears)
    lines.push(
      `Keep the hair accessories exactly as in the photo, in the same place, colour and size, and show each in every view it would be visible from: ${joinAnd(accessories)}.`,
    )
  else {
    const held = holds.length
      ? ` The style keeps its shape: ${joinAnd(holds)}, held by a thin plain elastic or pins in the colour of the hair, barely visible.`
      : ''
    lines.push(
      `No hair accessories: no clips, no ribbons, no bows, no headbands, no scrunchies, no flowers, no hair jewellery.${held}`,
    )
  }
  const gone = [
    ...new Set([
      'face',
      'skin',
      'make-up',
      'clothing',
      'jewellery',
      'glasses',
      'hat',
      'headphones',
      ...remove.map((r) => r.toLowerCase()),
    ]),
  ]
  lines.push(
    `Take nothing else from the photo: ${gone.map((g) => `no ${g}`).join(', ')}, none of its background, pose or lighting.`,
    'Plain seamless medium neutral gray studio background across the whole sheet, darker than the mannequin so the hair stands out; no dividing lines, no frames, no borders, no text, no labels, no watermark, no logo.',
  )
  const extra = details.trim()
  if (extra) lines.push(`Also: ${extra}`)
  lines.push(
    'Clean, soft even studio lighting from the front with gentle shadows, every strand sharp, photorealistic.',
  )
  return lines.join('\n')
}
