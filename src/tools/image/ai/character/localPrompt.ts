import { OWN_SIDES, type PosePick } from './refs'
import {
  askedProportions,
  buildOf,
  type CharacterSpec,
  defaultOutfit,
  describesSkin,
  expandTags,
  expressions,
  faceHidden,
  normalizeAngle,
  type PromptImages,
  personWords,
  poseOf,
  proportionsOf,
  skinWords,
} from './spec'

/*
 * Character Create on the local service. The model there (FLUX.2 Klein) reads
 * the first 512 tokens of a prompt and drops the rest, so the long prompt the
 * cloud models get would lose its second half unseen: the view, the framing,
 * the background. This is the same request said once and briefly, the parts
 * in the order they matter, and trimmed to fit when a long description would
 * push it over.
 *
 * Only a run on the local service uses it. The cloud services keep the prompt
 * of spec.ts unchanged.
 */

/** What the model reads of a prompt. */
export const LOCAL_TOKENS = 512
/** Kept free for the chat template around the prompt, and for the estimate being off. */
const HEADROOM = 62
export const LOCAL_BUDGET = LOCAL_TOKENS - HEADROOM

/**
 * About how many tokens the model's tokenizer (Qwen) makes of a text. Plain
 * English is near four letters a token; digits, punctuation and accented
 * letters (a description in Vietnamese) cost more. Errs on the high side.
 */
export function estimateTokens(text: string): number {
  let tokens = 0
  for (const word of text.match(/[\p{L}\p{M}]+|\d|[^\s\p{L}\p{M}\d]/gu) ?? []) {
    if (!/[\p{L}\p{M}]/u.test(word)) tokens += 1
    else if (/^[a-z]+$/i.test(word)) tokens += word.length <= 7 ? 1 : Math.ceil(word.length / 5)
    // Accented words break into pieces of a letter or two.
    else tokens += Math.ceil(word.length / 1.5)
  }
  return tokens
}

/** A part of the prompt. `drop` orders what goes first when it does not fit; 0 always stays. */
interface Part {
  text: string
  drop: number
  /** The user's own words: shortened last, after everything that can go has gone. */
  own?: boolean
}

/** Joins the parts, leaving out the least needed until the budget holds. */
function fitted(parts: (Part | undefined | false)[], budget: number): string {
  let kept = parts.filter((part): part is Part => !!part && part.text.length > 0)
  const text = () => kept.map((part) => part.text).join(' ')
  while (estimateTokens(text()) > budget) {
    const worst = Math.max(...kept.map((part) => part.drop))
    if (worst === 0) break
    const index = kept.findLastIndex((part) => part.drop === worst)
    kept = kept.filter((_, i) => i !== index)
  }
  // Still too long: the description itself is longer than the room there is.
  const own = kept.find((part) => part.own)
  while (own && estimateTokens(text()) > budget) {
    const cut = own.text.slice(0, Math.floor(own.text.length * 0.9)).replace(/\s+\S*$/, '')
    if (cut.length < 40 || cut === own.text) break
    own.text = `${cut.replace(/…$/, '')}…`
  }
  return text()
}

function buildWords(spec: Pick<CharacterSpec, 'cm' | 'age' | 'gender'>): string {
  if (spec.age < 18) return `a natural ${Math.round(spec.age)}-year-old build, not a small adult`
  const build = buildOf(spec.cm, spec.age, spec.gender)
  const female = spec.gender === 'female'
  if (build === 'tall') return female ? 'tall, slim and long-limbed' : 'tall, lean and long-limbed'
  if (build === 'petite') return female ? 'petite and slim' : 'compact'
  return female ? 'slim, with slender limbs' : 'an average, natural build'
}

/** The body, as much of it as the framing shows. */
function bodyWords(spec: CharacterSpec): string {
  const whole = spec.turnaround || spec.framing === 'full'
  const p = whole ? askedProportions(spec) : proportionsOf(spec)
  // A closer shot shows no limbs: "long-limbed" asked for a shot that does.
  const build = whole ? buildWords(spec) : buildWords(spec).replace(/,? and long-limbed/, '')
  if (whole)
    return `Body: ${build}; ${p.heads} heads tall with a small head, the legs ${Math.round(p.legShare * 100)}% of the height; real anatomy, a living person, not a mannequin.`
  const times = Math.round((p.shoulderCm / p.headCm) * 10) / 10
  return `Body: ${build}; the shoulders ${times} times as wide as the head is long, the head not enlarged; a living person, not a mannequin.`
}

