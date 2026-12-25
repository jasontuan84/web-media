/**
 * A small client for fal.ai, called straight from the browser: there is no
 * WebMedia server in between, so the key goes only to fal.ai. fal sends CORS
 * headers on its API, queue and media hosts, which also satisfies the page's
 * COEP policy.
 */

import { AiError as FalError } from '../errors'

const API = 'https://api.fal.ai'
const QUEUE = 'https://queue.fal.run'

/** fal's errors are the shared AiError; the old name is kept for the code written against it. */
export { AiError as FalError, type AiErrorKind as FalErrorKind } from '../errors'

const headers = (key: string, json = false): HeadersInit => ({
  Authorization: `Key ${key}`,
  ...(json ? { 'Content-Type': 'application/json' } : {}),
})

/** Pulls a readable message out of fal's error bodies ({detail}, {error: {message}}). */
export function errorMessage(body: unknown): string | undefined {
  if (!body || typeof body !== 'object') return undefined
  const record = body as Record<string, unknown>
  if (typeof record.detail === 'string') return record.detail
  if (Array.isArray(record.detail)) {
    const parts = record.detail
      .map((item) => {
        if (!item || typeof item !== 'object') return undefined
        const { msg, loc } = item as { msg?: string; loc?: unknown[] }
        const field = Array.isArray(loc) ? loc.filter((p) => p !== 'body').join('.') : ''
        return msg ? (field ? `${field}: ${msg}` : msg) : undefined
      })
      .filter(Boolean)
    if (parts.length) return parts.join('; ')
  }
  const error = record.error
  if (
    error &&
    typeof error === 'object' &&
    typeof (error as { message?: unknown }).message === 'string'
  )
    return (error as { message: string }).message
  if (typeof record.message === 'string') return record.message
  return undefined
}

/** Turns a failed response into a FalError with a message a person can act on. */
export async function toError(response: Response): Promise<FalError> {
  const body = await response.json().catch(() => undefined)
  const detail = errorMessage(body)
  const status = response.status
  if (status === 401)
    return new FalError('auth', 'fal.ai rejected the API key. Check it in Settings.', status)
  if (status === 402 || (status === 403 && /balance|locked|billing|credit/i.test(detail ?? '')))
    return new FalError(
      'balance',
      detail ?? 'Your fal.ai account is out of credit. Top up at fal.ai/dashboard/billing.',
      status,
    )
  if (status === 403)
    return new FalError('auth', detail ?? 'This key cannot use this model.', status)
  if (status === 400 || status === 422)
    return new FalError('input', detail ?? 'fal.ai did not accept the request.', status)
  return new FalError('server', detail ?? `fal.ai answered with error ${status}.`, status)
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch {
    if (init.signal?.aborted) throw new FalError('cancelled', 'Cancelled.')
    throw new FalError(
      'network',
      navigator.onLine ? 'Could not reach fal.ai. Check your connection.' : 'You are offline.',
      undefined,
    )
  }
}

/**
 * Tests a key without spending credit: lists one model, which needs a valid
 * key when one is given (401 otherwise).
 */
export async function verifyKey(key: string, signal?: AbortSignal): Promise<void> {
  const response = await send(`${API}/v1/models?limit=1`, { headers: headers(key), signal })
  if (!response.ok) throw await toError(response)
}

export type QueueState =
  | { status: 'IN_QUEUE'; position?: number }
  /** `note`: what a service that says so is doing, e.g. "Step 2 of 4". */
  | { status: 'IN_PROGRESS'; note?: string }
  | { status: 'COMPLETED' }

interface Submitted {
  request_id: string
  status_url: string
  response_url: string
  cancel_url: string
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    // Already stopped (for example during the last status call): no wait.
    if (signal?.aborted) {
      reject(new FalError('cancelled', 'Cancelled.'))
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new FalError('cancelled', 'Cancelled.'))
      },
      { once: true },
    )
  })

export interface RunOptions {
  key: string
  signal?: AbortSignal
  onState?: (state: QueueState) => void
  /** Poll interval in ms. */
  interval?: number
}

/**
 * Runs a model through fal's queue: submit, poll the status, fetch the
 * result. Aborting the signal cancels the request on fal's side too.
 */
