import { getConnection, type ServiceId } from '@/ai/connections'
import { AiError } from '@/ai/errors'
import { fetchMedia, type QueueState, runQueued } from '@/ai/fal/client'
import { describe as geminiDescribe, generateImage as geminiImage } from '@/ai/gemini/client'
import { generateImage as localImage } from '@/ai/local/client'
import { describe, generateImage } from '@/ai/openrouter/client'
import { isRegionError, markRegionBlocked } from './availability'
import {
  geminiInput,
  type ImageRequest,
  localInput,
  type ModelId,
  modelInput,
  modelOn,
  models,
  openrouterInput,
} from './options'

export interface ImageRunContext {
  /** The service the run goes to, and its key. */
  service: ServiceId
  key: string
  signal: AbortSignal
  /** Shows the queue position and progress. */
  onState?: (state: QueueState) => void
}

export interface ImageRunResult {
  blob: Blob
  seed?: number
  /** The service's safety filter blanked the image. */
  flagged: boolean
  /** What the request cost in USD, when the service says. */
  cost?: number
}

interface FalImages {
  images?: { url: string }[]
  seed?: number
  has_nsfw_concepts?: boolean[]
  usage?: { cost?: number }
}

/**
 * Makes one image on the run's service, whatever the model: fal.ai through
 * its queue (the edit endpoint as soon as images are attached), OpenRouter
 * and Google's Gemini API in one request, the local service through its own
 * queue (its "key" is its address). A model the service does not run gives
 * way to the recommended one.
 */
export async function runImage(
  model: ModelId,
  request: ImageRequest,
  { service, key, signal, onState }: ImageRunContext,
): Promise<ImageRunResult> {
  const picked = modelOn(service, model)
  if (service === 'openrouter') {
    // No queue to report: the request is the wait.
    onState?.({ status: 'IN_PROGRESS' })
    try {
      const result = await generateImage(key, openrouterInput(picked, request), signal)
      return { blob: result.blob, seed: request.seed, flagged: false, cost: result.cost }
    } catch (error) {
      if (!isRegionError(error)) throw error
      // The model's maker does not serve this region: its models leave the list.
      markRegionBlocked(picked)
      throw new AiError(
        'input',
        `${models[picked].name} is not available in your region on OpenRouter: its maker does not serve it. It has been taken off the model list; pick another model, or run on fal.ai.`,
        403,
      )
    }
  }
  if (service === 'gemini') {
    // One request, no queue. Google returns PNG or JPEG as it sees fit.
    onState?.({ status: 'IN_PROGRESS' })
    const remote = models[picked].gemini
    if (!remote) throw new AiError('input', `${models[picked].name} is not on the Gemini API.`)
    const result = await geminiImage(key, geminiInput(picked, request), remote.rates, signal)
    return { blob: result.blob, seed: undefined, flagged: false, cost: result.cost }
  }
  if (service === 'local') {
    // One image at a time on this computer: the service queues, and says which step it is on.
    const result = await localImage(key, localInput(picked, request), signal, onState)
    return { blob: result.blob, seed: result.seed, flagged: false, cost: 0 }
  }
  const info = models[picked]
  const result = await runQueued<FalImages>(
    request.imageUrls?.length ? info.editEndpoint : info.endpoint,
    modelInput(picked, request),
    { key, signal, onState },
  )
  const image = result.images?.[0]
  if (!image) throw new AiError('server', 'fal.ai returned no image.')
  return {
    blob: await fetchMedia(image.url, signal),
    seed: result.seed,
    flagged: result.has_nsfw_concepts?.[0] === true,
    cost: result.usage?.cost,
  }
}

/** Where a run on the local service reads its photos, in this order. */
export const visionServices: ServiceId[] = ['gemini', 'openrouter', 'fal']

/** fal.ai's door to the same vision models OpenRouter runs, under the same names. */
const DESCRIBE_ENDPOINT = 'openrouter/router/vision'

export interface DescribeRequest {
  /** An OpenRouter model name, e.g. "google/gemini-2.5-flash". */
  model: string
  prompt: string
  /** Data URIs or URLs. */
  images: string[]
  temperature?: number
  maxTokens?: number
}

/**
 * Reads images into words with a vision model, on the run's service: the
 * models are OpenRouter's either way, reached through fal.ai or directly.
 * Billed by tokens, a fraction of a cent.
 *
 * The local service has no vision model: a run on it reads its photos on a
 * cloud service that is connected (Gemini first: reading is free there). With
 * none connected the reading is refused, and the tools go on without it.
 */
export async function describeImages(
  request: DescribeRequest,
  { service, key, signal }: { service: ServiceId; key: string; signal?: AbortSignal },
): Promise<string> {
  if (service === 'local') {
    const other = visionServices.find((id) => getConnection(id))
    const connection = other && getConnection(other)
    if (!other || !connection)
      throw new AiError(
        'input',
        'The local service cannot read photos. Connect Gemini (reading is free there), OpenRouter or fal.ai in Settings for that step.',
      )
    return describeImages(request, { service: other, key: connection.key, signal })
  }
  if (service === 'openrouter') return describe(key, request, signal)
  if (service === 'gemini')
    // The same models under Google's own names: "google/gemini-3.8-flash" is "gemini-3.8-flash".
    return geminiDescribe(
      key,
      { ...request, model: request.model.replace(/^google\//, '') },
      signal,
    )
  const result = await runQueued<{ output?: string }>(
    DESCRIBE_ENDPOINT,
    {
      model: request.model,
      prompt: request.prompt,
      image_urls: request.images,
      temperature: request.temperature,
      max_tokens: request.maxTokens,
    },
    { key, signal },
  )
  return result.output ?? ''
}

/**
 * The fal.ai key for a step only fal.ai offers (cutting a person out of a photo): the run's own key on fal.ai, else the saved fal.ai key.
 */
export function falKeyFor(context: { service: ServiceId; key: string }): string {
  if (context.service === 'fal') return context.key
  const key = getConnection('fal')?.key
  if (!key)
    throw new AiError(
      'auth',
      'Placing the person in a new setting cuts them out with a fal.ai model: connect fal.ai in Settings too, or switch the run to fal.ai.',
    )
  return key
}
