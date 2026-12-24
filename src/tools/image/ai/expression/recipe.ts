import type { ServiceId } from '@/ai/connections'
/**
 * Clone Expression: a photo of anyone in, the same facial expression on a
 * white mannequin head out, framed, lit and backed like the faces of
 * Character Create's expression sheets, so a result can join them as a
 * custom expression. Free of React and network code, so the prompts and the
 * prices can be tested.
 *
 * Three steps. A vision model finds the face and its mouth. It then
 * describes a close crop of the face area by area, as a sculptor would:
 * forehead, eyebrows, eyes with the cheeks below them, nose, mouth, chin;
 * at the same time it reads an enlarged crop of the mouth as four plain
 * facts (lips sealed or parted, dark gap, which teeth, corners), and those
 * facts write the part of the mouth phrase that says whether it is open and
 * what shows, which the face reading, the mouth small in it, kept guessing.
 * Last, one image request: the face crop as the expression reference (image
 * 1) and the faceless mannequin of Clone Pose as the subject and material
 * (image 2), in a prompt of six parts: the images' roles, the framing, the
 * expression area by area, the material, what not to take, and the light
 * and backdrop.
 *
 * Why not FACS codes on the sheets' neutral head: edited, the neutral head
 * kept pulling the face back to its closed mouth and open eyes, and the
 * coded lines read as a list to obey rather than a face; a reasoning image
 * model (Nano Banana 3) sculpting a faceless head from a natural description
 * and the photo itself came closer.
 */

import { refUrl } from '../character/refs'
import femaleMannequin from '../pose/assets/mannequin-female.webp'
import maleMannequin from '../pose/assets/mannequin-male.webp'
import { listPriceOn, type ModelId, referencesCost } from '../prompt/options'
import type { BodyGender } from '../remix/body'

export const MAX_DETAILS = 500

export type Gender = BodyGender

export const genders: Record<Gender, { label: string; build: string }> = {
  female: { label: 'Female', build: 'feminine' },
  male: { label: 'Male', build: 'masculine' },
}

/** The faceless mannequin each clone is sculpted from: the one Clone Pose uses. */
export const mannequinUrl: Record<Gender, string> = {
  female: femaleMannequin,
  male: maleMannequin,
}

/** The mannequin photos' size, as sent: for the price. */
export const MANNEQUIN_SIZE = { width: 640, height: 1024 }

/** The neutral face of each gender's first expression sheet: what a result looks like, for the picker. */
export const baseHeadUrl = (gender: Gender) => refUrl('expression', { gender, set: 'set-1', n: 1 })

/** The sheets' cell size: the result's shape. */
export const HEAD_SIZE = { width: 462, height: 514 }

/** How strongly the clone shows the expression. */
export type Intensity = 'softer' | 'same' | 'stronger'

export const intensities: Record<Intensity, { label: string; hint: string; prompt: string }> = {
  softer: {
    label: 'Softer',
    hint: 'More subtle',
    prompt:
      'Show every movement of the face a little more subtly than in the first image: the same movements, none added.',
  },
  same: {
    label: 'As in photo',
    hint: 'Exactly as read',
    prompt:
      'Show every movement of the face exactly as strong as in the first image, neither softened nor exaggerated.',
  },
  stronger: {
    label: 'Stronger',
    hint: 'Reads at a glance',
    prompt:
      'Show every movement of the face a little more marked than in the first image, so it reads at a glance: the same movements, none added, not a caricature.',
  },
}

/**
 * The model that reads the face, through fal's OpenRouter vision endpoint:
 * billed by tokens, a fraction of a cent a call. The next one is tried when a
 * model fails; with none, the prompt asks for the expression of the image as
 * it is.
 */
export const DESCRIBE_ENDPOINT = 'openrouter/router/vision'
export const DESCRIBE_MODELS = ['google/gemini-3.8-flash', 'google/gemini-2.5-flash']

