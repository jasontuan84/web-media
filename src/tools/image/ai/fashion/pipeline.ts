import { FalError, fetchMedia, runQueued } from '@/ai/fal/client'
import type { SlotRunner } from '../prompt/generations'
import { type ModelId, modelInput, models, type OutputFormat } from '../prompt/options'
import type { PreparedReference } from '../prompt/references'
import { buildFlatLayPrompt } from './recipe'

export interface FlatLayPlan {
  photo: PreparedReference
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
}

/** One flat lay: the photo and the prompt, one request to the model's edit endpoint. */
export function flatLayRunner(plan: FlatLayPlan): SlotRunner {
  const prompt = buildFlatLayPrompt(plan.details)
  return async (context) => {
    const seed = plan.seed === '' ? undefined : Number(plan.seed) + context.index
    const result = await runQueued<EditResult>(
      models[plan.model].editEndpoint,
      modelInput(plan.model, {
        prompt,
        imageUrls: [plan.photo.dataUrl],
        width: plan.width,
        height: plan.height,
        format: plan.format,
        seed,
      }),
      { key: context.key, signal: context.signal, onState: context.onState },
    )
    const image = result.images?.[0]
    if (!image) throw new FalError('server', 'fal.ai returned no image.')
    const blob = await fetchMedia(image.url, context.signal)
    return { blob, seed: result.seed, flagged: result.has_nsfw_concepts?.[0] === true }
  }
}
