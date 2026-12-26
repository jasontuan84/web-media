import type { SizePreset } from '../prompt/options'
import {
  ADULT_AGE,
  type BodyGender,
  bodyProportions,
  heightScore,
  MIN_AGE,
  type Proportions,
} from '../remix/body'
import { type Resolution, ratioLabel, remixSize, resolutions } from '../remix/recipe'
import { CROP_AT, landmarkAt } from './figure'
import { OWN_SIDES, type PosePick, type RefPick } from './refs'

/*
 * Character Create: one person on a grey studio backdrop, drawn to the
 * proportions of their height, age and gender, seen from a chosen angle with
 * a chosen expression. A character photo gives the face; an outfit photo
 * gives the clothes; without one, the character wears the QT studio set.
 * A setting photo replaces the studio with that place, and object photos
 * (a car, a motorbike, a guitar) put those things in the picture; the
 * description names them with @tags. A pose or an expression picked from the
 * reference sheets (white mannequins) is copied from its image.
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

/**
 * A full-body shot of a seated or floor pose: as tall as the pose, not as a
 * standing person. Sitting takes about two thirds of the standing height;
 * on the floor, lying or kneeling, the pose is as wide as it is tall.
 */
export const POSED_RATIO: Record<'chair' | 'block' | 'floor', [number, number]> = {
  chair: [4, 5],
  block: [4, 5],
  floor: [1, 1],
}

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
  /** A pose from the reference sheets, copied from its image. Not on a turnaround sheet. */
  pose?: PosePick
  /** A face from the reference sheets: it replaces `expression`. */
  face?: RefPick
  description: string
  /**
   * A shot set outside this tool (Image Workflow's Camera node): its words
   * replace the CAMERA line, and a shot that is not level goes without the
   * straight-on proportion guide, which would pull it back to level.
   */
  camera?: ShotOverride
}

export interface ShotOverride {
  words: string
  level: boolean
  /** Added to the first sentence, where the shot weighs most: "from a low angle, looking up". */
  lead?: string
  /** How the angle changes the body's look, said with its measurements. */
  perspective?: string
}

/**
 * The proportions block under a shot from above or below. Its rules ask for
 * the level view of a reference sheet (no bigger head, no longer legs), and
 * the model kept to them over the camera: here they are the real body, and
 * the angle may change how it looks.
 */
export function withPerspective(body: string, perspective: string): string {
  return [
    body
      .replace(
        ' Do not enlarge the head or face, as images often do: a head drawn too big makes the person look shorter.',
        ' This is the real head, before the camera angle.',
      )
      .replace(' Do not enlarge or shrink the head.', '')
      .replace(' Do not enlarge the head.', '')
      .replace(HEAD_RULE, ' This is the real body, before the camera angle.')
      .replace('elongated limbs, an oversized or undersized head, ', '')
      .replace(
        '- Keep exactly these proportions in every image, view, pose and outfit of this person.',
        '- Keep exactly these real proportions; only the camera angle changes how they look.',
      ),
    `- PERSPECTIVE: these are the body's real measurements, and the camera angle changes how they look in the picture, as in any real photo: ${perspective}. Show this perspective; do not straighten it back to a level, front-on view.`,
  ].join('\n')
}

/**
 * Seen from behind (a back or three-quarter back view, not on a turnaround
 * sheet): the face is not in the picture, so no expression is asked of it.
 */
export function faceHidden(spec: { angle?: number; turnaround?: boolean }): boolean {
  return !spec.turnaround && Math.abs(normalizeAngle(spec.angle ?? 0)) >= 135
}