/** Which teeth show, as the prompt says it. */
export const TEETH = {
  none: '',
  upper: 'showing only the upper teeth',
  lower: 'showing only the lower teeth',
  both: 'showing both rows of teeth',
} as const
export type Teeth = keyof typeof TEETH

export const EMOTIONS = [
  'happy',
  'sad',
  'angry',
  'surprised',
  'afraid',
  'disgusted',
  'contemptuous',
  'neutral',
  'playful',
  'thoughtful',
  'shy',
] as const
export type Emotion = (typeof EMOTIONS)[number]

/** Where the face is, in thousandths of the photo's width and height. */
export interface FaceBox {
  left: number
  top: number
  right: number
  bottom: number
}

/** The areas of the face, in the order the prompt describes them. */
export const AREAS = ['forehead', 'eyebrows', 'eyes', 'nose', 'mouth', 'chin'] as const
export type Area = (typeof AREAS)[number]

/** What the vision model reads from the face. */
export interface ExpressionReading {
  /** "the young woman": whose expression is copied. */
  subject: string
  /** "Beaming eyes-closed smile": a short name, as the sheets' cells have. */
  label: string
  emotion?: Emotion
  /** "joyful and bubbly": the feel of the face. */
  mood: string
  /**
   * One phrase per area, as a sculptor would carve it: "eyes squeezed into
   * closed crescents, the cheeks puffed up beneath them". The mouth's phrase
   * gives its shape only; whether it is open and what shows comes from lips,
   * gap and teeth. Empty when the area was not read or is hidden.
   */
  areas: Partial<Record<Area, string>>
  lips?: 'sealed' | 'parted'
  gap?: 'none' | 'narrow' | 'wide'
  teeth?: Teeth
  /** Where the mouth corners go, from the mouth close-up. */
  corners?: MouthReading['corners']
  /** Tears on the face: only then are tears drawn. */
  tears: boolean
  /** The mouth was set from its own close-up. */
  mouthChecked?: boolean
  /** More than one face: the largest was read. */
  crowd: boolean
}

/** The first call: is there a face, and where. */
export const LOCATE_PROMPT = `Find the human faces in this photo. Answer with one JSON object only, no markdown:
{"faces": how many human faces are visible (0 when none), "face_box": the largest face, from the hairline to the chin and ear to ear, "mouth_box": the mouth of that face, from one corner of the lips to the other and from the top of the upper lip to the bottom of the lower lip}
Give each box as {"left":…,"top":…,"right":…,"bottom":…} in thousandths of the image width (left, right) and height (top, bottom), each from 0 to 1000.
Example: {"faces":1,"face_box":{"left":520,"top":140,"right":720,"bottom":560},"mouth_box":{"left":580,"top":440,"right":665,"bottom":485}}`

const text = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** The photo holds no face: the run stops before the image is paid for. */
export class NoFaceError extends Error {
  constructor() {
    super(
      'No face was found in the photo. Use a photo where the face is visible and not too small.',
    )
    this.name = 'NoFaceError'
  }
}

/** The JSON object in an answer, or undefined. */
function jsonOf(answer: string): Record<string, unknown> | undefined {
  const start = answer.indexOf('{')
  const end = answer.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    const v = JSON.parse(answer.slice(start, end + 1))
    return v && typeof v === 'object' ? v : undefined
  } catch {
    return undefined
  }
}

/** A face box that makes sense: inside the photo, not inverted, not a speck. */
function parseBox(value: unknown, min = 20): FaceBox | undefined {
  if (!value || typeof value !== 'object') return undefined
  const b = value as Record<string, unknown>
  const [left, top, right, bottom] = [b.left, b.top, b.right, b.bottom].map(Number)
  const ok = [left, top, right, bottom].every((n) => Number.isFinite(n) && n >= 0 && n <= 1000)
  if (!ok || right - left < min || bottom - top < min) return undefined
  return { left, top, right, bottom }
}

/** Where the face and its mouth are. */
export interface Location {
  faces: number
  box?: FaceBox
  mouth?: FaceBox
}

