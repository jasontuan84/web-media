/**
 * Photo Remix: a template photo, plus a person, an outfit and a setting to
 * swap into it. Everything here is free of React and network code, so the
 * prompt the tool writes can be tested.
 */

import { type ModelId, models, referencesCost, type SizePreset } from '../prompt/options'
import { parseHeight, proportionsPrompt } from './body'

/** The images a remix can take besides the template, in the order they are sent. */
export type SwapRole = 'person' | 'outfit' | 'setting'

export const swapOrder: SwapRole[] = ['person', 'outfit', 'setting']

export const swapInfo: Record<
  SwapRole,
  { label: string; takes: string; keeps: string; empty: string }
> = {
  person: {
    label: 'Person',
    takes: 'Face, hair and body shape',
    keeps: 'Same person as the template',
    empty: 'A clear photo of the face; full body helps with body shape',
  },
  outfit: {
    label: 'Outfit',
    takes: 'Clothes, shoes and accessories',
    keeps: 'Template’s outfit',
    empty: 'Worn, on a hanger or laid flat',
  },
  setting: {
    label: 'Setting',
    takes: 'Background and location',
    keeps: 'Template’s setting',
    empty: 'A place or a background, ideally without people',
  },
}

/** What the result takes from where, for the summary under the slots. */
export interface RecipeLine {
  what: string
  from: 'template' | SwapRole | 'details'
}

export function recipeLines(
  swaps: Set<SwapRole>,
  keepOriginal = false,
  details = '',
): RecipeLine[] {
  const kept = keepOriginal && canKeepOriginal(swaps, details)
  const height = parseHeight(details)
  return [
    {
      what: kept ? 'Face, hair & skin (original pixels)' : 'Face, hair & body',
      from: swaps.has('person') ? 'person' : 'template',
    },
    { what: 'Outfit', from: swaps.has('outfit') ? 'outfit' : 'template' },
    { what: 'Setting', from: swaps.has('setting') ? 'setting' : 'template' },
    ...(height ? [{ what: `Body proportions for ${height.cm} cm`, from: 'details' as const }] : []),
    { what: 'Pose & expression', from: 'template' },
    { what: 'Camera & light', from: 'template' },
  ]
}

export const MAX_DETAILS = 1000

/** The roles sent to the swap step: the setting never goes with them (see remixSteps). */
const sentWithTemplate: SwapRole[] = ['person', 'outfit']

/**
 * Image numbers as fal receives them in the swap step: the template is
 * always image 1, then the person and the outfit when present.
 */
export function imageNumbers(swaps: Set<SwapRole>): Partial<Record<SwapRole, number>> {
  const numbers: Partial<Record<SwapRole, number>> = {}
  let next = 2
  for (const role of sentWithTemplate) if (swaps.has(role)) numbers[role] = next++
  return numbers
}

export type RemixStep = 'swap' | 'keep' | 'cutout' | 'blend'

/**
 * Only an outfit swap can keep the template's own pixels: a new person needs
 * a new face, a new setting is redrawn by the blend step anyway, and a height
 * in the details reshapes the body, which the template's pixels would undo.
 */
export function canKeepOriginal(swaps: Set<SwapRole>, details = ''): boolean {
  return (
    swaps.has('outfit') && !swaps.has('person') && !swaps.has('setting') && !parseHeight(details)
  )
}

/**
 * How a remix is made. Sent together with a photo of a whole place, FLUX.2
 * composes a new picture and loses the template's person, pose and camera.
 * So the setting is never sent to it:
 *
 * 1. swap: the template with the person and/or the outfit (FLUX.2 edit),
 * 2. keep (outfit only, when asked): FLUX.2 redraws the whole photo, face and
 *    skin too, so only the new clothes are laid over the template, in the
 *    browser, and everything else stays the template's own pixels,
 * 3. cutout: the person is cut out of that result (BiRefNet) and laid over
 *    the setting in the browser, at the very same place in the frame,
 * 4. blend: FLUX.2 edit gets only that composite, to match light and colour.
 */
