import type { SizePreset } from '../prompt/options'
import { type BodyGender, bodyProportions, MIN_AGE, type Proportions } from '../remix/body'
import { type Resolution, ratioLabel, remixSize, resolutions } from '../remix/recipe'

/*
 * Character Create: one person on a grey studio backdrop, drawn to the
 * proportions of their height, age and gender, seen from a chosen angle with
 * a chosen expression. A character photo gives the face; an outfit photo
 * gives the clothes; without one, the character wears the QT studio set.
 */

export type Framing = 'face' | 'half' | 'full'

export const framingOrder: Framing[] = ['face', 'half', 'full']

export const framings: Record<
  Framing,
  { label: string; hint: string; ratio: [number, number]; prompt: string }
> = {
  face: {
    label: 'Close-up',
    hint: 'Head and shoulders, for expressions',
    ratio: [4, 5],
    prompt:
      'Close-up portrait: the head and the top of the shoulders fill the frame, a little space above the hair.',
  },
  half: {
    label: 'Half body',
    hint: 'From the head to the hips',
    ratio: [3, 4],
    prompt:
      'Half-body shot: from the top of the head to just below the hips, the arms in frame, a little space above the hair.',
  },
  full: {
    label: 'Full body',
    hint: 'Head to feet, the whole figure',
    ratio: [9, 16],
    prompt:
      'Full-body shot: the whole person from the top of the head to the soles, both feet on the floor, some space above the head and below the feet; nothing cropped.',
  },
}

/** A turnaround sheet shows three views side by side, so it is wide. */
export const TURNAROUND_RATIO: [number, number] = [16, 9]

export type Expression =
  | 'neutral'
  | 'smile'
  | 'laugh'
  | 'sad'
  | 'cry'
  | 'angry'
  | 'surprised'
  | 'scared'
  | 'shy'
  | 'confident'
  | 'thinking'
  | 'tired'

export const expressionOrder: Expression[] = [
  'neutral',
  'smile',
  'laugh',
  'sad',
  'cry',
  'angry',
  'surprised',
  'scared',
  'shy',
  'confident',
  'thinking',
  'tired',
]

export const expressions: Record<Expression, { label: string; prompt: string }> = {
  neutral: { label: 'Neutral', prompt: 'a calm, neutral expression, mouth closed, eyes open' },
  smile: { label: 'Smile', prompt: 'a warm, natural closed-mouth smile' },
  laugh: { label: 'Laughing', prompt: 'laughing openly, eyes creased, teeth showing' },
  sad: { label: 'Sad', prompt: 'a sad expression, downturned mouth, eyes lowered' },
  cry: { label: 'Crying', prompt: 'crying, tears on the cheeks, eyebrows drawn together' },
  angry: { label: 'Angry', prompt: 'an angry expression, furrowed brows, tight lips' },
  surprised: { label: 'Surprised', prompt: 'surprised, eyebrows raised, eyes wide, mouth open' },
  scared: { label: 'Scared', prompt: 'scared, eyes wide, eyebrows raised and drawn together' },
  shy: { label: 'Shy', prompt: 'a shy, slightly embarrassed smile, gaze a little down' },
  confident: { label: 'Confident', prompt: 'a confident, self-assured look, a slight smile' },
  thinking: { label: 'Thinking', prompt: 'a thoughtful expression, gaze slightly up and aside' },
  tired: { label: 'Tired', prompt: 'a tired expression, heavy eyelids, relaxed face' },
}

/** The angles the view dial snaps to, and how near it must come to snap. */
export const SNAP_ANGLES = [0, 45, 90, 135, 180, -135, -90, -45]
export const SNAP_RANGE = 10

/** Into -179…180, whole degrees. */
export function normalizeAngle(angle: number): number {
  const a = Math.round(angle) % 360
  const b = a > 180 ? a - 360 : a <= -180 ? a + 360 : a
  return b === -180 ? 180 : b
}

/** A dragged angle, pulled onto the nearest special one when it is close. */
export function snapAngle(angle: number): number {
  const a = normalizeAngle(angle)
  const near = Math.round(a / 45) * 45
  return Math.abs(a - near) <= SNAP_RANGE ? normalizeAngle(near) : a
}

const VIEW_NAMES: Record<number, string> = {
  0: 'Front',
  45: '¾ front',
  90: 'Profile',
  135: '¾ back',
  180: 'Back',
}

/**
 * How the camera sees the person. The angle is how far they are turned from
 * facing the camera: positive turns them to face the right of the picture.
 */