/** The first call's answer: the face count and boxes; a NoFaceError when it saw none. */
export function parseLocation(answer: string): Location | undefined {
  const v = jsonOf(answer)
  if (!v) return undefined
  if (v.faces === 0) throw new NoFaceError()
  const box = parseBox(v.face_box)
  // A mouth box outside the face box is a guess: left out.
  const mouth = parseBox(v.mouth_box, 5)
  const inside =
    mouth &&
    (!box ||
      (mouth.left >= box.left &&
        mouth.right <= box.right &&
        mouth.top >= box.top &&
        mouth.bottom <= box.bottom))
  return {
    faces: typeof v.faces === 'number' ? v.faces : 1,
    ...(box ? { box } : {}),
    ...(inside ? { mouth } : {}),
  }
}

/** What the close-up of the mouth shows: plain facts, each checked on the zoomed mouth. */
export interface MouthReading {
  /** The lips touch along their whole length, or some space shows between them. */
  lips: 'sealed' | 'parted'
  /** Dark space inside the mouth. */
  gap: 'none' | 'narrow' | 'wide'
  teeth: Teeth
  /** Where the corners go from the middle of the lips. */
  corners: 'up' | 'level' | 'down' | 'back'
}

/** The third call, on a close-up of the mouth alone: what is there, not what a smile usually has. */
export const MOUTH_PROMPT = `This is a close-up of one person's mouth. Answer only from what is visible in this image, with one JSON object, no markdown, with the keys in this order:
"look": in a few words, exactly what you see where the upper and lower lips meet: do they touch all along, is there any dark space, is any tooth visible.
"lips": "sealed" when the upper and lower lips touch along their whole length; "parted" when any space shows between them, even a sliver.
"gap": "none" when no dark space shows inside the mouth; "narrow" for a thin dark line or small gap; "wide" for an open mouth.
"teeth": "none", "upper", "lower" or "both": only the rows of teeth you can actually see. "none" when the lips cover them.
"corners": "up", "level", "down" or "back": where the mouth corners go compared with the middle of the lips; "back" when they pull sideways toward the cheeks without rising.
Look closely before answering: a wide, happy smile often keeps the lips sealed with no teeth showing.
Example: {"look":"the lips touch all along in a curved line, no dark space, no teeth","lips":"sealed","gap":"none","teeth":"none","corners":"up"}`

/** The mouth close-up's answer, or undefined when any fact is missing. */
export function parseMouth(answer: string): MouthReading | undefined {
  const v = jsonOf(answer)
  if (!v) return undefined
  const pick = <T extends string>(value: unknown, all: readonly T[]) =>
    all.find((k) => k === text(value, 10).toLowerCase())
  const lips = pick(v.lips, ['sealed', 'parted'] as const)
  const gap = pick(v.gap, ['none', 'narrow', 'wide'] as const)
  const teeth = pick(v.teeth, Object.keys(TEETH) as Teeth[])
  const corners = pick(v.corners, ['up', 'level', 'down', 'back'] as const)
  if (!lips || !gap || !teeth || !corners) return undefined
  return { lips, gap, teeth, corners }
}

/** The crop's longest side as sent: large enough for the lips, lids and creases to read. */
export const CROP_SIDE = { min: 768, max: 1536 }

/**
 * The square to cut from the photo around the face box, in pixels: the face
 * with room for the forehead, chin and ears, as big as the photo allows.
 * Undefined when that square would be most of the photo anyway. The mouth
 * is cut the same way with more room around it (MOUTH_PAD).
 */