export function remixSteps(swaps: Set<SwapRole>, details = '', keepOriginal = false): RemixStep[] {
  const steps: RemixStep[] = []
  const swapsPerson = swaps.has('person') || swaps.has('outfit')
  // A height reshapes the body: that is the swap step's work, never the blend's.
  const reshapes = !!parseHeight(details)
  if (swapsPerson || reshapes || (!swaps.has('setting') && details.trim())) steps.push('swap')
  if (keepOriginal && canKeepOriginal(swaps, details)) steps.push('keep')
  if (swaps.has('setting')) steps.push('cutout', 'blend')
  return steps
}

export const stepLabel: Record<RemixStep, string> = {
  swap: 'Swapping person and outfit',
  keep: 'Keeping the original face, skin and light',
  cutout: 'Cutting out the person',
  blend: 'Blending into the setting',
}

/** A kept template is never made bigger than this, nor than it is. */
export const ORIGINAL_SIDE = 4096

/** The size of a run that keeps the template: the template's own. */
export function keptSize(width: number, height: number) {
  return {
    id: 'full_hd',
    label: `Original ${ratioLabel(width, height)}`,
    ratio: ratioLabel(width, height),
    width,
    height,
    hint: 'The template’s own size',
  } satisfies SizePreset
}

/**
 * The swap step's prompt. The template decides everything the user did not
 * swap: composition, camera, light, pose and expression always; the person
 * and the outfit unless an image replaces them. The background always stays:
 * a new setting comes later, without the model redrawing the person.
 */
export function buildRemixPrompt(
  swaps: Set<SwapRole>,
  details = '',
  /** Where a height is read from: the details, even when they go to the blend step. */
  bodyFrom = details,
): string {
  const n = imageNumbers(swaps)
  const height = parseHeight(bodyFrom)
  const lines = [
    `Image 1 is the template photo. Edit image 1 and keep it as it is wherever this does not say otherwise: the same composition, framing, camera angle, height and distance, lens, lighting, colour grading, pose, gesture, hands and fingers, gaze, facial expression and mood, with the person at the same place${height ? '' : ' and size'} in the frame.`,
  ]
  // One clear change, named first: vague edits make the model redraw more than asked.
  if (n.outfit && !n.person) lines.push('Change only the clothing.')

  lines.push(
    n.person
      ? `Replace the person in image 1 with the person in image ${n.person}: take their face and facial features, skin tone, hair (cut, length and colour) and body shape from image ${n.person}, so they are clearly recognisable as that person, while keeping the pose, facial expression and gaze of image 1. Take nothing else from image ${n.person}: not its clothes, pose, light or background.`
      : height
        ? 'Keep the person in image 1: the same face, facial features, makeup, skin tone and skin texture, and hair. Do not retouch or beautify them. Only their body takes the proportions below.'
        : 'Keep the person in image 1 as they are: the same face, facial features, makeup, skin tone and skin texture, hair and body. Do not retouch, reshape or beautify them.',
  )

  lines.push(
    n.outfit
      ? `Dress the person in the outfit from image ${n.outfit}: the same garments, colours, materials, patterns, shoes and accessories, fitted naturally to the pose and body of image 1, with natural folds, drape and shadows in the light of image 1, not pasted on. Take only the items image ${n.outfit} actually shows: shoes, socks, bags, jewellery and accessories it does not show stay exactly as they are in image 1. Ignore whoever wears it in image ${n.outfit}, and any text or labels around it.`
      : 'Keep the outfit, shoes and accessories of image 1 unchanged.',
  )

  lines.push('Keep the background, setting and props of image 1 unchanged.')

  if (height) lines.push(proportionsPrompt(height))
  const extra = details.trim()
  if (extra) lines.push(`Also: ${extra}`)
  lines.push('Photorealistic, seamless and natural, with no sign of editing.')
  return lines.join('\n')
}