export function viewOf(angle: number): { name: string; detail: string; prompt: string } {
  const a = normalizeAngle(angle)
  const abs = Math.abs(a)
  const side = a > 0 ? 'right' : 'left'
  const named = VIEW_NAMES[abs]
  const name = named
    ? abs === 0 || abs === 180
      ? named
      : `${named} · facing ${side}`
    : `Turned ${abs}° ${side}`
  const detail =
    abs === 0
      ? 'Facing the camera, 0°'
      : abs === 180
        ? 'Back to the camera, 180°'
        : `Facing the ${side} of the picture, ${abs}° from the front`
  const prompt =
    abs === 0
      ? 'Front view: the body and face point straight at the camera.'
      : abs === 180
        ? 'Back view: the person stands with their back to the camera; the face is not visible, only the back of the head.'
        : abs === 90
          ? `Side profile: the body is turned 90°, facing the ${side} edge of the picture; one side of the face in pure profile.`
          : abs === 45
            ? `Three-quarter front view: the body and face are turned 45° toward the ${side} of the picture; both eyes visible, the far cheek partly hidden.`
            : abs === 135
              ? `Three-quarter back view: the body is turned 135°, mostly the back toward the camera, facing away to the ${side}; only the edge of the cheek is visible.`
              : `The body is turned ${abs}° from facing the camera, toward the ${side} of the picture (0° faces the camera, 90° is a side profile, 180° is the back).`
  return { name, detail, prompt }
}

/** Under this age the default outfit is loose and knee-length. */
export const ADULT_OUTFIT_AGE = 18

/** The QT studio set, worn when no outfit photo is given. */
export function defaultOutfit(age: number): { summary: string; prompt: string } {
  if (age < ADULT_OUTFIT_AGE)
    return {
      summary:
        'White regular-fit T-shirt with a big red “QT” on the chest, white knee-length shorts, white sneakers with a red “QT” on the side.',
      prompt:
        'a plain white regular-fit crew-neck T-shirt with large bold red letters "QT" printed across the chest, loose white knee-length shorts, and white sneakers with small red letters "QT" on the outer side of each shoe',
    }
  return {
    summary:
      'White fitted T-shirt with a big red “QT” on the chest, white fitted short shorts, white sneakers with a red “QT” on the side.',
    prompt:
      'a plain white fitted crew-neck T-shirt with large bold red letters "QT" printed across the chest, white fitted short shorts, and white sneakers with small red letters "QT" on the outer side of each shoe',
  }
}

export const MIN_HEIGHT = 60
export const MAX_HEIGHT = 230
export const MAX_AGE = 100
export const MAX_DESCRIPTION = 1000

export interface CharacterSpec {
  cm: number
  age: number
  gender: BodyGender
  framing: Framing
  /** Turn from the front, see viewOf. Ignored on a turnaround sheet. */
  angle: number
  turnaround: boolean
  expression: Expression
  description: string
}

/** What is missing before a character can be made, or null. */
export function missingInput(values: {
  cm?: number
  age?: number
  gender?: BodyGender
}): string | null {
  const { cm, age, gender } = values
  if (cm === undefined || !Number.isFinite(cm)) return 'Enter the height in cm.'
  if (cm < MIN_HEIGHT || cm > MAX_HEIGHT)
    return `Enter a height between ${MIN_HEIGHT} and ${MAX_HEIGHT} cm.`
  if (age === undefined || !Number.isFinite(age)) return 'Enter the age.'
  if (age < MIN_AGE || age > MAX_AGE) return `Enter an age between ${MIN_AGE} and ${MAX_AGE}.`
  if (!gender) return 'Choose the gender.'
  return null
}

/** The body as the prompt and the form show it. */
export function proportionsOf(spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>): Proportions {
  return bodyProportions(spec.cm, spec.gender, spec.age)
}

