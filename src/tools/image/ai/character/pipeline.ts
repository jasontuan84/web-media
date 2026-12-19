import { FalError, fetchMedia, runQueued } from '@/ai/fal/client'
import type { SlotRunner } from '../prompt/generations'
import { type ModelId, modelInput, models, type OutputFormat } from '../prompt/options'
import { type PreparedReference, toDataUrl } from '../prompt/references'
import { renderGuide } from './figure'
import {
  buildCharacterPrompt,
  buildRefinePrompt,
  type CharacterSpec,
  planImages,
  proportionsOf,
} from './spec'

export interface CharacterPlan {
  spec: CharacterSpec
  /** Set to refine a result instead of making a new picture. */
  result?: PreparedReference
  character?: PreparedReference
  outfit?: PreparedReference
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

/** One character image: the guide is drawn here, then one request to the model. */
export function characterRunner(plan: CharacterPlan): SlotRunner {
  const { order, numbers } = planImages(plan)
  const prompt = plan.result
    ? buildRefinePrompt(plan.spec, numbers)
    : buildCharacterPrompt(plan.spec, numbers)
  // Drawn once for all the images of the run.
  let guide: Promise<string> | undefined
  const guideUrl = () => {
    guide ??= renderGuide(
      proportionsOf(plan.spec),
      plan.spec.gender,
      plan.spec.age,
      { width: plan.width, height: plan.height },
      plan.spec.framing,
    ).then(toDataUrl)
    return guide
  }

  return async (context) => {
    const imageUrls = await Promise.all(
      order.map((role) =>
        role === 'guide' ? guideUrl() : Promise.resolve((plan[role] as PreparedReference).dataUrl),
      ),
    )
    context.signal.throwIfAborted()
    const info = models[plan.model]
    const seed = plan.seed === '' ? undefined : Number(plan.seed) + context.index
    const result = await runQueued<EditResult>(
      imageUrls.length ? info.editEndpoint : info.endpoint,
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
    const image = result.images?.[0]
    if (!image) throw new FalError('server', 'fal.ai returned no image.')
    const blob = await fetchMedia(image.url, context.signal)
    return { blob, seed: result.seed, flagged: result.has_nsfw_concepts?.[0] === true }
  }
}