export function faceCrop(
  box: FaceBox,
  width: number,
  height: number,
  pad = 1.6,
): { x: number; y: number; side: number } | undefined {
  const w = ((box.right - box.left) / 1000) * width
  const h = ((box.bottom - box.top) / 1000) * height
  const cx = ((box.left + box.right) / 2000) * width
  const cy = ((box.top + box.bottom) / 2000) * height
  const side = Math.round(Math.min(Math.max(w, h) * pad, width, height))
  if (side * side >= width * height * 0.8) return undefined
  const clamp = (n: number, max: number) => Math.round(Math.min(Math.max(n, 0), max))
  return { x: clamp(cx - side / 2, width - side), y: clamp(cy - side / 2, height - side), side }
}

/** Room around the mouth box: the lips with the cheeks and chin around them. */
export const MOUTH_PAD = 2

/** The second call: the face described area by area, as a sculptor would carve it. */
export const DESCRIBE_PROMPT = `Describe the facial expression of the main face in this close-up so a sculptor can carve exactly that expression into a smooth white mannequin head facing the camera. Describe only what you can see: shapes and movements of the face, never what this emotion usually looks like. Make-up, eyeliner, lipstick and natural creases are not movements. Ignore the head's turn and tilt: describe the expression as it would look from straight in front. Sides are as seen in the picture.

Answer with one JSON object only, no markdown, with these keys in this order. Each area is one short phrase of plain visible shapes, like the example; "at rest" for an area that does not move; "hidden" for an area covered by hair, hands or the angle.
"forehead": smooth, or lines across it.
"eyebrows": raised, lowered, drawn together, arched or flat, the inner and outer ends.
"eyes": how open the lids are (wide, open, narrowed, squeezed shut), the shape of the lower lids, and the cheeks just below the eyes (lifted, puffed, at rest).
"nose": at rest, wrinkled on the bridge, nostrils flared or drawn up.
"mouth": its SHAPE only: how wide it stretches, where the corners go (up, level, down, pulled back), whether the lips are pressed, pursed or relaxed, dimples. Do not say here whether it is open or what shows inside: that goes in the next keys.
"lips": "sealed" when the upper and lower lips touch along their whole length; "parted" when any space shows between them, even a sliver.
"teeth": "none", "upper", "lower" or "both": only the rows of teeth you can actually see.
"chin": at rest, raised and wrinkled, or pushed forward.
"tears": true only when tears are visible on the face.
"emotion": one of ${EMOTIONS.map((e) => `"${e}"`).join(', ')}.
"mood": two to four words for the feel of the face.
"label": two to five words naming the expression, as a sheet of expressions would.
"subject": who this is in two or three words, like "the young woman".

Look closely at the mouth before answering: a wide, happy smile often keeps the lips sealed with no teeth showing.

Example: {"forehead":"relaxed and smooth","eyebrows":"softly raised and arched in a happy curve","eyes":"squeezed into closed crescent shapes, the cheeks puffed up and pushing up beneath them","nose":"at rest, the nostrils slightly flared","mouth":"a wide smile, the corners turned up high into the cheeks, the lips relaxed","lips":"sealed","teeth":"none","chin":"rounded and soft","tears":false,"emotion":"happy","mood":"joyful and bubbly","label":"Beaming eyes-closed smile","subject":"the young woman"}

When there is no human face, answer {"faces":0}.`

/**
 * The face reading's mouth with the close-up's facts, which see what the
 * whole face, the mouth small in it, left to guessing. Sealed lips show no
 * teeth.
 */
export function applyMouth(reading: ExpressionReading, mouth: MouthReading): ExpressionReading {
  return {
    ...reading,
    lips: mouth.lips,
    gap: mouth.lips === 'sealed' ? 'none' : mouth.gap,
    teeth: mouth.lips === 'sealed' ? 'none' : mouth.teeth,
    corners: mouth.corners,
    mouthChecked: true,
  }
}