/** The picked pose, if the picture uses one: a turnaround sheet stands in the default pose. */
export function poseOf(spec: Pick<CharacterSpec, 'pose' | 'turnaround'>): PosePick | undefined {
  return spec.turnaround ? undefined : spec.pose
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

/**
 * How much longer than asked an adult's head comes out in a full-body
 * picture. Measured on 2K results of a 175 cm woman asked at 1:8, standing
 * with the guide and posed without it: below the chin the body matched the
 * guide within 1 to 2% (waist, fingertips, knees), but the head was 246 px
 * where the guide's is 231, and the hair and the shoe soles were fitted
 * inside the guide's bald, barefoot height. Barefoot, skull to sole, the
 * person was 7.4 heads, not 8: she read as about 162 cm.
 */
export const HEAD_OVERSHOOT = 1.07

/**
 * The proportions a full-body picture asks for, in the words and in the
 * guide: the person's own, with an adult's head asked smaller by what the
 * model adds to it. The legs and shoulders stay as they are, as shares of
 * the height. Children keep their own: nothing was measured on them.
 */
export function askedProportions(
  spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>,
): Omit<Proportions, 'landmarks'> {
  const { landmarks: _, ...p } = proportionsOf(spec)
  if (spec.age < ADULT_AGE) return p
  const heads = Math.round(p.heads * HEAD_OVERSHOOT * 4) / 4
  return { ...p, heads, headCm: Math.round((p.cm / heads) * 10) / 10 }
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
      ? '- Body type: tall, slim and long-limbed; an elegant fashion-model physique with slender limbs, not muscular.'
      : '- Body type: tall, lean and long-limbed; a lean, natural male-model physique.'
  if (build === 'petite')
    return female
      ? '- Body type: petite and slim, naturally proportioned for a short adult woman.'
      : '- Body type: compact and naturally proportioned for a short adult man.'
  return female
    ? '- Body type: a slim, natural adult female build for this height, with slender limbs, not muscular.'
    : '- Body type: an average, natural adult male build for this height.'
}

/** An adult woman: her arms and legs are asked slender, as models drew them thick. */
const slimArms = (spec: Pick<CharacterSpec, 'age' | 'gender'>) =>
  spec.age >= 18 && spec.gender === 'female'

/**
 * The head against the shoulders, as a ratio a picture can show. Centimetres
 * alone did not hold it: results kept the head at its size in the frame and
 * drew the shoulders and torso smaller under it.
 */
const HEAD_RULE =
  ' A head drawn bigger than that against the shoulders is the usual mistake: avoid it.'
function headLine(p: { shoulderCm: number; headCm: number }): string {
  const times = Math.round((p.shoulderCm / p.headCm) * 10) / 10
  return `- Head against the shoulders: the shoulders are ${times} times as wide as the head is long (top of the skull to the chin).${HEAD_RULE}`
}

function anatomyLine(spec: Pick<CharacterSpec, 'age' | 'gender'>): string {
  if (spec.age < 18)
    return `- Anatomy: realistic, age-appropriate ${spec.age}-year-old anatomy; natural shoulders, knees at the right height, hands and feet of real size, arms reaching mid-thigh; natural soft-tissue distribution.`
  return spec.gender === 'female'
    ? '- Anatomy: natural collarbones and shoulder structure; a defined but not cinched waist; a realistic female pelvis and hips; knees at the right height; slim, natural ankles; slender arms and slim thighs and calves, soft and toned, not muscular or thick; slim wrists; hands and feet of real size; arms reaching mid-thigh; soft, slim soft-tissue distribution.'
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
    headLine(p),
    '- A real, living person, not a mannequin or a doll.',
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
    headLine(p),
    `- Shoulders about ${p.shoulderCm} cm across; natural collarbones, neck, arms and hands of real size.${slimArms(spec) ? ' The shoulders keep this full width: a slim build means slender arms, not narrow shoulders, a narrow torso or a bigger-looking head.' : ''}`,
    '- A real, living person, not a mannequin or a doll.',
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
  const p = askedProportions(spec)
  return [
    'BODY PROPORTIONS',
    `- ${spec.cm} cm tall, shown only through proportions.`,
    buildLine(spec),
    `- Head-to-body ratio 1:${p.heads}: the whole body is ${p.heads} head lengths tall.`,
    `- Head size: from the top of the skull to the chin the head is ${p.headCm} cm, 1/${p.heads} of the height and no more; hair volume does not count. Do not enlarge the head or face, as images often do: a head drawn too big makes the person look shorter.`,
    `- Legs: floor to crotch ${percent(p.legShare)} of the height (about ${p.legCm} cm).`,
    `- Shoulders about ${p.shoulderCm} cm across (${percent(p.shoulderShare)} of the height).`,
    headLine(p),
    anatomyLine(spec),
    `- Avoid: drawn or illustrated proportions, elongated limbs, an oversized or undersized head, ${slimArms(spec) ? 'thick or muscular arms and legs, ' : ''}a cinched waist, distorted joints.`,
    '- Keep exactly these proportions in every image, view, pose and outfit of this person.',
    '- A real, living person, not a mannequin or a doll.',
  ].join('\n')
}

/** Image numbers as fal receives them, for the images the run sends. */
export interface PromptImages {
  /** A result to refine: the picture the edit starts from. */
  result?: number
  character?: number
  /** The hairstyle to wear, with what is worn in it: it wins over every other image and the words. */
  hair?: number
  outfit?: number
  /** The place the person is put in, instead of the grey studio. */
  setting?: number
  /** Things to put in the picture, each with its tag name. */
  objects?: { name: string; n: number }[]
  /** The mannequin whose pose is copied. */
  pose?: number
  /** The mannequin face whose expression is copied. */
  face?: number
  guide?: number
}

/** Object photos a run takes at most: with the other images, 10 fit Seedream 4.5 too. */
export const MAX_OBJECTS = 6
export const MAX_TAG = 20

/** A tag name typed or taken from a file name: letters, digits, - and _, no spaces. */
export function tagName(text: string): string {
  return text
    .normalize('NFC')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .trim()
    .replace(/[\s.]+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_TAG)
}

/** The name, or the name with 2, 3… when another object has it already (any case). */
export function uniqueTag(name: string, taken: string[]): string {
  const base = tagName(name) || 'object'
  const used = new Set(taken.map((t) => t.toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  for (let i = 2; ; i++) {
    const next = `${base.slice(0, MAX_TAG - String(i).length)}${i}`
    if (!used.has(next.toLowerCase())) return next
  }
}

const TAG = /@([\p{L}\p{N}_-]+)/gu

/** The @tags in a text, as typed. */
export function tagsIn(text: string): string[] {
  return [...text.matchAll(TAG)].map((m) => m[1])
}

/**
 * The description as the model reads it: each @tag of an object becomes
 * "the <name> (image N)", so the words point at the photo. Unknown tags stay.
 */
export function expandTags(text: string, objects: { name: string; n: number }[] = []): string {
  const byName = new Map(objects.map((o) => [o.name.toLowerCase(), o]))
  return text.replace(TAG, (whole, name: string) => {
    const object = byName.get(name.toLowerCase())
    return object ? `the ${object.name.replace(/[-_]+/g, ' ')} (image ${object.n})` : whole
  })
}

const objectWords = (o: { name: string; n: number }) =>
  `image ${o.n} is the ${o.name.replace(/[-_]+/g, ' ')}`

/** The objects to put in the picture, copied from their photos at their real size. */
export function objectsLine(
  objects: { name: string; n: number }[],
  spec: Pick<CharacterSpec, 'cm' | 'framing' | 'turnaround'>,
): string {
  const tight = !spec.turnaround && spec.framing !== 'full'
  return [
    `OBJECTS: put these exact things in the picture: ${objects.map(objectWords).join('; ')}.`,
    'Copy each one as it is in its photo: the same model and design, shape and proportions, colours, materials, markings and details; do not swap it for a similar one.',
    `Real-world scale: each object at its true size next to a ${spec.cm} cm tall person (a car or motorbike at its real size, a cup in the hand at a cup's size).`,
    'Place and use them as the description says; otherwise beside the person, in the frame, in the same light and perspective, with contact shadows.',
    tight
      ? 'The framing stays as asked: show only the part of a large object that fits, do not widen the shot.'
      : '',
    'Take only the object from each photo: not its background, people, text or watermark.',
  ]
    .filter(Boolean)
    .join(' ')
}

/** The place the person is put in, instead of the grey studio. */
export function settingLine(
  n: number,
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'> & { pose?: PosePick },
) {
  const tight = !spec.turnaround && spec.framing !== 'full'
  const ground = poseOf(spec) ? 'on its ground or seat' : 'standing on its ground'
  return [
    `SETTING: the background is the place in image ${n}: keep its location, architecture or landscape, colours, time of day and light.`,
    `Put the person into it naturally, as if photographed there: lit by the same light from the same direction and colour, at the right scale for the camera distance${tight ? ', the background softly out of focus behind them' : `, ${ground} with a matching contact shadow`}; not pasted on like a cut-out.`,
    `Take only the place from image ${n}: leave out any people in it. No text, no watermark.`,
  ].join(' ')
}

/** What the person sits on for a seated pose, in the studio or in a setting. */
function seatWords(seat: PosePick['seat'], n: number, setting: boolean, custom = false): string {
  const who = custom ? `the figure in image ${n}` : 'the mannequin'
  if (seat === 'chair')
    return setting
      ? `They sit on a chair or seat that fits the place, as ${who} sits`
      : custom
        ? 'They sit on a plain chair'
        : `They sit on a plain white wooden chair like the one in image ${n}`
  if (seat === 'block')
    return setting
      ? `They sit on a seat that fits the place (a bench, a low wall, a step), at the height ${who} sits at`
      : custom
        ? 'They sit on a plain low seat'
        : `They sit on a plain white cube seat like the one in image ${n}`
  if (seat === 'floor')
    return setting
      ? `They are on the ground of the place, as ${who} is on the floor`
      : `They are on the studio floor, as ${who} is`
  return ''
}

/** What a pose or face is copied from: a sheet mannequin, or the user's own image. */
const sourceOf = (pick: RefPick, n: number, part: 'body' | 'face') =>
  pick.custom
    ? `the ${part === 'face' ? 'face' : 'person or figure'} in image ${n}`
    : `the white mannequin${part === 'face' ? ' face' : ''} in image ${n}`

/** A cell's words, with whose left and right they mean. */
function poseWords(detail: string, n: number): string {
  const own = detail.startsWith(OWN_SIDES)
  const words = own ? detail.slice(OWN_SIDES.length).trim() : detail
  const sides = own
    ? `left and right are the mannequin's own (facing the camera, its right hand is on the left of image ${n})`
    : `left and right as seen in image ${n}`
  return `The pose in words, ${sides}: ${words} Where these words and image ${n} differ, image ${n} is right.`
}

/**
 * A pose copied from a reference mannequin. The framing decides how much of
 * it shows: all of it in a full-body shot, the arms and hands in a waist-up
 * shot, only the head, shoulders and a hand at the face in a close-up. The
 * view says the turn, so the pose is not stated again here.
 */
export function poseLine(
  n: number,
  pose: PosePick,
  spec: Pick<CharacterSpec, 'framing'> & { age?: number },
  scene: { setting?: boolean; objects?: boolean; description?: boolean } = {},
): string {
  // The sheet mannequins are adults drawn at true proportions: with a pose no
  // proportion guide is sent, so they also show how small the head is.
  const adult = (spec.age ?? ADULT_AGE) >= ADULT_AGE
  const seat = seatWords(pose.seat, n, !!scene.setting, !!pose.custom)
  const parts = [
    `POSE: the person takes exactly the pose of ${sourceOf(pose, n, 'body')}; not mirrored, the same hand and leg doing the same thing.`,
    pose.detail ? poseWords(pose.detail, n) : '',
    POSE_PARTS[spec.framing].replaceAll('{n}', String(n)),
    seat
      ? `${seat}${scene.objects && scene.description ? ', unless the description says they sit on one of the objects' : ''}.`
      : '',
    spec.framing === 'full'
      ? 'The whole posed body is in the picture, nothing cropped. Bent, tucked or kicked legs keep their full length: each thigh and each shin as long as on the standing body in BODY PROPORTIONS, the knees at the same height on the leg; do not shorten the legs to fit the pose or the frame.'
      : spec.framing === 'half'
        ? `Only the upper body is in the picture, waist up: the head, shoulders, arms and hands follow image ${n}; the legs are below the bottom edge${pose.seat === 'none' ? '' : ', but the body sits or kneels as it does there'}. A hand raised by or above the head stays in the frame: leave room above the head for it.`
        : `Only the head and shoulders are in the picture: copy the tilt and turn of the head and shoulders from image ${n}, and any hand at the face or head; the rest of the pose is out of the picture.`,
    `Exactly two arms and two hands: an arm image ${n} hides behind or in front of the body stays hidden there, and a hand seen without its arm belongs to that hidden arm. Never draw an extra arm or hand, and never give one hand two things to do.`,
    scene.objects && scene.description
      ? 'They hold or use the objects as the description says, within this pose.'
      : '',
    pose.custom
      ? `Take only the pose from image ${n}: not that figure's face, identity, hair, body shape, clothes, drawing style, lighting or background. The person keeps their own face, hair, body proportions and outfit.`
      : adult
        ? `Take the pose from image ${n}, and how big its parts are against each other: the mannequin is drawn at true adult proportions. The head is as small against the shoulders and torso as the mannequin's, the neck as long, the arms, hands, legs and feet as slender against the body as there; BODY PROPORTIONS has the person's exact numbers. Do not take the mannequin's white plastic surface, its faceless head, its bare feet, its lighting or its backdrop. The person keeps their own face, hair and outfit.`
        : `Take only the pose from image ${n}: not the mannequin's white plastic body, its faceless head, its bare feet, its lighting or its backdrop. The person keeps their own face, hair, body proportions and outfit.`,
  ]
  return parts.filter(Boolean).join(' ')
}

/**
 * The pose read part by part. Named only by its label ("salute, hand on
 * hip"), the arms were copied and the rest fell back to a straight,
 * symmetrical stance: models follow words more than the picture, so every
 * part the framing shows is named, the hips and legs as much as the arms.
 */
const POSE_PARTS: Record<Framing, string> = {
  full: 'Copy it part by part from image {n}, not only what the label names: (1) the head: its tilt and turn; (2) the shoulders: level or tilted, which one is higher; (3) each arm and hand: where it is, the elbow bent or straight, what the hand does; (4) the torso: upright, leaning or twisted; (5) the hips: level or tilted, which hip is higher and pushed out to the side; (6) the weight: on which leg, or on both; (7) each leg: straight or bent at the knee, crossed or apart, how far apart the feet are; (8) each foot: where it stands and which way the toes point, flat or on tiptoe. Most poses are not symmetrical: keep the tilt of the hips and shoulders and the difference between the two legs. Do not fall back to a neutral, symmetrical stance with the feet together and the legs straight.',
  half: 'Copy each part the picture shows from image {n}: the tilt and turn of the head; the shoulders, level or tilted; each arm and hand, where it is and what it does; the torso, upright, leaning or twisted, and the tilt of the hips at the bottom edge. Keep the pose as asymmetrical as it is there; do not straighten it into a neutral, symmetrical stance.',
  face: 'Copy the tilt and turn of the head and the tilt of the shoulders from image {n}.',
}

/**
 * The view when a pose is copied: the mannequin already faces some way, so
 * the dial turns the person from there, not from the front.
 */
export function posedViewLine(n: number, angle: number): string {
  const a = normalizeAngle(angle)
  const abs = Math.abs(a)
  if (abs === 0)
    return `VIEW: the camera sees the person from the same side and angle as image ${n} sees its figure: the body turned exactly as there.`
  const side = a > 0 ? 'right' : 'left'
  return `VIEW: start from the way the figure in image ${n} faces the camera, then turn the whole posed person ${abs}° so they face more toward the ${side} edge of the picture (the viewer's ${side})${abs === 180 ? ': seen from the opposite side' : ''}. The pose itself stays exactly the same; only the camera angle changes. Do not mirror it.`
}

/**
 * An expression copied from a reference face. The faces are white, bald and
 * glossy, seen from the front: the person keeps their own skin, hair and
 * features, and the expression is shown at the picture's view and size.
 */
export function faceLine(
  n: number,
  face: RefPick,
  spec: Pick<CharacterSpec, 'framing' | 'turnaround' | 'angle'>,
  options: { character?: number; posed?: boolean } = {},
): string {
  const abs = Math.abs(normalizeAngle(spec.angle))
  const size = spec.turnaround
    ? 'The same expression in all three views; the faces are small, keep them sharp so it reads.'
    : spec.framing === 'half'
      ? 'The face is smaller in a waist-up shot: keep it sharp so the expression reads clearly.'
      : spec.framing === 'full'
        ? `The face is small in a full-body shot: keep it sharp so the expression reads${options.posed ? '; the expression does not change the pose' : ', and let the body language fit it'}.`
        : ''
  // The reference is a head filling its picture: it pulled the head bigger.
  const scale =
    !spec.turnaround && spec.framing !== 'face'
      ? `Image ${n} is a close-up of a head; it says nothing about size. The head in the picture stays as small against the body as BODY PROPORTIONS says: do not enlarge it to show the expression.`
      : ''
  const angle =
    spec.turnaround || (abs === 0 && !options.posed)
      ? ''
      : !options.posed && abs >= 135
        ? 'From this view the face hardly shows: keep the expression wherever it is visible.'
        : `Image ${n} is seen from the front: show the same expression as it looks from this view.`
  return [
    `EXPRESSION: copy the facial expression of ${sourceOf(face, n, 'face')} exactly.`,
    face.detail
      ? `In words, left and right as seen in image ${n}: ${face.detail} Where these words and image ${n} differ, image ${n} is right.`
      : '',
    `Copy each part: the eyebrows (raised, lowered, drawn together, one higher), the eyelids (wide, narrowed, half closed, closed, one shut), where the eyes look, the mouth (closed or how far open, its corners up or down, pushed to one side, puckered), whether the teeth or tongue show, the cheeks (raised, puffed) and the creases at the eyes, nose and forehead.`,
    `At the same strength as in image ${n}: do not soften, tone down or prettify it into a pleasant look. An open mouth stays as open, closed or squinting eyes stay so, a frown stays as deep, tears stay.`,
    `Show it on the person's own face${options.character ? ` from image ${options.character}` : ''}, as it looks on a real face; the person stays recognisable.`,
    size,
    scale,
    angle,
    face.custom
      ? `Take only the expression from image ${n}, not the face itself: not its identity, face shape, skin, hair, make-up, drawing style, lighting or background; the person keeps their own hair, skin, eye colour and features.`
      : `Take only the expression from image ${n}: not the mannequin's white glossy skin, bald head, blank eyes, lighting or dark background; the person keeps their own hair, skin, eye colour and features.`,
  ]
    .filter(Boolean)
    .join(' ')
}

/**
 * The description speaks of the skin ("fair skin", "da trắng"): then its words
 * set the skin tone, not the character photo, whose light often warms it.
 */
export function describesSkin(description: string): boolean {
  return /(?<!\p{L})(skin|complexion|skin tone|da|làn da|nước da)(?!\p{L})/iu.test(description)
}

const SKIN_WORD = '(?:skin|complexion|làn da|nước da|da)'
const FAIR_WORD = '(?:trắng|fair|pale|white|porcelain|ivory|sáng)'
const SMOOTH_WORD = '(?:mịn|smooth|flawless|láng|căng)'
/** The skin word and the other word in one clause, in either order. */
const near = (word: string) =>
  new RegExp(
    `(?<!\\p{L})${SKIN_WORD}(?!\\p{L})[^,.;\\n]{0,24}(?<!\\p{L})${word}|(?<!\\p{L})${word}[^,.;\\n]{0,24}(?<!\\p{L})${SKIN_WORD}(?!\\p{L})`,
    'iu',
  )

/**
 * The skin the description asks for, in English words models follow: a
 * description in Vietnamese ("da trắng mịn") alone moved the skin little.
 */
export function skinWords(description: string): string | undefined {
  const parts = [
    near(FAIR_WORD).test(description)
      ? 'very fair, porcelain-white skin with a cool, pinkish undertone, not tanned, olive or yellowish'
      : '',
    near(SMOOTH_WORD).test(description) ? 'a smooth, even, flawless complexion' : '',
  ].filter(Boolean)
  return parts.length
    ? `SKIN: ${parts.join('; ')}; the same tone on the face, neck, shoulders, arms and body.`
    : undefined
}

/** Where the skin is said: the SKIN line when the words were understood. */
const skinSource = (description: string) => (skinWords(description) ? 'SKIN line' : 'APPEARANCE')

const identityLine = (
  n: number,
  skinFromWords = false,
  source = 'APPEARANCE',
  outfit?: number,
  hair?: number,
) =>
  `IDENTITY: the person is the one in image ${n}, recognisable at a glance as the same person. Copy exactly: the face shape and jawline, the chin, the eyes (size, shape, eyelids, colour), the eyebrows (shape and thickness), the nose, the lips, ${skinFromWords ? 'the skin texture' : 'the skin tone and texture'}, and every mole, freckle or mark in the same place.${skinFromWords ? ` The skin tone and finish are not taken from that photo or its light: they are as the ${source} says, on the face and the whole body.` : ''} ${hair ? `The hair is not taken from image ${n}: the person wears the hairstyle of image ${hair}, as the HAIR section says; only the hairline and the eyebrows' colour stay their own.` : `Copy the hair exactly: length, colour, texture and waves or curls, the parting and its side, the volume at the crown, the fringe, and how it falls over the shoulders.${outfit ? ` This is the hair unless the head in image ${outfit} has hair of its own: then the HAIR part of OUTFIT replaces it, colour, length, style and ornaments.` : ''}`} Do not beautify, slim or restyle the face${hair ? '' : ' or hair'}. The face is small in a body shot: keep it sharp and detailed at that size so the likeness holds, and do not draw the head bigger to show it. Take nothing else from that photo (not its clothes, pose, light or background).`

const guideLine = (n: number, framing: Framing = 'full') =>
  framing === 'half'
    ? `PROPORTION AND FRAMING GUIDE: image ${n} is a grey mannequin drawn at exactly these proportions and framed exactly like the picture to make, cut off at the waist. Match its head size (not smaller, not bigger), its shoulder width and its framing: the head as big in the frame and the bottom edge at the same place on the body. It is only a guide: show a real person, not a mannequin, and turn them as the view below says.`
    : `PROPORTION GUIDE: image ${n} is a grey mannequin drawn at exactly these proportions. Match its head size (not bigger), leg length, shoulder width and overall build. The mannequin is bald and barefoot: the top of its head is the top of the person's skull, and the hair rises above that line; its soles are the person's bare soles, and the soles of the shoes come below them. It is only a guide: show a real person, not a mannequin, and turn them as the view below says.`

/**
 * The outfit photo, copied garment by garment. Asked only to "keep the
 * details", models drew a simpler outfit of the same style; "fitted to the
 * body" also slimmed flowing clothes and cut their trains. Shoes, bags and
 * jewellery are named: left to "the clothes", they were swapped for others.
 * Logos and prints on the garments stay; only what was added over the photo
 * goes. An outfit shown with hair (a wig on its mannequin) brings that hair,
 * colour and ornaments too; a bald or headless one leaves the person's own.
 */
export function outfitLine(
  n: number,
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'>,
  character?: number,
  hair?: number,
): string {
  const whole = spec.turnaround || spec.framing === 'full'
  const face = !spec.turnaround && spec.framing === 'face'
  return [
    `OUTFIT: dress the person in exactly the outfit from image ${n}, the same garments, ${face ? '' : whole ? 'shoes and ' : ''}accessories, not a similar outfit of the same style.`,
    face
      ? 'Copy what shows at the neck, shoulders and head exactly: the neckline and collar, every layer there, its colours, fabric and sheerness, trims, lace, embroidery, and any necklace, earrings, glasses, hat or ornament.'
      : `Copy it layer by layer: every garment and layer, its cut, its colours and colour gradients, the fabric and its sheerness, trims, lace and borders, embroidery and printed patterns, buttons, zips and pockets, ribbons, sashes, ties and bows, brooches and ornaments, the width of the sleeves${whole ? ', the length of the hem and any train' : ''}.`,
    whole
      ? 'The shoes are part of the outfit: copy them exactly, the same model and not a similar pair: the shape of the toe, the height and shape of the heel and sole, the colour, the material, the laces, straps and buckles; and the socks, stockings or bare legs as shown. An outfit shown barefoot or with only foot jewellery is worn that way: no shoes are added.'
      : '',
    face
      ? ''
      : `So is everything else worn or carried: the belt, bag, gloves, scarf, hat, glasses, watch and jewellery, each in the same place.`,
    'A logo, lettering or print that is on a garment, shoe or bag belongs to it: keep it in the same place, size and colour.',
    hair
      ? `HAIR: the outfit brings no hair. Whatever hair, wig or hair ornament the head in image ${n} has is left out: the hair and everything worn in it come from image ${hair} alone, as the HAIR section says.`
      : `HAIR: look at the head in image ${n}. If it has hair (a wig on the mannequin, or the hair of a person wearing the outfit), that hair is part of the outfit and replaces the person's own: copy it exactly, its colour, its length, how it is put up, tied, braided or left down, the buns, loops and tails, the parting, the fringe and the loose strands; and everything worn in it or on the head (hairpins, combs, clips, ribbons, flowers, beads and chains, a headband, crown, tiara, veil or hat), each piece in the same place, size, colour and number.${character ? ` Only the face stays that of the person in image ${character}.` : ''} If the head in image ${n} is bald, or the image shows no head (a bald or headless mannequin, a flat lay, a hanger), the outfit has no hair: the person keeps their own hair${character ? `, exactly as in image ${character}` : ''}, and no hairstyle or hair ornament is invented.`,
    whole
      ? ''
      : 'Only the part of the outfit inside this framing is shown: do not widen the shot to show more of it.',
    'Do not simplify, recolour, restyle, swap, shorten, add to or leave out any part.',
    `A part this picture needs that image ${n} does not show (${spec.turnaround ? 'the back and the sides' : whole ? 'the back, the lower half, the shoes' : 'the back, a side'}) continues the same outfit in the plainest way: the same fabric and colours, with no new garment, pattern, logo or ornament invented${whole ? "; shoes it does not show are plain ones in the outfit's own style and colours" : ''}.`,
    "Wear it as it is designed: loose and flowing pieces stay loose and flowing, wide sleeves stay wide; only fit it to the person's shoulders and height.",
    whole
      ? 'A long skirt or train spreads on the floor as in the photo, and stays inside the picture.'
      : '',
    `The outfit comes from image ${n} alone: the description, the place, the pose and the other images do not replace or restyle a garment${whole ? ', the shoes' : ''} or its colours.`,
    `Take only the outfit from image ${n}: leave out any mannequin, dress form or hanger, the face and body of a person wearing it, the background, and any watermark, caption or text laid over the photo.`,
  ]
    .filter(Boolean)
    .join(' ')
}

/** Said again at the end, as the framing is: in the middle of the prompt it weighed less. */
export function outfitReminder(
  n: number,
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'>,
  hair?: number,
): string {
  const whole = spec.turnaround || spec.framing === 'full'
  const face = !spec.turnaround && spec.framing === 'face'
  return `OUTFIT, again: exactly the ${face ? 'neckline, layers and accessories' : whole ? 'garments, shoes and accessories' : 'garments and accessories'} of image ${n}${hair ? '' : ', and its hair and hair ornaments if its head has hair'}; nothing swapped, simplified, recoloured or added.`
}

/**
 * The hair photo: the hairstyle and what is worn in it, copied onto the
 * person. It comes before the description, the character photo's own hair
 * and an outfit's wig, and says so: the user picked it to win. A Clone Hair
 * sheet shows one head three times on a white mannequin, so the prompt says
 * they are views of one hairstyle and that the mannequin is not the person.
 */
export function hairLine(
  n: number,
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'>,
  others: { character?: number; outfit?: number; description?: boolean } = {},
): string {
  const { character, outfit, description } = others
  const over = [
    character ? `the hair of the person in image ${character}` : '',
    outfit ? `any hair or wig in image ${outfit}` : '',
    description ? 'anything the description says about the hair' : '',
  ].filter(Boolean)
  return [
    `HAIR (highest priority): the person wears exactly the hairstyle of image ${n}, and every accessory worn in that hair.`,
    over.length
      ? `It replaces ${over.join(', ')}: where they differ, image ${n} wins.`
      : 'Nothing else in this prompt changes it.',
    'Copy the hair exactly: its length, measured against the face, the shoulders and the body, the cut and its outline at the ends, the colour with its highlights, roots and gradients, the texture (straight, wavy, curly, coily) and thickness, the volume and where it sits, the parting and its side, the fringe and the strands framing the face, and how it is tied, braided, twisted, pinned or left down, with every bun, tail, braid and loose strand where it is.',
    `Copy what is worn in the hair as exactly: every clip, pin, comb, ribbon, bow, band, headband, scrunchie, flower, bead, chain and other hair ornament, each in the same place, size, shape, colour and number. If image ${n} shows none, the hair has none: no hair accessory is invented.`,
    `Image ${n} may show the same head several times (from the front, the side and the back): these are views of one hairstyle, not several people. Use them to draw the hair correctly from this picture's own angle${spec.turnaround ? ', each view of the sheet from the matching one' : ''}; the picture shows one person, not a row of heads.`,
    `The head in image ${n} may be a faceless white mannequin: take only the hair and the hair accessories from it, never its white material, its blank face, its neck, shoulders or body, its grey backdrop or its framing.`,
    `Fit the hair to the person's own head and hairline${character ? `; the face stays that of image ${character}` : ''}. It falls naturally with the pose and gravity, over the shoulders and the clothes, at the length it has in image ${n}.`,
    'Do not shorten, lengthen, recolour, restyle, thin, tidy or simplify it, and do not move or drop an accessory.',
  ].join(' ')
}

/** Said again near the end, as the outfit is. */
export function hairReminder(n: number): string {
  return `HAIR, again: exactly the hairstyle and hair accessories of image ${n}, the same length, colour, cut, parting and ornaments, on one head; not the hair of any other image, and nothing of the mannequin.`
}

/**
 * The first sentence names the shot in a photographer's words. Said only in
 * a FRAMING section after the long outfit text, close-ups and half-body shots
 * came out stepped back to the waist or the knees to show the clothes.
 */
export function shotLine(
  spec: Pick<CharacterSpec, 'framing' | 'age' | 'gender' | 'cm'> & { camera?: ShotOverride },
  outfit?: number,
  setting?: number,
  pose?: number,
): string {
  // Named in the first sentence: a "full-length studio photo" alone reads as
  // a catalogue shot, standing straight.
  const posed = pose ? `, in the exact pose of the figure in image ${pose}` : ''
  const where = setting ? `in the place shown in image ${setting}` : 'in a grey photo studio'
  // The outfit in the same sentence as the person, so it is worn, not shown off.
  const wearing = outfit
    ? `wearing the outfit from image ${outfit}`
    : spec.framing === 'face'
      ? 'wearing a white "QT" T-shirt'
      : 'wearing the white "QT" studio set'
  const who = `${personWords(spec.age, spec.gender)} ${wearing}`
  // A shot set outside: its lens and height are in the CAMERA line, its angle said here.
  const angle = spec.camera?.lead ? `, photographed ${spec.camera.lead}` : ''
  if (spec.camera) {
    if (spec.framing === 'face')
      return `A photorealistic close-up headshot of ${who}${angle}: a tight head-and-shoulders crop, not a bust shot or a medium close-up, ${where}.`
    if (spec.framing === 'half')
      return `A photorealistic medium shot of ${who}${posed}${angle}, cropped at the waist: not a three-quarter, cowboy or full-length shot, ${where}.`
    return `A photorealistic full-length photo of ${who}${posed}, head to toe${angle}, ${where}.`
  }
  if (spec.framing === 'face') {
    const { metres } = closeShot(spec, 'face')
    return `A photorealistic close-up headshot of ${who}: a tight head-and-shoulders crop, not a bust shot or a medium close-up. Shot on an 85 mm portrait lens at f/2.8 from about ${metres} m, the lens at eye level, ${where}.`
  }
  if (spec.framing === 'half') {
    const { metres } = closeShot(spec, 'half')
    if (pose)
      return `A photorealistic medium shot of ${who}${posed}, from the waist up, at natural proportions: not a full-length shot. Shot on an 85 mm lens, the lens at chest height, ${where}.`
    return `A photorealistic medium shot of ${who}${posed}, cropped at the waist: not a three-quarter, cowboy or full-length shot. Shot on an 85 mm lens from about ${metres} m, the lens at chest height, ${where}.`
  }
  return setting
    ? `A photorealistic full-length photo of ${who}${posed}, head to toe, ${where}.`
    : pose
      ? `A photorealistic full-length photo of ${who}${posed}, head to toe, in a grey photo studio.`
      : `A photorealistic full-length studio photo of ${who}, head to toe.`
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

/**
 * A full-body shot of a pose: not always standing, so no "both feet on the
 * floor". No proportion guide is sent with a pose, and a pose that reaches
 * out, crouches or sits leaves the frame half empty: the head grew to fill
 * it, or the limbs shrank to fit. The camera steps back and the person keeps
 * one scale.
 */
const POSED_FULL =
  'Full-body shot: the whole person in the pose from the top of the head to the feet, nothing cropped, some space all around. The camera stands as far back as the pose needs: when the arms or legs reach out or up, the whole person is smaller in the frame, and empty backdrop around a crouched, seated or low pose is right. The head, torso, arms, hands, legs and feet all stay at one scale: never draw the head bigger to fill the frame, and never shrink or shorten the torso, arms or legs to fit them in.'

/** The proportions block of a posed full-body shot: its numbers are those of the person standing straight. */
const posedBody = (body: string) =>
  body
    .replace('arms reaching mid-thigh', 'arms long enough to reach mid-thigh')
    .replace(
      /: the whole body is ([\d.]+) head lengths tall\./,
      ': standing straight, the whole body is $1 head lengths tall; in the pose the head keeps that size against the torso, arms and legs.',
    )
    .replace('- Legs: floor to crotch', '- Legs, standing straight: floor to crotch')

const POSED_REMINDER: Partial<Record<Framing, string>> = {
  full: 'PROPORTIONS, again: one scale for the whole person. The head is as small against the shoulders, torso and legs as BODY PROPORTIONS says, and the legs keep their full length in the pose; step back to fit the pose, never enlarge the head or shrink the body to fill the frame.',
  half: 'PROPORTIONS, again: one scale for the whole person. The head is as small against the shoulders and torso as BODY PROPORTIONS says; step back to fit the pose, never shrink the body under the head.',
}

/**
 * A waist-up shot of a pose. The plain waist-up framing pins the head at a
 * quarter of the picture and the frame at 75 cm: a pose with the arms out or
 * up does not fit that, and results kept the head as big and drew the torso
 * and arms smaller under it. The camera steps back instead, and the whole
 * person gets smaller together.
 */
const POSED_HALF =
  'Medium shot of the pose, from the head to about the waist: the head near the top with a little space above the hair. The camera stands as far back as the pose needs: when the arms reach out to the sides or up, the frame is wider, the whole person is smaller in it and the bottom edge falls lower on the body, at the hips; that is right. The head, shoulders, torso, arms and hands all stay at one scale: never keep the head big and draw the torso, shoulders or arms smaller to fit them in. The knees and lower legs are not in the picture. Not a full-length shot, however long the clothes are.'

/** The seat a pose keeps in the studio, named in the background line. */
const SEAT_PROP: Partial<Record<PosePick['seat'], string>> = {
  chair: 'the white chair',
  block: 'the white cube seat',
}

const CUSTOM_SEAT_PROP: Partial<Record<PosePick['seat'], string>> = {
  chair: 'the chair',
  block: 'the seat',
}

/** Said again at the end, where the model also looks. */
const framingReminder: Partial<Record<Framing, string>> = {
  face: 'FRAMING, again: a head-and-shoulders headshot, cropped just below the collarbones; nothing below the upper chest is in the picture.',
  half: 'FRAMING, again: a medium shot, waist up, cropped at the waist; no hips, thighs, knees or legs in the picture.',
}

const styleLine = (young: boolean, skinFrom?: string) =>
  `STYLE: photorealistic, sharp focus, ${skinFrom ? `the skin tone and finish exactly as the ${skinFrom} says, not warmer, darker or more yellow, the same on the face, arms and legs; neutral white balance` : 'natural skin texture'}, true-to-life colours${young ? '; age-appropriate and modest' : ''}.`

export function buildCharacterPrompt(spec: CharacterSpec, images: PromptImages = {}): string {
  const framing = framings[spec.framing]
  const view = viewOf(spec.angle)
  const young = spec.age < 18
  const outfit = defaultOutfit(spec.age)
  const description = spec.description.trim()
  const skinFromWords = describesSkin(description)
  const skinFrom = skinFromWords ? skinSource(description) : undefined
  const skin = skinWords(description)
  // A close-up or a half-body shot: no floor, no hanging arms to show.
  const tight = !spec.turnaround && spec.framing !== 'full'
  const pose = tight
    ? spec.framing === 'face'
      ? 'upright and relaxed, the shoulders loose'
      : 'upright and relaxed, the arms loose at the sides, the hands below the bottom edge of the picture'
    : 'standing upright and relaxed, arms hanging naturally at the sides'
  const lines: string[] = []

  const objects = images.objects ?? []
  const scene = objects.length > 0 || !!images.setting
  const picked = poseOf(spec)
  const face = spec.face

  lines.push(
    spec.turnaround
      ? `Create a photorealistic character turnaround sheet of ${personWords(spec.age, spec.gender)}${images.setting ? `, in the place shown in image ${images.setting}` : ''}.`
      : shotLine(
          spec,
          images.outfit,
          images.setting,
          picked && images.pose && spec.framing !== 'face' ? images.pose : undefined,
        ),
  )
  // Right after the first sentence: said after the face, body and outfit, it
  // weighed less than they did.
  const poseText =
    picked && images.pose
      ? poseLine(images.pose, picked, spec, {
          setting: !!images.setting,
          objects: objects.length > 0,
          description: !!description,
        })
      : undefined
  if (poseText) lines.push(poseText)
  if (images.character)
    lines.push(identityLine(images.character, skinFromWords, skinFrom, images.outfit, images.hair))
  // Before the description: said after it, the words about the hair won.
  if (images.hair)
    lines.push(
      hairLine(images.hair, spec, {
        character: images.character,
        outfit: images.outfit,
        description: !!description,
      }),
    )
  // Right after the face it goes on: said near the end, it was softened.
  const faceText =
    face && images.face
      ? faceLine(images.face, face, spec, {
          character: images.character,
          posed: !!(picked && images.pose),
        })
      : undefined
  if (faceText) lines.push(faceText)
  if (description)
    lines.push(
      `${scene ? 'SCENE AND APPEARANCE' : 'APPEARANCE'}: ${expandTags(description, objects)}`,
    )
  if (skin) lines.push(skin)

  // A close-up shows no body to measure, and the whole-body numbers made the
  // model step back to show it.
  const body = picked && images.pose ? posedBody(bodyFor(spec)) : bodyFor(spec)
  lines.push(spec.camera?.perspective ? withPerspective(body, spec.camera.perspective) : body)
  if (images.guide) {
    const guide = guideLine(images.guide, spec.turnaround ? 'full' : spec.framing)
    // The mannequin stands on grey: with a setting, its backdrop must not win.
    lines.push(
      images.setting ? `${guide} Take nothing else from it, not its grey background.` : guide,
    )
  }

  const outfitText = images.outfit
    ? outfitLine(images.outfit, spec, images.character, images.hair)
    : `OUTFIT: ${outfit.prompt}.`
  // A narrow skirt drew the legs together: the clothes give way, not the pose.
  lines.push(
    picked && images.pose
      ? `${outfitText} The clothes follow the pose of image ${images.pose}: a narrow skirt or tight trousers stretch, ride up or wrinkle with it; they never change the stance or bring the legs together. The skirt or shorts keep the length they have in the outfit, measured on the thigh: the hem does not drop toward the knee in a jump, a kick or a seated pose. The person wears the outfit's shoes in every pose, also in the air, sitting or lying (bare feet only if the outfit itself is barefoot): the mannequin is barefoot only because it is a mannequin. A bag, clutch or other thing held in the outfit photo goes in a hand this pose leaves free, or is left out: it never takes a hand the pose uses, and no hand or arm is added to hold it.`
      : outfitText,
  )
  if (objects.length) lines.push(objectsLine(objects, spec))

  if (spec.turnaround)
    lines.push(
      'LAYOUT: the same person three times side by side, evenly spaced, at the same scale, standing on one floor line, all full body: on the left a front view, in the middle a side profile facing right, on the right a back view. Same outfit, same proportions, same lighting in all three.',
    )
  else {
    lines.push(
      picked && images.pose
        ? posedViewLine(images.pose, spec.angle)
        : `VIEW: ${view.prompt} The head follows the body, not turned separately.`,
    )
    lines.push(
      `FRAMING: ${
        picked && images.pose && spec.framing === 'full'
          ? POSED_FULL
          : picked && images.pose && spec.framing === 'half'
            ? POSED_HALF
            : framing.prompt
      }`,
    )
  }

  lines.push(cameraLine(spec))

  // Sitting on a motorbike or leaning on a car is a pose the description asks for.
  const posed =
    objects.length && description
      ? `${pose}, unless the description asks for another pose with the objects (sitting on, leaning on, holding); the body proportions stay the same`
      : pose
  // From behind the face does not show: an expression for it only fought the view.
  const expression = faceHidden(spec)
    ? 'the face is turned away from the camera and not visible'
    : expressions[spec.expression].prompt
  if (!(picked && images.pose) && !(face && images.face))
    lines.push(`POSE AND EXPRESSION: ${posed}; ${expression}.`)
  else {
    if (!poseText) lines.push(`POSE: ${posed}.`)
    if (!faceText) lines.push(`EXPRESSION: ${expression}.`)
  }
  // A seated pose in the studio keeps its chair or cube.
  const seat =
    picked && images.pose && !images.setting
      ? (picked.custom ? CUSTOM_SEAT_PROP : SEAT_PROP)[picked.seat]
      : undefined
  const besides = [objects.length ? 'the objects above' : '', seat ?? ''].filter(Boolean)
  lines.push(
    images.setting
      ? settingLine(images.setting, spec)
      : `BACKGROUND: a seamless medium-grey studio backdrop, soft even studio lighting, neutral white and daylight balanced with no warm or yellow cast${tight ? '' : ', a soft shadow on the floor'}. ${besides.length ? `Nothing else in the picture besides ${besides.join(' and ')}: no other props, no text, no watermark.` : 'Nothing else in the picture: no props, no text, no watermark.'}`,
  )
  lines.push(styleLine(young, skinFrom))
  lines.push(
    spec.framing === 'face' && !spec.turnaround
      ? `DETAIL: ${skinFrom ? `fine skin texture, as smooth as the ${skinFrom} says` : 'visible skin pores and fine natural skin texture'}, subtle catchlights in the eyes, a few stray hairs catching the light.`
      : 'DETAIL: detailed fabric texture, the weave, sheen and folds of the cloth.',
  )
  const reminder = spec.turnaround
    ? undefined
    : picked && images.pose && POSED_REMINDER[spec.framing]
      ? POSED_REMINDER[spec.framing]
      : framingReminder[spec.framing]
  if (images.outfit) lines.push(outfitReminder(images.outfit, spec, images.hair))
  if (images.hair) lines.push(hairReminder(images.hair))
  // The framing last: it is what slips most.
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
      identityLine(images.character, false, 'APPEARANCE', images.outfit, images.hair).replace(
        'IDENTITY: the person is the one in image',
        images.hair
          ? 'IDENTITY: if the face drifted, bring it back to the person in image'
          : 'IDENTITY: if the face or hair drifted, bring them back to the person in image',
      ),
    )
  if (images.hair)
    lines.push(
      `HAIR: image ${images.hair} is the hairstyle the person wears in image ${r}, with the accessories in it. It stays exactly that while the body is corrected: the same length, cut, colour, parting, fringe, ties and ornaments. Where the hair of image ${r} drifted from image ${images.hair}, bring it back; take only the hair and the hair accessories from image ${images.hair}, nothing of a mannequin or its backdrop, and keep one head in the picture.`,
    )
  if (images.outfit)
    lines.push(
      `OUTFIT: image ${images.outfit} is the outfit the person wears in image ${r}${spec.turnaround || spec.framing !== 'face' ? '' : ', as far as the picture shows it'}. It stays exactly that outfit while the body is corrected: the same garments, shoes and accessories, their cut, colours, fabric, patterns, logos and ornaments${images.hair ? '' : ', and its hair and hair ornaments if its head has hair'}. Where the clothes of image ${r} drifted from image ${images.outfit}, bring them back; do not simplify, recolour, swap or add anything. Take only the outfit from image ${images.outfit}.`,
    )
  if (images.setting)
    lines.push(
      `PLACE: image ${images.setting} is the place of image ${r}. The background of image ${r} stays as it is; take nothing else from image ${images.setting}.`,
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
    `The result must look like a real ${spec.cm} cm tall ${personWords(spec.age, spec.gender).replace(/^an? /, '')} photographed where image ${r} was, not a mannequin. Same size and composition as image ${r}; no text or lines.`,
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
  spec: Pick<CharacterSpec, 'framing' | 'turnaround' | 'cm' | 'age' | 'gender' | 'pose'> & {
    camera?: ShotOverride
  },
): string {
  if (spec.camera) return spec.camera.words
  const clean = 'A clean photo: no measuring lines, rulers, numbers or labels.'
  const pose = poseOf(spec)
  if (spec.turnaround || spec.framing === 'full')
    return `CAMERA: shot from far away with a long telephoto lens (about 135 mm), the camera ${!pose || pose.seat === 'none' ? 'at waist height' : pose.seat === 'floor' ? 'low, level with the middle of the person on the floor' : 'level with the middle of the seated person'}, level and square to the person. No perspective distortion: the head is not enlarged, the legs are not shortened, ${pose ? 'a hand or foot held toward the camera is not enlarged, ' : ''}the person is not seen from above or below. ${clean}`
  const face = spec.framing === 'face'
  const { frameCm, metres } = closeShot(spec, face ? 'face' : 'half')
  // A posed waist-up shot: the distance follows the pose, see POSED_HALF.
  if (pose && !face)
    return `CAMERA: an ${PORTRAIT_MM} mm lens on a full-frame camera, ${metres} m or more from the person, as far as the pose needs, the lens at chest height, level and square to them. No perspective distortion: the head is not enlarged, and a hand held toward the camera is not enlarged either; not seen from above or below. ${clean}`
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
    ...(poseOf(spec) ? [poseOf(spec)?.label as string] : []),
    spec.face ? spec.face.label : expressions[spec.expression].label,
  ].join(' · ')
}

/** The picture's size: the framing's shape at the resolution's longest side. */
export function characterSize(
  framing: Framing,
  turnaround: boolean,
  resolution: Resolution,
  seat: PosePick['seat'] = 'none',
): SizePreset {
  const [w, h] = turnaround
    ? TURNAROUND_RATIO
    : framing === 'full' && seat !== 'none'
      ? POSED_RATIO[seat]
      : framings[framing].ratio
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
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'> & {
    angle?: number
    pose?: PosePick
    camera?: ShotOverride
  },
): boolean {
  // The mannequin stands straight: it would undo a picked pose.
  if (poseOf(spec)) return false
  // And it is drawn level: it would undo a shot from above or below.
  if (spec.camera && !spec.camera.level) return false
  return !spec.turnaround && spec.framing !== 'face' && !isSideView(spec.angle ?? 0)
}

/** The images a plan sends, in order, and their numbers for the prompt. */
export type PlanImage =
  | { role: 'result' | 'character' | 'hair' | 'outfit' | 'setting' | 'pose' | 'face' | 'guide' }
  | { role: 'object'; index: number }

export function planImages(plan: {
  spec: Pick<CharacterSpec, 'framing' | 'turnaround'> & {
    camera?: ShotOverride
    angle?: number
    pose?: PosePick
    face?: RefPick
  }
  result?: unknown
  character?: unknown
  hair?: unknown
  outfit?: unknown
  setting?: unknown
  objects?: { name: string }[]
}) {
  const order: PlanImage[] = []
  if (plan.result) order.push({ role: 'result' })
  if (plan.character) order.push({ role: 'character' })
  if (plan.hair) order.push({ role: 'hair' })
  if (plan.outfit) order.push({ role: 'outfit' })
  if (plan.setting) order.push({ role: 'setting' })
  // A refine keeps the picture: its objects and setting are in it already.
  if (!plan.result) plan.objects?.forEach((_, index) => order.push({ role: 'object', index }))
  // So are its pose and expression.
  if (!plan.result && poseOf(plan.spec)) order.push({ role: 'pose' })
  // A face to copy is not sent for a picture that shows the back of the head.
  if (!plan.result && plan.spec.face && !faceHidden(plan.spec)) order.push({ role: 'face' })
  if (usesGuide(plan.spec)) order.push({ role: 'guide' })
  const numbers: PromptImages = {}
  order.forEach((image, i) => {
    if (image.role === 'object') {
      numbers.objects ??= []
      numbers.objects.push({ name: plan.objects?.[image.index]?.name ?? 'object', n: i + 1 })
    } else numbers[image.role] = i + 1
  })
  return { order, numbers }
}