function viewWords(angle: number): string {
  const a = normalizeAngle(angle)
  const abs = Math.abs(a)
  const side = a > 0 ? 'right' : 'left'
  if (abs === 0) return 'Front view, the body and face straight at the camera.'
  if (abs === 180) return 'Back view: the back to the camera, the face not visible.'
  const toward = `the nose and chest point to the ${side} edge of the picture`
  if (abs === 90) return `True side profile of the whole body, one eye visible: ${toward}.`
  if (abs === 45) return `Three-quarter front view, turned 45°: ${toward}, both eyes visible.`
  if (abs === 135) return `Three-quarter back view, turned 135° away: ${toward}, mostly the back.`
  return `The body turned ${abs}° from facing the camera: ${toward}.`
}

const SHOT: Record<CharacterSpec['framing'], string> = {
  face: 'close-up headshot',
  half: 'waist-up medium shot',
  full: 'full-length photo',
}

const CROP: Record<CharacterSpec['framing'], string> = {
  face: 'Cropped just below the collarbones: nothing below the upper chest shows, the head fills half the height.',
  half: 'Cropped at the waist: no hips or legs show, the head a quarter of the height.',
  full: 'The whole person from head to soles, nothing cropped, a little space above and below.',
}

const SEAT: Partial<Record<PosePick['seat'], string>> = {
  chair: 'sitting on a plain chair',
  block: 'sitting on a plain low cube seat',
  floor: 'on the floor',
}

/** The pose or face in words, cut to a sentence or two. */
function brief(detail: string, max: number): string {
  const words = detail.startsWith(OWN_SIDES) ? detail.slice(OWN_SIDES.length).trim() : detail
  if (words.length <= max) return words
  const cut = words.slice(0, max)
  const stop = cut.lastIndexOf('. ')
  return stop > max / 2 ? cut.slice(0, stop + 1) : `${cut.replace(/\s+\S*$/, '')}…`
}

/** The description as its own sentence, so it does not run into the next part. */
const appearance = (words: string) => `Appearance: ${words}${/[.!?…]$/.test(words) ? '' : '.'}`

/** The character prompt for the local service: see the note at the top. */
export function buildLocalCharacterPrompt(
  spec: CharacterSpec,
  images: PromptImages = {},
  budget = LOCAL_BUDGET,
): string {
  const young = spec.age < 18
  const description = spec.description.trim()
  const objects = images.objects ?? []
  const picked = images.pose ? poseOf(spec) : undefined
  const pose = picked ? images.pose : undefined
  const face = spec.face && images.face ? spec.face : undefined
  const whole = spec.turnaround || spec.framing === 'full'
  const tight = !spec.turnaround && spec.framing !== 'full'
  const who = `${personWords(spec.age, spec.gender)}, ${spec.cm} cm tall`
  const where = images.setting
    ? `in the place of image ${images.setting}`
    : 'in a grey photo studio'
  const angle = spec.camera?.lead ? `, photographed ${spec.camera.lead}` : ''
  const skin = skinWords(description)

  const lead = spec.turnaround
    ? `A photorealistic character turnaround sheet of ${who}, ${where}: the same person three times side by side at one scale on one floor line, all full body: a front view on the left, a side profile facing right in the middle, a back view on the right.`
    : `A photorealistic ${SHOT[spec.framing]} of ${who}${angle}, ${where}.`

  const outfit = images.outfit
    ? `They wear exactly the outfit of image ${images.outfit}: every garment${whole ? ', shoe' : ''} and accessory, the same cut, colours, fabric, prints and logos${images.hair ? '' : ', and its hairstyle if its head has hair'}; take only the outfit from it.`
    : spec.turnaround || spec.framing === 'full'
      ? `They wear ${defaultOutfit(spec.age).prompt}.`
      : // A closer shot shows no shorts or shoes: naming them asked for a shot that does.
        'They wear a plain white crew-neck T-shirt with large bold red letters "QT" printed across the chest.'

  const expression = faceHidden(spec) ? '' : expressions[spec.expression].prompt
  const stance = tight ? 'upright and relaxed' : 'standing upright and relaxed, arms at the sides'

  return fitted(
    [
      { text: lead, drop: 0 },
      !!images.character && {
        text: `The person is the one in image ${images.character}: the same face, ${describesSkin(description) ? (images.hair ? 'and marks' : 'marks and hair') : images.hair ? 'skin and marks' : 'skin, marks and hair'}, not beautified; take nothing else from it.`,
        drop: 0,
      },
      !!images.hair && {
        text: `Their hair is exactly the hairstyle of image ${images.hair}, before anything else said about hair: the same length, cut, colour, parting and fringe, tied as there, with every hair accessory in the same place. Image ${images.hair} may show one head from several sides: draw one person. Take only the hair from it, not the white mannequin or its backdrop.`,
        drop: 0,
      },
      { text: outfit, drop: 0 },
      !!pose &&
        !!picked && {
          text: `They take exactly the pose of the ${picked.custom ? 'figure' : 'white mannequin'} in image ${pose}, not mirrored: the head, shoulders, arms, hands, hips, legs and feet as there${SEAT[picked.seat] ? `, ${SEAT[picked.seat]}` : ''}; two arms and two hands. Take only the pose, not its look.`,
          drop: 0,
        },
      !!pose && !!picked?.detail && { text: `The pose: ${brief(picked.detail, 240)}`, drop: 5 },
      !!face && {
        text: `Their face shows the expression of the ${face.custom ? 'face' : 'mannequin face'} in image ${images.face}, as strong as there, on their own features; take only the expression.`,
        drop: 0,
      },
      !!face?.detail && { text: `The expression: ${brief(face.detail, 160)}`, drop: 6 },
      objects.length > 0 && {
        text: `In the picture: ${objects.map((o) => `image ${o.n} is the ${o.name.replace(/[-_]+/g, ' ')}`).join('; ')}. Copy each exactly, at its real size beside the person; take only the object from its photo.`,
        drop: 0,
      },
      !!description && { text: appearance(expandTags(description, objects)), drop: 0, own: true },
      !!skin && { text: skin.replace(/^SKIN: /, 'Skin: '), drop: 4 },
      { text: bodyWords(spec), drop: 3 },
      !!images.guide && {
        text: `Image ${images.guide} is a grey mannequin with these proportions${spec.framing === 'half' ? ' and this framing' : ''}: match its head size${whole ? ', shoulders and legs' : ' and shoulders'}, but show the real person.`,
        drop: 0,
      },
      !spec.turnaround && {
        text: pose
          ? normalizeAngle(spec.angle) === 0
            ? `Seen from the same side as the figure in image ${pose}.`
            : `Seen turned ${Math.abs(normalizeAngle(spec.angle))}° toward the ${normalizeAngle(spec.angle) > 0 ? 'right' : 'left'} edge of the picture from how image ${pose} shows it, the pose unchanged.`
          : viewWords(spec.angle),
        drop: 0,
      },
      !spec.turnaround && { text: CROP[spec.framing], drop: 0 },
      // A shot set in Image Workflow: its angle is in the first sentence, the lens and height here.
      !!spec.camera && { text: brief(spec.camera.words, 200), drop: 7 },
      !pose && { text: `They are ${stance}.`, drop: 2 },
      !face && !!expression && { text: `Expression: ${expression}.`, drop: 0 },
      {
        text: images.setting
          ? `The background is the place of image ${images.setting}, the person lit and scaled as if photographed there${tight ? '' : ', with a contact shadow'}; leave out any people in it.`
          : 'A seamless medium-grey studio backdrop, soft even neutral light; no props, no text.',
        drop: 0,
      },
      {
        text: `Photorealistic, sharp focus, natural skin texture, true colours${young ? '; age-appropriate and modest' : ''}.`,
        drop: young ? 0 : 1,
      },
    ],
    budget,
  )
}

