import { FalError, fetchMedia, runQueued } from '@/ai/fal/client'
import type { SlotContext, SlotRunner } from '../prompt/generations'
import { coverCrop, type ModelId, models, type OutputFormat } from '../prompt/options'
import { type PreparedReference, toDataUrl } from '../prompt/references'
import {
  buildBlendPrompt,
  buildRemixPrompt,
  type RemixStep,
  remixSteps,
  type SwapRole,
  stepLabel,
} from './recipe'

/** Background removal on fal; billed per compute second, a fraction of a cent. */
export const CUTOUT_ENDPOINT = 'fal-ai/birefnet/v2'

export interface RemixPlan {
  template: PreparedReference
  person?: PreparedReference
  outfit?: PreparedReference
  setting?: PreparedReference
  details: string
  model: ModelId
  format: OutputFormat
  seed: string
  width: number
  height: number
}

interface FalImage {
  url: string
}

interface EditResult {
  images: FalImage[]
  seed?: number
  has_nsfw_concepts?: boolean[]
}

function swapsOf(plan: RemixPlan): Set<SwapRole> {
  const swaps = new Set<SwapRole>()
  if (plan.person) swaps.add('person')
  if (plan.outfit) swaps.add('outfit')
  if (plan.setting) swaps.add('setting')
  return swaps
}

/** The steps a plan runs, for labels and prices. */
export function planSteps(plan: Pick<RemixPlan, 'person' | 'outfit' | 'setting' | 'details'>) {
  return remixSteps(swapsOf(plan as RemixPlan), plan.details)
}

async function edit(
  plan: RemixPlan,
  context: SlotContext,
  prompt: string,
  imageUrls: string[],
): Promise<{ url: string; seed?: number; flagged: boolean }> {
  const seed = plan.seed === '' ? undefined : Number(plan.seed) + context.index
  const result = await runQueued<EditResult>(
    models[plan.model].editEndpoint,
    {
      prompt,
      image_urls: imageUrls,
      image_size: { width: plan.width, height: plan.height },
      output_format: plan.format,
      ...(seed === undefined ? {} : { seed }),
    },
    { key: context.key, signal: context.signal, onState: context.onState },
  )
  const image = result.images?.[0]
  if (!image) throw new FalError('server', 'fal.ai returned no image.')
  return { url: image.url, seed: result.seed, flagged: result.has_nsfw_concepts?.[0] === true }
}

/**
 * Lays the cut-out over the setting: the setting fills the frame (cropped to
 * cover it, centred), the person stays at exactly the same place and size.
 */
export async function composite(
  setting: Blob,
  cutout: Blob,
  width: number,
  height: number,
): Promise<Blob> {
  const [background, person] = await Promise.all([
    createImageBitmap(setting),
    createImageBitmap(cutout),
  ])
  try {
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas is not available.')
    context.imageSmoothingQuality = 'high'
    const crop = coverCrop(background.width, background.height, width, height)
    context.drawImage(background, crop.x, crop.y, crop.width, crop.height, 0, 0, width, height)
    context.drawImage(person, 0, 0, width, height)
    return await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
  } finally {
    background.close()
    person.close()
  }
}

/** One remixed image, step by step. */
export function remixRunner(plan: RemixPlan): SlotRunner {
  const steps = planSteps(plan)
  const label = (step: RemixStep) =>
    steps.length > 1
      ? `Step ${steps.indexOf(step) + 1} of ${steps.length}: ${stepLabel[step].toLowerCase()}`
      : stepLabel[step]

  return async (context) => {
    let current: { url: string; seed?: number; flagged: boolean } | undefined
    const swaps = swapsOf(plan)

    if (steps.includes('swap')) {
      context.step(label('swap'))
      const images = [plan.template, plan.person, plan.outfit].flatMap((r) =>
        r ? [r.dataUrl] : [],
      )
      // With a setting to come, the details go to the blend step instead.
      current = await edit(
        plan,
        context,
        buildRemixPrompt(swaps, plan.setting ? '' : plan.details),
        images,
      )
    }

    if (plan.setting) {
      context.step(label('cutout'))
      const cut = await runQueued<{ image?: FalImage }>(
        CUTOUT_ENDPOINT,
        {
          // A swap result is already on fal's CDN: no need to upload it again.
          image_url: current?.url ?? plan.template.dataUrl,
          model: 'General Use (Heavy)',
          operating_resolution: '2048x2048',
          output_format: 'png',
          refine_foreground: true,
        },
        { key: context.key, signal: context.signal, onState: context.onState },
      )
      if (!cut.image?.url) throw new FalError('server', 'fal.ai returned no cut-out.')
      const cutout = await fetchMedia(cut.image.url, context.signal)
      const merged = await composite(plan.setting.blob, cutout, plan.width, plan.height)

      context.step(label('blend'))
      const blended = await edit(plan, context, buildBlendPrompt(plan.details), [
        await toDataUrl(merged),
      ])
      current = { ...blended, flagged: blended.flagged || !!current?.flagged }
    }

    if (!current) throw new FalError('input', 'Nothing to remix.')
    const blob = await fetchMedia(current.url, context.signal)
    return { blob, seed: current.seed, flagged: current.flagged }
  }
}
