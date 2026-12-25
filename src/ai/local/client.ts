import { AiError, type AiErrorKind } from '../errors'

/**
 * A client for WebMedia's own local service (the `local_service` folder of
 * this repository): an image model running on this computer, reached over
 * loopback HTTP. There is no key and no account: what stands in for the key is
 * the service's address. Nothing of a run leaves the computer.
 *
 * A browser lets an HTTPS page call `http://127.0.0.1` and `http://localhost`
 * (loopback is not mixed content); Chromium may ask once for leave to reach
 * the local network. The service answers only pages whose origin it allows.
 */

/** Where the service listens unless it was started on another port. */
export const DEFAULT_URL = 'http://127.0.0.1:8765'

/** The name the service gives itself: another program on the port is not mistaken for it. */
const SERVICE = 'webmedia-local'

/** How long a status request is held open, in seconds: the answer comes sooner when the job moves on. */
const WAIT = 20

/** An address as typed, made whole: a scheme added, the path and trailing slash dropped. */
export function normalizeUrl(input: string): string {
  const text = input.trim()
  if (!text) return DEFAULT_URL
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `http://${text}`
  let origin: string
  try {
    const url = new URL(withScheme)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('scheme')
    origin = url.origin
  } catch {
    throw new AiError('input', 'That is not an address. The usual one is http://127.0.0.1:8765.')
  }
  // "Local" promises the prompt and photos stay on this computer: another machine is not that.
  if (!isLoopback(origin))
    throw new AiError(
      'input',
      'The local service runs on this computer: use 127.0.0.1 or localhost, as in http://127.0.0.1:8765.',
    )
  return origin
}

/** Whether an address is this computer: the only kind the local service is reached at. */
export function isLoopback(url: string): boolean {
  try {
    const { hostname } = new URL(url)
    return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]'
  } catch {
    return false
  }
}

interface ErrorBody {
  error?: { kind?: string; message?: string }
}

const kinds: AiErrorKind[] = ['auth', 'balance', 'input', 'network', 'server', 'cancelled']

/** Turns the service's error answer into an AiError: its messages are already written for a person. */
export function toError(status: number, body: unknown): AiError {
  const error = body && typeof body === 'object' ? (body as ErrorBody).error : undefined
  const kind = kinds.find((k) => k === error?.kind) ?? (status >= 500 ? 'server' : 'input')
  const message =
    typeof error?.message === 'string' && error.message
      ? error.message
      : `The local service answered with error ${status}.`
  return new AiError(kind, message, status)
}

/** What to say when the address does not answer at all. */
export function unreachable(url: string): AiError {
  return new AiError(
    'network',
    `Could not reach the local service at ${url}. Start it on this computer (local_service/run.sh) and allow this page to reach the local network if the browser asks.`,
  )
}

/**
 * The address a request may go to: this computer's, whatever was saved. An
 * address saved before the form refused other machines, or put into the
 * browser's storage by hand, is not followed.
 */
function onThisComputer(url: string): string {
  if (!isLoopback(url))
    throw new AiError(
      'input',
      'The local service runs on this computer: set its address to http://127.0.0.1:8765 in Settings, AI Connect, Local.',
    )
  return new URL(url).origin
}

async function send(url: string, path: string, init: RequestInit = {}): Promise<Response> {
  const base = onThisComputer(url)
  try {
    return await fetch(`${base}${path}`, init)
  } catch {
    if (init.signal?.aborted) throw new AiError('cancelled', 'Cancelled.')
    throw unreachable(url)
  }
}

async function json<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => undefined)) as T | undefined
  if (!response.ok) throw toError(response.status, body)
  if (body === undefined)
    throw new AiError('server', 'The local service sent an unreadable answer.')
  return body
}

export interface LocalModel {
  /** The service's own id, e.g. "flux2-klein-9b". */
  id: string
  name?: string
  /** How many reference images it takes. */
  maxImages?: number
  /** cold (not in memory yet), loading or ready. */
  state?: string
}

export interface Health {
  service?: string
  version?: string
  models?: LocalModel[]
  queue?: { running?: number; waiting?: number }
  /** The largest image the service makes, in pixels. */
  maxPixels?: number
  /** How long the last image took, in seconds. */
  lastSeconds?: number | null
  /** Why the model could not be loaded, when it could not. */
  problem?: string
}

/** What the service at an address serves and how busy it is. Costs nothing: no model is loaded for it. */
export async function getHealth(url: string, signal?: AbortSignal): Promise<Health> {
  const health = await json<Health>(await send(url, '/v1/health', { signal }))
  if (health.service !== SERVICE)
    throw new AiError(
      'input',
      `Something answers at ${url}, but it is not the WebMedia local service.`,
    )
  return health
}