/** The blend step's prompt, for a single composite image. */
export function buildBlendPrompt(details = ''): string {
  const lines = [
    'This photo is a composite: the person was cut out of another photo and laid over a new background. Turn it into one real photograph taken on the spot.',
    'Keep the person exactly as they are: the same face, hair, body, pose, gesture, facial expression, gaze, outfit and accessories, at the same position, size and angle in the frame. Do not move, turn, resize or redraw them.',
    'Keep the background: the same place, buildings, objects and composition.',
    'Only make them belong together: match the light direction, colour temperature, exposure and contrast of the person to the background, add natural contact shadows, clean the edges of the hair and clothes, and give the background a natural depth of field for this framing.',
  ]
  const extra = details.trim()
  if (extra) lines.push(`Also: ${extra}`)
  lines.push('Photorealistic, seamless and natural, with no sign of editing.')
  return lines.join('\n')
}

/**
 * fal's list price of one remixed image: each AI step bills its output at
 * the model's price, plus, for FLUX.2, the images sent to it per megapixel;
 * the cut-out and the keep step (in the browser) cost next to nothing.
 */
export function remixCost(
  model: ModelId,
  steps: RemixStep[],
  output: { width: number; height: number },
  swapInputs: { width: number; height: number }[],
): number {
  let cost = 0
  if (steps.includes('swap'))
    cost += models[model].price(output) + referencesCost(model, swapInputs)
  if (steps.includes('blend')) cost += models[model].price(output) + referencesCost(model, [output])
  return cost
}

/** "Swap person and outfit", or the user's words when nothing is swapped. */
export function remixTitle(swaps: Set<SwapRole>, details = ''): string {
  const names = swapOrder.filter((r) => swaps.has(r)).map((r) => r.toLowerCase())
  if (!names.length) return details.trim().slice(0, 80) || 'Remix'
  const list =
    names.length === 1
      ? names[0]
      : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
  return `Swap ${list}`
}

export type Resolution = '1k' | 'hd' | '2k'

export const resolutions: Record<Resolution, { label: string; side: number; hint: string }> = {
  '1k': { label: '1K', side: 1024, hint: 'Quick test' },
  hd: { label: 'HD', side: 1536, hint: 'Balanced' },
  '2k': { label: '2K', side: 2048, hint: 'Sharpest' },
}

const MIN_SIDE = 512
const roundTo16 = (value: number) => Math.max(16, Math.round(value / 16) * 16)

/**
 * The result keeps the template's shape: its longest side becomes the
 * resolution's, sides are multiples of 16 (so fal keeps them as they are)
 * and at least 512, as FLUX.2 requires.
 */
export function outputSize(templateWidth: number, templateHeight: number, res: Resolution) {
  const side = resolutions[res].side
  const ratio = templateWidth / templateHeight
  let width = ratio >= 1 ? side : side * ratio
  let height = ratio >= 1 ? side / ratio : side
  if (Math.min(width, height) < MIN_SIDE) {
    if (width < height) width = MIN_SIDE
    else height = MIN_SIDE
  }
  width = Math.min(side, roundTo16(width))
  height = Math.min(side, roundTo16(height))
  return { width, height }
}

/** "3:4" for 1536×2048, or "1.33:1" when the ratio is not a common one. */
export function ratioLabel(width: number, height: number): string {
  const common = [
    [1, 1],
    [4, 5],
    [5, 4],
    [3, 4],
    [4, 3],
    [2, 3],
    [3, 2],
    [9, 16],
    [16, 9],
  ]
  for (const [w, h] of common) if (Math.abs(width / height - w / h) < 0.02) return `${w}:${h}`
  return width >= height ? `${(width / height).toFixed(2)}:1` : `1:${(height / width).toFixed(2)}`
}

/** The run's size as the result cards and the price show it. */
export function remixSize(templateWidth: number, templateHeight: number, res: Resolution) {
  const { width, height } = outputSize(templateWidth, templateHeight, res)
  return {
    // Runs keep this; the id only has to be stable for display.
    id: 'full_hd',
    label: `${resolutions[res].label} ${ratioLabel(width, height)}`,
    ratio: ratioLabel(width, height),
    width,
    height,
    hint: 'Same shape as the template',
  } satisfies SizePreset
}

/** Templates and swaps go up at this longest side: enough for a face, cheaper than 2048. */
export const REMIX_REFERENCE_SIDE = 1536