export async function runQueued<T>(
  model: string,
  input: unknown,
  { key, signal, onState, interval = 1000 }: RunOptions,
): Promise<T> {
  const submitted = await send(`${QUEUE}/${model}`, {
    method: 'POST',
    headers: headers(key, true),
    body: JSON.stringify(input),
    signal,
  })
  if (!submitted.ok) throw await toError(submitted)
  // Use the URLs fal returns rather than building them.
  const job = (await submitted.json()) as Submitted

  const cancel = () => {
    void fetch(job.cancel_url, { method: 'PUT', headers: headers(key) }).catch(() => undefined)
  }
  signal?.addEventListener('abort', cancel, { once: true })

  try {
    for (;;) {
      const response = await send(job.status_url, { headers: headers(key), signal })
      if (!response.ok) throw await toError(response)
      const state = (await response.json()) as { status: string; queue_position?: number }
      if (state.status === 'COMPLETED') {
        onState?.({ status: 'COMPLETED' })
        break
      }
      onState?.(
        state.status === 'IN_QUEUE'
          ? { status: 'IN_QUEUE', position: state.queue_position }
          : { status: 'IN_PROGRESS' },
      )
      await sleep(interval, signal)
    }

    const result = await send(job.response_url, { headers: headers(key), signal })
    if (!result.ok) throw await toError(result)
    return (await result.json()) as T
  } finally {
    signal?.removeEventListener('abort', cancel)
  }
}

/** Downloads a file fal produced (a fal.media URL or a data URI) as a Blob. */
export async function fetchMedia(url: string, signal?: AbortSignal): Promise<Blob> {
  const response = await send(url, { signal, mode: 'cors' })
  if (!response.ok)
    throw new FalError('server', `Could not download the image (${response.status}).`)
  return response.blob()
}

export interface Balance {
  amount: number
  currency: string
}

/**
 * The account's credit balance. Needs a key with the billing:usage:read
 * permission (fal's BILLING, READONLY or FULL presets): other keys get a
 * FalError of kind 'auth' with status 403.
 */
export async function getBalance(key: string, signal?: AbortSignal): Promise<Balance> {
  const response = await send(`${API}/v1/account/billing?expand=credits`, {
    headers: headers(key),
    signal,
  })
  if (!response.ok) throw await toError(response)
  const body = (await response.json()) as {
    credits?: { current_balance?: number | string; currency?: string }
  }
  const amount = Number(body.credits?.current_balance)
  if (!Number.isFinite(amount)) throw new FalError('server', 'fal.ai returned no balance.')
  return { amount, currency: body.credits?.currency ?? 'USD' }
}

export interface Estimate {
  /** USD for each request, in order; NaN when fal could not price one. */
  items: number[]
  /** The same before any discount (fal's list price), to tell a promotion. */
  list: number[]
  /** Priced at this account's own prices and discounts, not the list price. */
  account: boolean
}

interface EstimateItem {
  cost_total?: string | null
  cost_subtotal?: string | null
}

/**
 * What these requests would cost if they succeed, from fal's own estimator
 * (at most 20 a call). Free to call; advisory, not a price lock.
 */
export async function estimate(
  key: string,
  requests: { endpoint: string; input: unknown }[],
  signal?: AbortSignal,
): Promise<Estimate> {
  const response = await send(`${API}/v1/models/pricing/estimate?expand=account_pricing`, {
    method: 'POST',
    headers: headers(key, true),
    body: JSON.stringify({
      items: requests.map(({ endpoint, input }) => ({ endpoint_id: endpoint, input })),
    }),
    signal,
  })
  if (!response.ok) throw await toError(response)
  const body = (await response.json()) as { pricing?: string; items?: EstimateItem[] }
  const items = requests.map((_, i) => {
    const item = body.items?.[i]
    const value = item?.cost_total ?? item?.cost_subtotal
    return value == null ? Number.NaN : Number(value)
  })
  const list = requests.map((_, i) => {
    const value = body.items?.[i]?.cost_subtotal
    return value == null ? Number.NaN : Number(value)
  })
  return { items, list, account: body.pricing === 'account' }
}