/** "a 25-year-old woman", "an 8-year-old girl". */
export function personWords(age: number, gender: BodyGender): string {
  const noun =
    age < 13
      ? gender === 'female'
        ? 'girl'
        : 'boy'
      : age < 18
        ? gender === 'female'
          ? 'teenage girl'
          : 'teenage boy'
        : gender === 'female'
          ? 'woman'
          : 'man'
  const years = Math.round(age)
  return `${years === 8 || years === 11 || years === 18 || (years >= 80 && years < 90) ? 'an' : 'a'} ${years}-year-old ${noun}`
}

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`

/** The proportions block: what the model can draw, for this age. */
export function bodyBlock(spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>): string {
  const p = proportionsOf(spec)
  const young = spec.age < 18
  const landmarks = p.landmarks
    .filter((l) => (young ? l.name !== 'bust' : true))
    .map((l) => `${l.name} ${l.heads}`)
    .join(', ')
  return [
    'BODY PROPORTIONS',
    `- ${spec.cm} cm tall, shown only through proportions.`,
    young
      ? `- A natural ${spec.age}-year-old build for this height: a child's or teenager's proportions, not a small adult.`
      : '- A natural, healthy adult build for this height.',
    `- Head-to-body ratio about 1:${p.heads}: the whole body is ${p.heads} head lengths tall; each head length is about ${p.headCm} cm.`,
    `- Legs: floor to crotch about ${percent(p.legShare)} of the height (about ${p.legCm} cm).`,
    `- Landmarks in head lengths from the top of the head: ${landmarks}, soles ${p.heads}.`,
    `- Shoulders about ${p.shoulderCm} cm across (${percent(p.shoulderShare)} of the height).`,
    '- Realistic skeleton: no elongated legs, no oversized or undersized head, no exaggerated waist, natural joints; hands and feet of realistic size; arms reach mid-thigh.',
  ].join('\n')
}

/** Image numbers as fal receives them, for the images the run sends. */
export interface PromptImages {
  character?: number
  outfit?: number
  guide?: number
}

export function buildCharacterPrompt(spec: CharacterSpec, images: PromptImages = {}): string {
  const framing = framings[spec.framing]
  const view = viewOf(spec.angle)
  const young = spec.age < 18
  const outfit = defaultOutfit(spec.age)
  const description = spec.description.trim()
  const lines: string[] = []

  lines.push(
    spec.turnaround
      ? `Create a photorealistic character turnaround sheet of ${personWords(spec.age, spec.gender)}.`
      : `Create a photorealistic studio photo of ${personWords(spec.age, spec.gender)}.`,
  )
  if (images.character)
    lines.push(
      `IDENTITY: the person is the one in image ${images.character}. Keep their face, facial features, hair, skin tone and identity exactly; take nothing else from that photo (not its clothes, pose, light or background).`,
    )
  if (description) lines.push(`APPEARANCE: ${description}`)

  lines.push(bodyBlock(spec))
  if (images.guide)
    lines.push(
      `PROPORTION GUIDE: image ${images.guide} is a grey mannequin drawn at exactly these proportions. Match its head size, leg length, shoulder width and overall build. It is only a guide: show a real person, not a mannequin, and turn them as the view below says.`,
    )

  lines.push(
    images.outfit
      ? `OUTFIT: dress the person in the outfit from image ${images.outfit}, fitted to their body: keep its colours, fabric, cut, prints and details; take only the clothes from that photo.`
      : `OUTFIT: ${outfit.prompt}.`,
  )

  if (spec.turnaround)
    lines.push(
      'LAYOUT: the same person three times side by side, evenly spaced, at the same scale, standing on one floor line, all full body: on the left a front view, in the middle a side profile facing right, on the right a back view. Same outfit, same proportions, same lighting in all three.',
    )
  else {
    lines.push(`VIEW: ${view.prompt} The head follows the body, not turned separately.`)
    lines.push(`FRAMING: ${framing.prompt}`)
  }

  lines.push(
    `POSE AND EXPRESSION: standing upright and relaxed, arms hanging naturally at the sides; ${expressions[spec.expression].prompt}.`,
  )
  lines.push(
    'BACKGROUND: a seamless medium-grey studio backdrop, soft even studio lighting, a soft shadow on the floor. Nothing else in the picture: no props, no text, no watermark.',
  )
  lines.push(
    `STYLE: photorealistic, sharp focus, natural skin texture, true-to-life colours${young ? '; age-appropriate and modest' : ''}.`,
  )
  return lines.join('\n\n')
}

/** "Female · 170 cm · 25 y · Full body · Front · Smile". */
export function characterTitle(spec: CharacterSpec): string {
  return [
    spec.gender === 'female' ? 'Female' : 'Male',
    `${spec.cm} cm`,
    `${spec.age} y`,
    spec.turnaround ? 'Turnaround' : framings[spec.framing].label,
    ...(spec.turnaround ? [] : [viewOf(spec.angle).name]),
    expressions[spec.expression].label,
  ].join(' · ')
}

/** The picture's size: the framing's shape at the resolution's longest side. */
export function characterSize(
  framing: Framing,
  turnaround: boolean,
  resolution: Resolution,
): SizePreset {
  const [w, h] = turnaround ? TURNAROUND_RATIO : framings[framing].ratio
  const size = remixSize(w * 1000, h * 1000, resolution)
  return {
    ...size,
    label: `${resolutions[resolution].label} ${ratioLabel(size.width, size.height)}`,
    hint: turnaround ? 'Turnaround sheet' : framings[framing].label,
  }
}

/**
 * The proportion guide is sent for one person in a body shot; a close-up
 * shows too little of the body, and a turnaround has three people.
 */
export function usesGuide(spec: Pick<CharacterSpec, 'framing' | 'turnaround'>): boolean {
  return !spec.turnaround && spec.framing !== 'face'
}

/** The images a plan sends, in order, and their numbers for the prompt. */
export function planImages(plan: {
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'>
  character?: unknown
  outfit?: unknown
}) {
  const order: ('character' | 'outfit' | 'guide')[] = []
  if (plan.character) order.push('character')
  if (plan.outfit) order.push('outfit')
  if (usesGuide(plan.spec)) order.push('guide')
  const numbers: PromptImages = {}
  order.forEach((role, i) => {
    numbers[role] = i + 1
  })
  return { order, numbers }
}
