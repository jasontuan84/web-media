import { FalError, fetchMedia, runQueued } from '@/ai/fal/client'
import type { SlotContext, SlotRunner } from '../prompt/generations'
import { type ModelId, modelInput, models, type OutputFormat } from '../prompt/options'
import { type PreparedReference, toDataUrl } from '../prompt/references'
import {
  applyMouth,
  buildCloneExpressionPrompt,
  CROP_SIDE,
  DESCRIBE_ENDPOINT,
  DESCRIBE_MODELS,
  DESCRIBE_PROMPT,
  type ExpressionReading,
  type FaceBox,
  faceCrop,
  type Gender,
  type Intensity,
  LOCATE_PROMPT,
  MOUTH_PAD,
  MOUTH_PROMPT,
  mannequinUrl,
  NO_READING,
  NoFaceError,
  noteOf,
  parseLocation,
  parseMouth,
  parseReading,
} from './recipe'

export interface CloneExpressionPlan {
  photo: PreparedReference
  gender: Gender
  intensity: Intensity
  details: string
  model: ModelId
  format: OutputFormat
  seed: string
  width: number
  height: number
}

interface EditResult {
  images: { url: string }[]
  seed?: number
  has_nsfw_concepts?: boolean[]
  /** Token-billed models (Nano Banana 3) say what the request cost. */
  usage?: { cost?: number }
}

/**
 * Asks the vision models in turn until one answer parses. No face, a wrong
 * key, no balance or Stop end the run; any other failure tries the next model,
 * and with none left the answer is undefined.
 */
async function askVision<T>(
  prompt: string,
  image: string,
  parse: (answer: string) => T | undefined,
  context: SlotContext,
  what: string,
): Promise<T | undefined> {
  for (const model of DESCRIBE_MODELS) {
    try {
      const result = await runQueued<{ output?: string }>(
        DESCRIBE_ENDPOINT,
        { model, prompt, image_urls: [image], temperature: 0.1, max_tokens: 1500 },
        { key: context.key, signal: context.signal },
      )
      const parsed = parse(result.output ?? '')
      if (parsed !== undefined) return parsed
      console.warn(`Clone Expression: ${model} gave no usable ${what}`, result.output)
    } catch (error) {
      if (error instanceof NoFaceError) throw error
      const ends = ['auth', 'balance', 'cancelled']
      if (error instanceof FalError && ends.includes(error.kind)) throw error
      context.signal.throwIfAborted()
      console.warn(`Clone Expression: ${model} could not give the ${what}`, error)
    }
  }
  return undefined
}

/**
 * Cuts a square around a box out of the photo and enlarges it, so the lips,
 * lids and creases read up close; the whole photo without a box.
 */
async function cut(
  photo: PreparedReference,
  box: FaceBox | undefined,
  pad: number,
): Promise<string> {
  const crop = box && faceCrop(box, photo.width, photo.height, pad)
  if (!crop) return photo.dataUrl
  try {
    const bitmap = await createImageBitmap(photo.blob)
    try {
      // The prepared photo may differ from its stated size by a pixel or two.
      const sx = bitmap.width / photo.width
      const sy = bitmap.height / photo.height
      const side = Math.round(Math.min(Math.max(crop.side, CROP_SIDE.min), CROP_SIDE.max))
      const canvas = new OffscreenCanvas(side, side)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('No 2D canvas.')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(
        bitmap,
        crop.x * sx,
        crop.y * sy,
        crop.side * sx,
        crop.side * sy,
        0,
        0,
        side,
        side,
      )
      return await toDataUrl(await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 }))
    } finally {
      bitmap.close()
    }
  } catch (error) {
    console.warn('Clone Expression: the photo could not be cropped, sending it whole', error)
    return photo.dataUrl
  }
}

interface Face {
  /** The close-up of the face the image model copies the expression from. */
  face: string
  reading: ExpressionReading
}

/**
 * Finds the face and mouth, then codes the face from its close-up while the
 * mouth is read from its own, larger close-up; the mouth's facts win.
 */
async function readFace(photo: PreparedReference, context: SlotContext): Promise<Face> {
  context.step('Step 1 of 3: finding the face')
  const found = await askVision(LOCATE_PROMPT, photo.dataUrl, parseLocation, context, 'location')
  const [face, mouthCut] = await Promise.all([
    cut(photo, found?.box, 1.6),
    found?.mouth ? cut(photo, found.mouth, MOUTH_PAD) : undefined,
  ])
  context.signal.throwIfAborted()
  context.step('Step 2 of 3: reading the face and the mouth up close')
  const [read, mouth] = await Promise.all([
    askVision(DESCRIBE_PROMPT, face, parseReading, context, 'reading'),
    mouthCut ? askVision(MOUTH_PROMPT, mouthCut, parseMouth, context, 'mouth') : undefined,
  ])
  const reading = { ...(read ?? NO_READING), crowd: (found?.faces ?? 1) > 1 }
  return { face, reading: mouth ? applyMouth(reading, mouth) : reading }
}

/** One edit request: the images in order, the prompt, the result as a blob. */
async function edit(
  plan: CloneExpressionPlan,
  prompt: string,
  imageUrls: string[],
  seed: number | undefined,
  context: SlotContext,
) {
  const result = await runQueued<EditResult>(
    models[plan.model].editEndpoint,
    modelInput(plan.model, {
      prompt,
      imageUrls,
      width: plan.width,
      height: plan.height,
      format: plan.format,
      seed,
    }),
    { key: context.key, signal: context.signal, onState: context.onState },
  )
  const output = result.images?.[0]
  if (!output) throw new FalError('server', 'fal.ai returned no image.')
  return {
    blob: await fetchMedia(output.url, context.signal),
    seed: result.seed,
    flagged: result.has_nsfw_concepts?.[0] === true,
    cost: result.usage?.cost,
  }
}

/** One clone: the face found and described with its mouth read up close, then sculpted on the faceless mannequin. */
export function cloneExpressionRunner(plan: CloneExpressionPlan): SlotRunner {
  // Fetched and read once for all the images of the run.
  let mannequin: Promise<string> | undefined
  let face: Promise<Face> | undefined
  return async (context) => {
    mannequin ??= fetch(mannequinUrl[plan.gender]).then((response) => {
      if (!response.ok) throw new Error(`The mannequin could not be loaded (${response.status}).`)
      return response.blob().then(toDataUrl)
    })
    if (!face) face = readFace(plan.photo, context)
    else context.step('Step 2 of 3: reading the face and the mouth up close')
    const [read, mannequinData] = await Promise.all([face, mannequin])
    context.signal.throwIfAborted()

    const { reading } = read
    context.step(
      reading.label === NO_READING.label
        ? 'Step 3 of 3: sculpting the expression'
        : `Step 3 of 3: sculpting “${reading.label}”`,
    )
    const seed = plan.seed === '' ? undefined : Number(plan.seed) + context.index
    // The expression first, the mannequin second, as in the six-part prompt.
    const { cost, ...result } = await edit(
      plan,
      buildCloneExpressionPrompt(plan.gender, plan.intensity, plan.details, reading),
      [read.face, mannequinData],
      seed,
      context,
    )
    return { ...result, note: noteOf(reading, cost) }
  }
}
