import { FalError, fetchMedia, runQueued } from '@/ai/fal/client'
import type { SlotRunner } from '../prompt/generations'
import { type ModelId, modelInput, models, type OutputFormat } from '../prompt/options'
import { type PreparedReference, toDataUrl } from '../prompt/references'
import { customRefById, startCustomRefs } from './customRefs'
import { renderGuide } from './figure'
import { freshPick, type RefKind, type RefPick, refUrl } from './refs'
import {
  askedProportions,
  buildCharacterPrompt,
  buildRefinePrompt,
  type CharacterSpec,
  type PlanImage,
  planImages,
  proportionsOf,
} from './spec'

export interface CharacterPlan {
  spec: CharacterSpec
  /** Set to refine a result instead of making a new picture. */
  result?: PreparedReference
  character?: PreparedReference
  outfit?: PreparedReference
  /** The place instead of the grey studio. */
  setting?: PreparedReference
  /** Things to put in the picture; the description tags them by name. */
  objects?: (PreparedReference & { tag: string })[]
  /** The pose image itself, for a pose that is neither a sheet cell nor a saved one (Image Workflow). */
  poseImage?: PreparedReference
  /** The face image itself, likewise. */
  faceImage?: PreparedReference
  model: ModelId
  format: OutputFormat
  seed: string
  width: number
  height: number
}

/** A reference mannequin from the site, or the user's own image. */
async function refBlob(kind: RefKind, pick: RefPick, signal: AbortSignal): Promise<Blob> {
  let url = refUrl(kind, pick)
  if (pick.custom) {
    await startCustomRefs()
    const item = customRefById(pick.custom.id)
    if (!item) throw new Error(`The custom ${kind} “${pick.label}” was deleted. Pick another one.`)
    url = item.dataUrl
  }
  const response = await fetch(url, { signal })
  if (!response.ok) throw new Error(`The ${kind} image could not be loaded (${response.status}).`)
  return response.blob()
}

interface EditResult {
  images: { url: string }[]
  seed?: number
  has_nsfw_concepts?: boolean[]
}

/** One character image: the guide is drawn here, then one request to the model. */
export function characterRunner(input: CharacterPlan): SlotRunner {
  // The words of the sheets as they are now, also for an older project.
  const { pose: oldPose, face: oldFace } = input.spec
  const plan: CharacterPlan = {
    ...input,
    spec: {
      ...input.spec,
      ...(oldPose ? { pose: freshPick('pose', oldPose) } : {}),
      ...(oldFace ? { face: freshPick('expression', oldFace) } : {}),
    },
  }
  const { order, numbers } = planImages({
    ...plan,
    objects: plan.objects?.map((o) => ({ name: o.tag })),
  })
  const prompt = plan.result
    ? buildRefinePrompt(plan.spec, numbers)
    : buildCharacterPrompt(plan.spec, numbers)
  // Drawn once for all the images of the run.
  let guide: Promise<string> | undefined
  const guideUrl = () => {
    guide ??= renderGuide(
      // A full-body guide is drawn as the words ask: with the smaller head.
      plan.spec.framing === 'full' ? askedProportions(plan.spec) : proportionsOf(plan.spec),
      plan.spec.gender,
      plan.spec.age,
      { width: plan.width, height: plan.height },
      plan.spec.framing,
    ).then(toDataUrl)
    return guide
  }

  return async (context) => {
    const { pose, face } = plan.spec
    const imageUrl = (image: PlanImage): Promise<string> => {
      switch (image.role) {
        case 'guide':
          return guideUrl()
        case 'pose':
          if (plan.poseImage) return Promise.resolve(plan.poseImage.dataUrl)
          return pose
            ? refBlob('pose', pose, context.signal).then(toDataUrl)
            : Promise.reject(new Error('No pose picked.'))
        case 'face':
          if (plan.faceImage) return Promise.resolve(plan.faceImage.dataUrl)
          return face
            ? refBlob('expression', face, context.signal).then(toDataUrl)
            : Promise.reject(new Error('No expression picked.'))
        case 'object':
          return Promise.resolve((plan.objects?.[image.index] as PreparedReference).dataUrl)
        default:
          return Promise.resolve((plan[image.role] as PreparedReference).dataUrl)
      }
    }
    const imageUrls = await Promise.all(order.map(imageUrl))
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
