import type { ServiceId } from '@/ai/connections'
import { AiError } from '@/ai/errors'
import femaleUrl from '../pose/assets/mannequin-female.webp'
import maleUrl from '../pose/assets/mannequin-male.webp'
import type { SlotRunner } from '../prompt/generations'
import type { ModelId, OutputFormat } from '../prompt/options'
import { type PreparedReference, toDataUrl } from '../prompt/references'
import { describeImages, runImage } from '../prompt/run'
import {
  buildCloneHairPrompt,
  DESCRIBE_MODELS,
  DESCRIBE_PROMPT,
  type Framing,
  type Gender,
  type HairReading,
  NO_READING,
  noteOf,
  parseReading,
  VIEWS,
  type View,
  viewBox,
} from './recipe'

/** The mannequins' pictures: the ones Clone Pose and Clone Expression use. */
export const mannequinUrl: Record<Gender, string> = { female: femaleUrl, male: maleUrl }

/**
 * The hair, read by a vision model from every photo of it. With no usable
 * answer, and on the local service (which reads no photos and sends none to
 * a cloud service), the template gets plain defaults and the hair is left to
 * the photo. A wrong key, no balance or Stop end the run.
 */
export async function readHair(
  photos: PreparedReference[],
  context: { service: ServiceId; key: string; signal?: AbortSignal },
): Promise<HairReading> {
  if (context.service === 'local') return NO_READING
  for (const model of DESCRIBE_MODELS) {
    try {
      const output = await describeImages(
        {
          model,
          prompt: DESCRIBE_PROMPT,
          images: photos.map((photo) => photo.dataUrl),
          temperature: 0.2,
          maxTokens: 1200,
        },
        context,
      )
      const reading = parseReading(output)
      if (reading) return reading
      console.warn(`Clone Hair: ${model} gave no usable reading`, output)
    } catch (error) {
      const ends = ['auth', 'balance', 'cancelled']
      if (error instanceof AiError && ends.includes(error.kind)) throw error
      context.signal?.throwIfAborted()
      console.warn(`Clone Hair: ${model} could not read the hair`, error)
    }
  }
  return NO_READING
}

export interface CloneHairPlan {
  /** The photo of the hair first, then the other angles of it. */
  photos: PreparedReference[]
  /** What was read from them, before the run was listed: the sheet's shape came from it. */
  reading: HairReading
  gender: Gender
  framing: Framing
  accessories: boolean
  details: string
  model: ModelId
  format: OutputFormat
  seed: string
  width: number
  height: number
}

/** One sheet: the photos of the hair and the mannequin in one edit request. */
export function cloneHairRunner(plan: CloneHairPlan): SlotRunner {
  // Fetched once for all the images of the run.
  let mannequin: Promise<string> | undefined
  return async (context) => {
    mannequin ??= fetch(mannequinUrl[plan.gender]).then((response) => {
      if (!response.ok) throw new Error(`The mannequin could not be loaded (${response.status}).`)
      return response.blob().then(toDataUrl)
    })
    const mannequinData = await mannequin
    context.signal.throwIfAborted()
    context.step(
      plan.reading.label === NO_READING.label
        ? 'Styling the mannequin'
        : `Styling “${plan.reading.label}”`,
    )
    const seed = plan.seed === '' ? undefined : Number(plan.seed) + context.index
    const result = await runImage(
      plan.model,
      {
        prompt: buildCloneHairPrompt(
          plan.gender,
          plan.framing,
          plan.accessories,
          plan.details,
          plan.reading,
          plan.photos.length,
        ),
        // The photos first, the mannequin last, as the prompt numbers them.
        imageUrls: [...plan.photos.map((photo) => photo.dataUrl), mannequinData],
        width: plan.width,
        height: plan.height,
        format: plan.format,
        seed,
      },
      context,
    )
    return {
      blob: result.blob,
      seed: result.seed,
      flagged: result.flagged,
      note: noteOf(plan.reading, plan.framing, plan.accessories),
    }
  }
}

/** A sheet cut into its three views, each a file of the sheet's own type. */
export async function splitViews(sheet: Blob): Promise<{ view: View; blob: Blob }[]> {
  const bitmap = await createImageBitmap(sheet)
  try {
    const type = sheet.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    return await Promise.all(
      VIEWS.map(async (view, index) => {
        const box = viewBox(bitmap, index)
        const canvas = new OffscreenCanvas(box.width, box.height)
        const context = canvas.getContext('2d')
        if (!context) throw new Error('The sheet could not be cut in this browser.')
        context.drawImage(bitmap, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height)
        return { view, blob: await canvas.convertToBlob({ type, quality: 0.95 }) }
      }),
    )
  } finally {
    bitmap.close()
  }
}