/** The second call's answer: undefined when it is unusable, a NoFaceError when it saw no face. */
export function parseReading(answer: string): ExpressionReading | undefined {
  const v = jsonOf(answer)
  if (!v) return undefined
  if (v.faces === 0) throw new NoFaceError()
  const areas: ExpressionReading['areas'] = {}
  for (const area of AREAS) {
    const phrase = text(v[area], 240).replace(/\.$/, '')
    if (phrase && phrase.toLowerCase() !== 'hidden') areas[area] = phrase
  }
  if (!Object.keys(areas).length) return undefined
  const lips = (['sealed', 'parted'] as const).find((k) => k === text(v.lips, 10).toLowerCase())
  const teeth = (Object.keys(TEETH) as Teeth[]).find((k) => k === text(v.teeth, 10).toLowerCase())
  const emotion = EMOTIONS.find((e) => e === text(v.emotion, 20).toLowerCase())
  return {
    subject: text(v.subject, 60) || 'the person',
    label: text(v.label, 40).replace(/\.$/, '') || 'Expression',
    ...(emotion ? { emotion } : {}),
    mood: text(v.mood, 80).replace(/\.$/, ''),
    areas,
    ...(lips ? { lips } : {}),
    ...(teeth ? { teeth: lips === 'sealed' ? 'none' : teeth } : {}),
    tears: v.tears === true,
    crowd: false,
  }
}

/** Words that open a mouth or show teeth: a mouth shape with them is dropped when the lips are sealed. */
const OPENING =
  /\b(open|opened|parted|apart|teeth|tooth|grin|grinning|laugh|laughing|gap|tongue)\b/i

/** A mouth shape from the close-up's corners alone, when the reading's own shape cannot be kept. */
const CORNER_SHAPES = {
  up: 'a smile, the corners turned up into the cheeks',
  level: 'a relaxed line, the corners level',
  down: 'the corners turned down',
  back: 'the corners pulled straight back toward the cheeks',
} as const

/**
 * The mouth phrase: its shape, then whether it is open and what shows, said
 * positively. A sealed mouth is "the lips sealed together in one continuous
 * line", never "no teeth": image models draw what a prompt names.
 */
export function mouthPhrase(reading: ExpressionReading): string {
  const shape = reading.areas.mouth ?? ''
  const { lips, gap, teeth = 'none' } = reading
  if (!lips) return shape
  if (lips === 'sealed') {
    const kept = OPENING.test(shape)
      ? reading.corners
        ? CORNER_SHAPES[reading.corners]
        : ''
      : shape
    const closed = 'the upper and lower lips sealed together all along in one continuous line'
    return kept ? `${kept}, ${closed}` : closed
  }
  const shows = TEETH[teeth]
  const opening =
    gap === 'wide'
      ? `the mouth open${shows ? `, ${shows}` : ''}`
      : shows
        ? `the lips slightly parted, ${shows}, the upper and lower teeth touching`
        : 'the lips parted only a sliver, a thin dark line between them'
  return shape ? `${shape}, ${opening}` : opening
}

/** The expression, area by area, as one sculptor's sentence; empty without a reading. */
export function expressionPhrase(reading: ExpressionReading): string {
  const names: Record<Area, string> = {
    forehead: 'forehead',
    eyebrows: 'eyebrows',
    eyes: 'eyes',
    nose: 'nose',
    mouth: 'mouth',
    chin: 'chin',
  }
  const parts = AREAS.map((area) => {
    const phrase = area === 'mouth' ? mouthPhrase(reading) : (reading.areas[area] ?? '')
    if (!phrase) return ''
    // "forehead at rest", "forehead relaxed and smooth"; "mouth in a wide smile", "mouth with the lips sealed".
    if (phrase.toLowerCase().startsWith(names[area])) return phrase
    if (/^an? /i.test(phrase)) return `${names[area]} in ${phrase}`
    if (/^the /i.test(phrase)) return `${names[area]} with ${phrase}`
    return `${names[area]} ${phrase}`
  }).filter(Boolean)
  return parts.join(', ')
}

/** The mouth in a few words, for the note. */
function mouthShort(reading: ExpressionReading): string {
  if (!reading.lips) return ''
  if (reading.lips === 'sealed') return 'lips sealed'
  return reading.gap === 'wide' ? 'mouth open' : 'lips parted'
}