/** The refine pass for the local service: the same picture, the anatomy corrected. */
export function buildLocalRefinePrompt(
  spec: CharacterSpec,
  images: PromptImages,
  budget = LOCAL_BUDGET,
): string {
  const r = images.result ?? 1
  const whole = spec.turnaround || spec.framing === 'full'
  return fitted(
    [
      {
        text: `Refine the person in image ${r}. Keep the picture as it is: the same person, face, hair, expression, outfit, pose, view, framing, background and light. Correct only the anatomy, and only as much as needed, to the body below.`,
        drop: 0,
      },
      !!images.character && {
        text: `If the ${images.hair ? 'face drifted, bring it' : 'face or hair drifted, bring them'} back to the person in image ${images.character}; take nothing else from it.`,
        drop: 0,
      },
      !!images.hair && {
        text: `Image ${images.hair} is the hairstyle worn, with its accessories: it stays exactly that; take only the hair from it, not the mannequin.`,
        drop: 0,
      },
      !!images.outfit && {
        text: `Image ${images.outfit} is the outfit worn: it stays exactly that, garments${whole ? ', shoes' : ''}, colours and details; take only the outfit from it.`,
        drop: 0,
      },
      !!images.setting && {
        text: `Image ${images.setting} is the place: the background of image ${r} stays as it is.`,
        drop: 2,
      },
      { text: bodyWords(spec), drop: 0 },
      !!images.guide && {
        text: `Image ${images.guide} is a grey mannequin with these proportions: match its head size${whole ? ', shoulders and legs' : ' and shoulders'}, keeping the pose and view of image ${r}.`,
        drop: 0,
      },
      {
        text: `A real ${spec.cm} cm tall ${personWords(spec.age, spec.gender).replace(/^an? /, '')}, not a mannequin; the same size and composition as image ${r}; no text or lines.`,
        drop: 0,
      },
      {
        text: `Photorealistic, sharp focus, natural skin texture, true colours${spec.age < 18 ? '; age-appropriate and modest' : ''}.`,
        drop: spec.age < 18 ? 0 : 1,
      },
    ],
    budget,
  )
}
