import type { SizePreset } from '../prompt/options'
import {
  type BodyGender,
  bodyProportions,
  heightScore,
  MIN_AGE,
  type Proportions,
} from '../remix/body'
import { type Resolution, ratioLabel, remixSize, resolutions } from '../remix/recipe'
import { CROP_AT, landmarkAt } from './figure'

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
      'Close-up portrait, cropped at the upper chest: the head near the top with a little space above the hair, and the bottom edge of the picture cutting across the chest just below the collarbones. The head (top of the hair to the chin) fills about half of the picture height; the shoulders reach the sides of the frame. Nothing below the upper chest is in the picture: no waist, belt, sash, hands or arms below the shoulders. Not a half-body shot, however long the hair or clothes are.',
  },
  half: {
    label: 'Half body',
    hint: 'From the head to the waist',
    ratio: [3, 4],
    prompt:
      'Medium shot, waist up: the head near the top with a little space above the hair, and the bottom edge of the picture cutting across the waist, just below the belt line. The person fills the frame from top to bottom: the head (top of the skull to the chin) takes about a quarter of the picture height. The hips, thighs, knees and legs are not in the picture; the hands may be cut off by the bottom edge. Not a three-quarter or full-length shot, however long the clothes are.',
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
  | 'tearfulSmile'
  | 'silentTears'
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
  'tearfulSmile',
  'silentTears',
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
  tearfulSmile: {
    label: 'Tearful smile',
    prompt:
      'smiling through tears, moved and relieved: a gentle, slightly trembling smile, the eyes glistening and a little red at the rims, a tear running down one cheek, the eyebrows softly raised in the middle',
  },
  silentTears: {
    label: 'Silent tears',
    prompt:
      'crying silently: the face still and composed, the mouth closed and the lips pressed lightly together, wet eyes looking ahead, tears running quietly down both cheeks; not sobbing, the face not scrunched',
  },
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
          ? `True side profile, exactly 90°: the head, shoulders, chest, hips and feet all turned the same way, the whole body seen edge-on from the side. Only one side of the face is visible, in pure profile: one eye, the nose and lips in outline. The shoulders look narrow, as seen side-on; the far arm and far leg are mostly hidden behind the body; the front of the clothes and any chest print are seen from the side and mostly hidden. Both feet point toward the ${side} edge of the picture. Not a three-quarter view, and the head is not turned separately from the body.`
          : abs === 45
            ? `Three-quarter front view: the body and face are turned 45° toward the ${side} of the picture; both eyes visible, the far cheek partly hidden.`
            : abs === 135
              ? `Three-quarter back view: the body is turned 135°, mostly the back toward the camera, facing away to the ${side}; only the edge of the cheek is visible.`
              : `The body is turned ${abs}° from facing the camera, toward the ${side} of the picture (0° faces the camera, 90° is a side profile, 180° is the back).`
  // "Toward the right" is read as the person's own right as often as the
  // picture's, and the pose comes out mirrored: say which side is nearer.
  const sides =
    abs === 0 || abs === 180
      ? ''
      : ` Direction, exactly as seen in the picture: the nose and chest point toward the ${side} edge of the image (the viewer's ${side}). The ${side} side of their body (their ${side} shoulder, arm, hip and cheek) is nearer the camera, the other side farther away. Do not mirror this.`
  return { name, detail, prompt: prompt + sides }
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

/** Tall, average or petite for the age and gender: z-scores of ±1 and beyond. */
export function buildOf(
  cm: number,
  age: number,
  gender: BodyGender,
): 'tall' | 'average' | 'petite' {
  const z = heightScore(cm, age, gender)
  return z >= 1 ? 'tall' : z <= -1 ? 'petite' : 'average'
}

/**
 * The body in words first, a build image models know from photos ("fashion
 * model physique"), then the few numbers that matter. Results drift toward an
 * average person whatever the numbers say; a named build moves them more.
 */
function buildLine(spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>): string {
  if (spec.age < 18)
    return `- Body type: a natural ${spec.age}-year-old build for this height: a child's or teenager's proportions, not a small adult.`
  const build = buildOf(spec.cm, spec.age, spec.gender)
  const female = spec.gender === 'female'
  if (build === 'tall')
    return female
      ? '- Body type: tall, slim and long-limbed; a naturally athletic, elegant fashion-model physique.'
      : '- Body type: tall, lean and long-limbed; a naturally athletic male-model physique.'
  if (build === 'petite')
    return female
      ? '- Body type: petite and slim, naturally proportioned for a short adult woman.'
      : '- Body type: compact and naturally proportioned for a short adult man.'
  return female
    ? '- Body type: an average, natural adult female build for this height.'
    : '- Body type: an average, natural adult male build for this height.'
}

function anatomyLine(spec: Pick<CharacterSpec, 'age' | 'gender'>): string {
  if (spec.age < 18)
    return `- Anatomy: realistic, age-appropriate ${spec.age}-year-old anatomy; natural shoulders, knees at the right height, hands and feet of real size, arms reaching mid-thigh; natural soft-tissue distribution.`
  return spec.gender === 'female'
    ? '- Anatomy: natural collarbones and shoulder structure; a defined but not cinched waist; a realistic female pelvis and hips; knees at the right height; slim, natural ankles; hands and feet of real size; arms reaching mid-thigh; natural muscle and soft-tissue distribution.'
    : '- Anatomy: natural collarbones and broad shoulder structure; a realistic male pelvis with narrow hips; knees at the right height; natural ankles; hands and feet of real size; arms reaching mid-thigh; natural muscle and soft-tissue distribution.'
}

/** What a close-up shows of the body: the build, the head and the shoulders. */
export function portraitBody(spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>): string {
  const p = proportionsOf(spec)
  // The build without limbs: "long-limbed" asked for a shot that shows them.
  const build = buildLine(spec)
    .replace(' and long-limbed', '')
    .replace(', lean and long-limbed', ' and lean')
  return [
    'BODY',
    build,
    `- Head and shoulders in natural proportion: the head about ${p.headCm} cm from the top of the skull to the chin, the shoulders about ${p.shoulderCm} cm across; a natural neck. Do not enlarge the head.`,
    '- A real, living person with natural skin, not a mannequin or a doll.',
  ].join('\n')
}

/**
 * What a waist-up shot shows of the body: no legs, knees or ankles, which
 * asked for a shot that shows them.
 */
export function halfBody(spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>): string {
  const p = proportionsOf(spec)
  return [
    'BODY PROPORTIONS (upper body)',
    buildLine(spec).replace(' and long-limbed', '').replace(', lean and long-limbed', ' and lean'),
    `- Head size: from the top of the skull to the chin the head is ${p.headCm} cm, 1/${p.heads} of the person's ${spec.cm} cm height; hair volume does not count. Do not enlarge or shrink the head.`,
    `- Shoulders about ${p.shoulderCm} cm across; natural collarbones, neck, arms and hands of real size.`,
    '- A real, living person with natural skin, not a mannequin or a doll.',
  ].join('\n')
}

/** The body block for the framing: only what the picture shows. */
export function bodyFor(
  spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender' | 'framing' | 'turnaround'>,
): string {
  if (spec.turnaround || spec.framing === 'full') return bodyBlock(spec)
  return spec.framing === 'face' ? portraitBody(spec) : halfBody(spec)
}

/** The proportions block: what the model can draw, for this age. */
export function bodyBlock(spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>): string {
  const p = proportionsOf(spec)
  return [
    'BODY PROPORTIONS',
    `- ${spec.cm} cm tall, shown only through proportions.`,
    buildLine(spec),
    `- Head-to-body ratio 1:${p.heads}: the whole body is ${p.heads} head lengths tall.`,
    `- Head size: from the top of the skull to the chin the head is ${p.headCm} cm, 1/${p.heads} of the height and no more; hair volume does not count. Do not enlarge the head or face, as images often do: a head drawn too big makes the person look shorter.`,
    `- Legs: floor to crotch ${percent(p.legShare)} of the height (about ${p.legCm} cm).`,
    `- Shoulders about ${p.shoulderCm} cm across (${percent(p.shoulderShare)} of the height).`,
    anatomyLine(spec),
    '- Avoid: drawn or illustrated proportions, elongated limbs, an oversized or undersized head, a cinched waist, distorted joints.',
    '- Keep exactly these proportions in every image, view, pose and outfit of this person.',
    '- A real, living person with natural skin, not a mannequin or a doll.',
  ].join('\n')
}

/** Image numbers as fal receives them, for the images the run sends. */
export interface PromptImages {
  /** A result to refine: the picture the edit starts from. */
  result?: number
  character?: number
  outfit?: number
  guide?: number
}

const identityLine = (n: number) =>
  `IDENTITY: the person is the one in image ${n}, recognisable at a glance as the same person. Copy exactly: the face shape and jawline, the chin, the eyes (size, shape, eyelids, colour), the eyebrows (shape and thickness), the nose, the lips, the skin tone and texture, and every mole, freckle or mark in the same place. Copy the hair exactly: length, colour, texture and waves or curls, the parting and its side, the volume at the crown, the fringe, and how it falls over the shoulders. Do not beautify, slim or restyle the face or hair. The face is small in a body shot: keep it sharp and detailed so the likeness holds. Take nothing else from that photo (not its clothes, pose, light or background).`

const guideLine = (n: number, framing: Framing = 'full') =>
  framing === 'half'
    ? `PROPORTION AND FRAMING GUIDE: image ${n} is a grey mannequin drawn at exactly these proportions and framed exactly like the picture to make, cut off at the waist. Match its head size (not smaller, not bigger), its shoulder width and its framing: the head as big in the frame and the bottom edge at the same place on the body. It is only a guide: show a real person, not a mannequin, and turn them as the view below says.`
    : `PROPORTION GUIDE: image ${n} is a grey mannequin drawn at exactly these proportions. Match its head size (not bigger), leg length, shoulder width and overall build. It is only a guide: show a real person, not a mannequin, and turn them as the view below says.`

/**
 * The outfit photo, copied garment by garment. Asked only to "keep the
 * details", models drew a simpler outfit of the same style; "fitted to the
 * body" also slimmed flowing clothes and cut their trains.
 */
export function outfitLine(n: number, spec: Pick<CharacterSpec, 'framing' | 'turnaround'>): string {
  const whole = spec.turnaround || spec.framing === 'full'
  const face = !spec.turnaround && spec.framing === 'face'
  return [
    `OUTFIT: dress the person in exactly the outfit from image ${n}, the same garments, not a similar outfit of the same style.`,
    face
      ? 'Copy what shows at the neck and shoulders exactly: the neckline and collar, every layer there, its colours, fabric and sheerness, trims, lace, embroidery and any necklace or ornament.'
      : `Copy it layer by layer: every garment and layer, its colours and colour gradients, the fabric and its sheerness, trims, lace and borders, embroidery and printed patterns, ribbons, sashes, ties and bows, brooches and ornaments, the width of the sleeves${whole ? ', the length of the hem and any train' : ''}.`,
    whole
      ? ''
      : 'Only the part of the outfit inside this framing is shown: do not widen the shot to show more of it.',
    'Do not simplify, recolour, shorten or leave out any part.',
    "Wear it as it is designed: loose and flowing pieces stay loose and flowing, wide sleeves stay wide; only fit it to the person's shoulders and height.",
    whole
      ? 'A long skirt or train spreads on the floor as in the photo, and stays inside the picture.'
      : '',
    `Take only the clothes from image ${n}: ignore any mannequin, dress form, hanger, person, background, text, logo or watermark in it.`,
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * The first sentence names the shot in a photographer's words. Said only in
 * a FRAMING section after the long outfit text, close-ups and half-body shots
 * came out stepped back to the waist or the knees to show the clothes.
 */
export function shotLine(
  spec: Pick<CharacterSpec, 'framing' | 'age' | 'gender' | 'cm'>,
  outfit?: number,
): string {
  // The outfit in the same sentence as the person, so it is worn, not shown off.
  const wearing = outfit
    ? `wearing the outfit from image ${outfit}`
    : spec.framing === 'face'
      ? 'wearing a white "QT" T-shirt'
      : 'wearing the white "QT" studio set'
  const who = `${personWords(spec.age, spec.gender)} ${wearing}`
  if (spec.framing === 'face') {
    const { metres } = closeShot(spec, 'face')
    return `A photorealistic close-up headshot of ${who}: a tight head-and-shoulders crop, not a bust shot or a medium close-up. Shot on an 85 mm portrait lens at f/2.8 from about ${metres} m, the lens at eye level, in a grey photo studio.`
  }
  if (spec.framing === 'half') {
    const { metres } = closeShot(spec, 'half')
    return `A photorealistic medium shot of ${who}, cropped at the waist: not a three-quarter, cowboy or full-length shot. Shot on an 85 mm lens from about ${metres} m, the lens at chest height, in a grey photo studio.`
  }
  return `A photorealistic full-length studio photo of ${who}, head to toe.`
}

/** The lens of close-ups and half-body shots, on a full-frame camera. */
const PORTRAIT_MM = 85

/**
 * How tall the frame of a close-up or half-body shot is on the person, and how
 * far an 85 mm lens stands to fill it: a full-frame sensor is 36 mm on its
 * long side, upright here. The lens alone did not set the crop: with only
 * "85 mm", close-ups came out as bust shots and half-body shots stepped back
 * to the thighs. A distance and a frame size in cm pin it down.
 */
export function closeShot(
  spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>,
  framing: 'face' | 'half',
): { frameCm: number; metres: string } {
  const p = proportionsOf(spec)
  // Framed as the guide is: 6% of the height above the head.
  const frameCm = Math.round((p.headCm * landmarkAt(p, CROP_AT[framing])) / 0.94)
  const metres = ((frameCm * PORTRAIT_MM) / 36 / 100).toFixed(1)
  return { frameCm, metres }
}

/** Said again at the end, where the model also looks. */
const framingReminder: Partial<Record<Framing, string>> = {
  face: 'FRAMING, again: a head-and-shoulders headshot, cropped just below the collarbones; nothing below the upper chest is in the picture.',
  half: 'FRAMING, again: a medium shot, waist up, cropped at the waist; no hips, thighs, knees or legs in the picture.',
}

const styleLine = (young: boolean) =>
  `STYLE: photorealistic, sharp focus, natural skin texture, true-to-life colours${young ? '; age-appropriate and modest' : ''}.`

export function buildCharacterPrompt(spec: CharacterSpec, images: PromptImages = {}): string {
  const framing = framings[spec.framing]
  const view = viewOf(spec.angle)
  const young = spec.age < 18
  const outfit = defaultOutfit(spec.age)
  const description = spec.description.trim()
  // A close-up or a half-body shot: no floor, no hanging arms to show.
  const tight = !spec.turnaround && spec.framing !== 'full'
  const pose = tight
    ? spec.framing === 'face'
      ? 'upright and relaxed, the shoulders loose'
      : 'upright and relaxed, the arms loose at the sides, the hands below the bottom edge of the picture'
    : 'standing upright and relaxed, arms hanging naturally at the sides'
  const lines: string[] = []

  lines.push(
    spec.turnaround
      ? `Create a photorealistic character turnaround sheet of ${personWords(spec.age, spec.gender)}.`
      : shotLine(spec, images.outfit),
  )
  if (images.character) lines.push(identityLine(images.character))
  if (description) lines.push(`APPEARANCE: ${description}`)

  // A close-up shows no body to measure, and the whole-body numbers made the
  // model step back to show it.
  lines.push(bodyFor(spec))
  if (images.guide) lines.push(guideLine(images.guide, spec.turnaround ? 'full' : spec.framing))

  lines.push(images.outfit ? outfitLine(images.outfit, spec) : `OUTFIT: ${outfit.prompt}.`)

  if (spec.turnaround)
    lines.push(
      'LAYOUT: the same person three times side by side, evenly spaced, at the same scale, standing on one floor line, all full body: on the left a front view, in the middle a side profile facing right, on the right a back view. Same outfit, same proportions, same lighting in all three.',
    )
  else {
    lines.push(`VIEW: ${view.prompt} The head follows the body, not turned separately.`)
    lines.push(`FRAMING: ${framing.prompt}`)
  }

  lines.push(cameraLine(spec))

  lines.push(`POSE AND EXPRESSION: ${pose}; ${expressions[spec.expression].prompt}.`)
  lines.push(
    `BACKGROUND: a seamless medium-grey studio backdrop, soft even studio lighting${tight ? '' : ', a soft shadow on the floor'}. Nothing else in the picture: no props, no text, no watermark.`,
  )
  lines.push(styleLine(young))
  lines.push(
    spec.framing === 'face' && !spec.turnaround
      ? 'DETAIL: visible skin pores and fine natural skin texture, subtle catchlights in the eyes, a few stray hairs catching the light.'
      : 'DETAIL: detailed fabric texture, the weave, sheen and folds of the cloth.',
  )
  const reminder = spec.turnaround ? undefined : framingReminder[spec.framing]
  if (reminder) lines.push(reminder)
  return lines.join('\n\n')
}

/**
 * A second pass over a result that is nearly right: the picture stays, the
 * anatomy is corrected toward the proportions, and the face is pulled back to
 * the character photo if it drifted.
 */
export function buildRefinePrompt(spec: CharacterSpec, images: PromptImages): string {
  const r = images.result ?? 1
  const lines: string[] = [
    `Refine the person in image ${r}. Keep everything else of that picture exactly: the same person, face, hair, expression, outfit, pose, view, framing, background and light. Change only the anatomy, and only as much as needed, so the body matches the proportions below.`,
  ]
  if (images.character)
    lines.push(
      identityLine(images.character).replace(
        'IDENTITY: the person is the one in image',
        'IDENTITY: if the face or hair drifted, bring them back to the person in image',
      ),
    )
  lines.push(bodyFor(spec))
  if (images.guide)
    lines.push(
      guideLine(images.guide).replace(
        'turn them as the view below says',
        `keep the pose and view of image ${r}`,
      ),
    )
  if (spec.turnaround || spec.framing !== 'face') lines.push(cameraLine(spec))
  lines.push(
    `The result must look like a real ${spec.cm} cm tall ${personWords(spec.age, spec.gender).replace(/^an? /, '')} photographed in a studio, not a mannequin. Same size and composition as image ${r}; no text or lines.`,
  )
  lines.push(styleLine(spec.age < 18))
  return lines.join('\n\n')
}

/**
 * Where the camera stands. A camera close to the face, as in a portrait,
 * enlarges the head and shortens the legs; a long lens from far away, level
 * with the middle of the body, keeps the proportions true, as on a reference
 * sheet. A close-up or a half-body shot names its distance and frame
 * instead: "from far away" made them step back to the knees.
 */
export function cameraLine(
  spec: Pick<CharacterSpec, 'framing' | 'turnaround' | 'cm' | 'age' | 'gender'>,
): string {
  const clean = 'A clean photo: no measuring lines, rulers, numbers or labels.'
  if (spec.turnaround || spec.framing === 'full')
    return `CAMERA: shot from far away with a long telephoto lens (about 135 mm), the camera at waist height, level and square to the person. No perspective distortion: the head is not enlarged, the legs are not shortened, the person is not seen from above or below. ${clean}`
  const face = spec.framing === 'face'
  const { frameCm, metres } = closeShot(spec, face ? 'face' : 'half')
  const span = face
    ? 'from just above the hair to the upper chest'
    : 'from just above the hair to the waist'
  return `CAMERA: an ${PORTRAIT_MM} mm lens on a full-frame camera, about ${metres} m from the person, the lens at ${face ? 'eye' : 'chest'} height, level and square to them. At that distance the frame is only about ${frameCm} cm tall on the person: ${span}. Do not step back to show more of the body or the clothes. No perspective distortion: the head is not enlarged, not seen from above or below. ${clean}`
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

/** A side view, give or take: the person seen more from the side than the front or back. */
export function isSideView(angle: number): boolean {
  const abs = Math.abs(normalizeAngle(angle))
  return abs >= 60 && abs <= 120
}

/**
 * The proportion guide is sent for one person in a body shot; a close-up
 * shows too little of the body, and a turnaround has three people. The
 * mannequin faces the camera, so a side view goes without it: with it the
 * body stayed turned to the front and only the head turned.
 */
export function usesGuide(
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'> & { angle?: number },
): boolean {
  return !spec.turnaround && spec.framing !== 'face' && !isSideView(spec.angle ?? 0)
}

/** The images a plan sends, in order, and their numbers for the prompt. */
export function planImages(plan: {
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'> & { angle?: number }
  result?: unknown
  character?: unknown
  outfit?: unknown
}) {
  const order: ('result' | 'character' | 'outfit' | 'guide')[] = []
  if (plan.result) order.push('result')
  if (plan.character) order.push('character')
  if (plan.outfit) order.push('outfit')
  if (usesGuide(plan.spec)) order.push('guide')
  const numbers: PromptImages = {}
  order.forEach((role, i) => {
    numbers[role] = i + 1
  })
  return { order, numbers }
}