/**
 * The note shown on a result: what was read, so a wrong result shows whether
 * the reading or the image went astray, and what fal billed for the image.
 * "Beaming eyes-closed smile · happy · lips sealed · mouth zoomed · $0.052".
 */
export function noteOf(reading: ExpressionReading, cost?: number): string {
  const parts = [
    reading.label,
    reading.emotion ?? '',
    mouthShort(reading),
    reading.teeth && reading.teeth !== 'none' ? `${reading.teeth} teeth` : '',
    reading.tears ? 'tears' : '',
    reading.crowd ? 'largest face' : '',
    reading.mouthChecked ? 'mouth zoomed' : '',
    cost !== undefined && Number.isFinite(cost) ? `image $${cost.toFixed(3)}` : '',
  ]
  return parts.filter(Boolean).join(' · ')
}

/** The name a result is saved under: the first part of its note. */
export const labelOfNote = (note?: string) => note?.split(' · ')[0]?.trim() || 'Expression'

/** Without a reading: the same prompt, with the expression left to the image. */
export const NO_READING: ExpressionReading = {
  subject: 'the person',
  label: 'Expression',
  mood: '',
  areas: {},
  tears: false,
  crowd: false,
}

/** One request: the result at the model's price, plus the two images sent to it. */
export function cloneExpressionCost(
  model: ModelId,
  output: { width: number; height: number },
  photo: { width: number; height: number },
  service: ServiceId = 'fal',
): number {
  return (
    listPriceOn(service, model, output) + referencesCost(model, [photo, MANNEQUIN_SIZE], service)
  )
}

/**
 * The prompt, in six parts: the images' roles, the framing, the expression
 * area by area, the material, what not to take, and the light and backdrop.
 * Image 1 is a colour close-up of the face, image 2 the faceless mannequin.
 */
export function buildCloneExpressionPrompt(
  gender: Gender,
  intensity: Intensity = 'same',
  details = '',
  reading: ExpressionReading = NO_READING,
): string {
  const { subject, emotion, mood, tears, teeth } = reading
  const build = genders[gender].build
  const expression = expressionPhrase(reading)
  const feel = [emotion, mood].filter(Boolean).join(', ')
  const lines = [
    `Using the second image (the glossy white faceless ${build} mannequin) as the subject and material reference, and the first image (a close-up of ${subject}'s face) as the facial expression reference only.`,
    `Create a close-up portrait of the mannequin's bald head, neck and the top of the shoulders, perfectly frontal, straight-on camera: the head upright and level, not turned or tilted, the face centred and symmetrical, looking directly at the camera, the head filling most of the height of the picture. If the face in the first image is turned or tilted, show its expression as it would look from straight in front.`,
    expression
      ? `Sculpt the mannequin's smooth glossy white head with the exact facial expression cloned from the first image: ${expression}.`
      : `Sculpt the mannequin's smooth glossy white head with the exact facial expression cloned from the first image: the forehead, eyebrows, eyes and the cheeks below them, nose, mouth and chin exactly as in the first image.`,
    ...(feel ? [`The whole face reads as ${feel}.`] : []),
    ...(tears ? ['Clear glossy tears run down the cheeks, as in the first image.'] : []),
    intensities[intensity].prompt,
    `The face is the same seamless glossy white mannequin material as the second image, monochrome, no skin texture, no hair, no makeup, no realistic human coloring, no eyeballs or pupils: the features${teeth && teeth !== 'none' ? ', the teeth included,' : ''} are sculpted into the white surface like a mannequin.`,
    `Do not copy ${subject}'s identity, face shape, hair, make-up, glasses, jewellery, clothing, hands or background.`,
    'Dark charcoal grey studio backdrop, soft studio lighting with a gentle rim light to make the white head stand out, high detail product-style photograph.',
  ]
  const extra = details.trim()
  if (extra) lines.push(`Also: ${extra}`)
  return lines.join('\n')
}