/** Tests an address: the service answers and serves at least one model. */
export async function verifyKey(url: string, signal?: AbortSignal): Promise<void> {
  const health = await getHealth(url, signal)
  if (!health.models?.length)
    throw new AiError('server', 'The local service is running but serves no model.')
}

/** The ids of the models the service at an address serves. */
export async function listModels(url: string, signal?: AbortSignal): Promise<string[]> {
  const health = await getHealth(url, signal)
  return (health.models ?? []).flatMap((model) => (typeof model.id === 'string' ? [model.id] : []))
}

/** There is nothing to bill: the model runs on this computer. */
export async function getBalance(): Promise<never> {
  throw new AiError('auth', 'A local service has no balance.', 403)
}

export interface ImageRequestBody {
  /** The service's model id, e.g. "flux2-klein-9b". */
  model: string
  prompt: string
  /** Sides are rounded up to a multiple of 16 by the service. */
  width: number
  height: number
  format: 'png' | 'jpeg'
  seed?: number
  /** Reference images as data URIs. */
  images?: string[]
}

type JobStatus = 'queued' | 'running' | 'done' | 'error' | 'cancelled'

interface Job {
  id: string
  status: JobStatus
  /** Sent back to wait for the next change. */
  known?: string
  /** Jobs ahead in the line; 0 is next. */
  position?: number
  /** loading (the model, minutes the first time), encoding, denoising or decoding. */
  phase?: string
  step?: number
  steps?: number
  seed?: number
  file?: string
  error?: { kind?: string; message?: string }
}

/** What a run reports while it waits: the same shape as fal.ai's queue, so the tools show it alike. */
export type LocalState =
  { status: 'IN_QUEUE'; position?: number } | { status: 'IN_PROGRESS'; note?: string }

/** What the model is doing, in words: a local run takes long enough to want to know. */
export function noteOf(job: { phase?: string; step?: number; steps?: number }): string | undefined {
  if (job.phase === 'loading') return 'Loading the model into memory: the first image takes longer'
  if (job.phase === 'encoding') return 'Reading the prompt'
  if (job.phase === 'denoising' && job.steps)
    return `Step ${Math.min(job.steps, (job.step ?? 0) + 1)} of ${job.steps}`
  if (job.phase === 'decoding') return 'Finishing the image'
  return undefined
}

export interface ImageResult {
  blob: Blob
  seed?: number
}

/**
 * Makes one image: the request is queued by the service (one image runs at a
 * time), then its state is asked for until it is done. Aborting cancels the
 * job on the service, which stops at the next step.
 */
export async function generateImage(
  url: string,
  request: ImageRequestBody,
  signal?: AbortSignal,
  onState?: (state: LocalState) => void,
): Promise<ImageResult> {
  let job = await json<Job>(
    await send(url, '/v1/images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal,
    }),
  )
  const { id } = job
  const cancel = () => {
    // Fire and forget: the page may be closing.
    void fetch(`${onThisComputer(url)}/v1/images/${id}`, {
      method: 'DELETE',
      keepalive: true,
    }).catch(() => undefined)
  }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    let failures = 0
    while (job.status === 'queued' || job.status === 'running') {
      onState?.(
        job.status === 'queued'
          ? { status: 'IN_QUEUE', position: job.position }
          : { status: 'IN_PROGRESS', note: noteOf(job) },
      )
      const known = job.known ? `&known=${encodeURIComponent(job.known)}` : ''
      try {
        job = await json<Job>(await send(url, `/v1/images/${id}?wait=${WAIT}${known}`, { signal }))
        failures = 0
      } catch (error) {
        // One dropped status request is not the end of a run that takes minutes.
        const lost = error instanceof AiError && error.kind === 'network'
        if (!lost || ++failures > 3) throw error
        await new Promise((resolve) => setTimeout(resolve, 1500))
        signal?.throwIfAborted()
      }
    }
    if (job.status === 'cancelled') throw new AiError('cancelled', 'Cancelled.')
    if (job.status === 'error') throw toError(500, { error: job.error })
    if (!job.file) throw new AiError('server', 'The local service returned no image.')
    const response = await send(url, job.file, { signal })
    if (!response.ok) throw toError(response.status, await response.json().catch(() => undefined))
    return { blob: await response.blob(), seed: job.seed }
  } catch (error) {
    if (signal?.aborted) throw new AiError('cancelled', 'Cancelled.')
    throw error
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}
