import { AiError } from '../errors'

/**
 * A small client for OpenRouter, called straight from the browser: there is
 * no WebMedia server in between, so the key goes only to openrouter.ai, which
 * sends CORS headers on its API.
 */

const API = 'https://openrouter.ai/api/v1'

const headers = (key: string, json = false): HeadersInit => ({
  Authorization: `Bearer ${key}`,
  // Keeps the app out of OpenRouter's public app list.
  'X-OpenRouter-App-Visibility': 'hidden',
  ...(json ? { 'Content-Type': 'application/json' } : {}),
})

interface ErrorBody {
  error?: { code?: number | string; message?: string; metadata?: Record<string, unknown> }
}

/** OpenRouter's error object, which can also arrive in a 200 response. */
export function errorOf(body: unknown): ErrorBody['error'] | undefined {
  if (!body || typeof body !== 'object') return undefined
  const error = (body as ErrorBody).error
  return error && typeof error === 'object' ? error : undefined
}

/** Turns an OpenRouter error into an AiError with a message a person can act on. */
export function toError(status: number, body: unknown): AiError {
  const error = errorOf(body)
  const code = Number(error?.code) || status
  const detail = typeof error?.message === 'string' ? error.message : undefined
  if (code === 401)
    return new AiError('auth', 'OpenRouter rejected the API key. Check it in Settings.', code)
  if (code === 402)
    return new AiError(
      'balance',
      error?.metadata?.limit_source === 'openrouter_key_limit'
        ? 'This OpenRouter key has reached its spending limit. Raise it at openrouter.ai/settings/keys.'
        : 'Your OpenRouter account is out of credit. Top up at openrouter.ai/settings/credits.',
      code,
    )
  if (code === 403) {
    // Say who refused: a region or moderation block is the provider's, not the key's.
    const provider = error?.metadata?.provider_name
    const from =
      typeof provider === 'string' && provider
        ? ` (from ${provider}, via OpenRouter)`
        : ' (OpenRouter, error 403)'
    return new AiError('input', `${detail ?? 'OpenRouter blocked this request.'}${from}`, code)
  }
  if (code === 400 || code === 422)
    return new AiError('input', detail ?? 'OpenRouter did not accept the request.', code)
  if (code === 429)
    return new AiError('server', 'OpenRouter is rate limiting this key. Try again shortly.', code)
  return new AiError('server', detail ?? `OpenRouter answered with error ${code}.`, code)
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch {
    if (init.signal?.aborted) throw new AiError('cancelled', 'Cancelled.')
    throw new AiError(
      'network',
      navigator.onLine ? 'Could not reach OpenRouter. Check your connection.' : 'You are offline.',
    )
  }
}

async function json<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => undefined)) as T | undefined
  if (!response.ok || errorOf(body)) throw toError(response.status, body)
  if (body === undefined) throw new AiError('server', 'OpenRouter sent an unreadable answer.')
  return body
}

export interface KeyInfo {
  /** USD left under the key's own spending limit, or null when it has none. */
  limitRemaining: number | null
}

/** Tests a key without spending credit: reads the key's own record (401 when invalid). */
export async function verifyKey(key: string, signal?: AbortSignal): Promise<KeyInfo> {
  const response = await send(`${API}/key`, { headers: headers(key), signal })
  const body = await json<{ data?: { limit_remaining?: number | null } }>(response)
  const left = body.data?.limit_remaining
  return { limitRemaining: typeof left === 'number' ? left : null }
}

export interface Balance {
  amount: number
  currency: string
}

/**
 * The account's credit: bought minus used. Some accounts let only management
 * keys read it (403): then the key's own remaining limit is the balance, when
 * it has one, else the 403 is passed on.
 */
export async function getBalance(key: string, signal?: AbortSignal): Promise<Balance> {
  const response = await send(`${API}/credits`, { headers: headers(key), signal })
  if (response.status === 403) {
    const { limitRemaining } = await verifyKey(key, signal)
    if (limitRemaining !== null) return { amount: limitRemaining, currency: 'USD' }
    throw new AiError('auth', 'This key cannot read the balance.', 403)
  }
  const body = await json<{ data?: { total_credits?: number; total_usage?: number } }>(response)
  const amount = Number(body.data?.total_credits) - Number(body.data?.total_usage)
  if (!Number.isFinite(amount)) throw new AiError('server', 'OpenRouter returned no balance.')
  return { amount, currency: 'USD' }
}

export interface ImageResult {
  blob: Blob
  /** What the request cost in USD, when OpenRouter says. */
  cost?: number
}

interface ImageResponse {
  data?: { b64_json?: string; url?: string; media_type?: string }[]
  usage?: { cost?: number }
}

/**
 * Makes one image: a single request that stays open until the image is
 * ready. Aborting stops waiting; OpenRouter has no cancel call, so a request
 * already running may still be billed.
 */
export async function generateImage(
  key: string,
  body: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<ImageResult> {
  const response = await send(`${API}/images`, {
    method: 'POST',
    headers: headers(key, true),
    body: JSON.stringify(body),
    signal,
  })
  const result = await json<ImageResponse>(response)
  const image = result.data?.[0]
  const cost = typeof result.usage?.cost === 'number' ? result.usage.cost : undefined
  if (image?.b64_json) {
    const type = image.media_type ?? 'image/png'
    const data = await send(`data:${type};base64,${image.b64_json}`, { signal })
    return { blob: await data.blob(), cost }
  }
  if (image?.url) {
    const media = await send(image.url, { signal, mode: 'cors' })
    if (!media.ok) throw new AiError('server', `Could not download the image (${media.status}).`)
    return { blob: await media.blob(), cost }
  }
  throw new AiError('server', 'OpenRouter returned no image.')
}

/** Asks a vision model about images (data URIs or URLs) and returns its words. */
export async function describe(
  key: string,
  request: {
    model: string
    prompt: string
    images: string[]
    temperature?: number
    maxTokens?: number
  },
  signal?: AbortSignal,
): Promise<string> {
  const response = await send(`${API}/chat/completions`, {
    method: 'POST',
    headers: headers(key, true),
    body: JSON.stringify({
      model: request.model,
      temperature: request.temperature,
      max_tokens: request.maxTokens,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: request.prompt },
            ...request.images.map((url) => ({ type: 'image_url', image_url: { url } })),
          ],
        },
      ],
    }),
    signal,
  })
  const body = await json<{ choices?: { message?: { content?: unknown } }[] }>(response)
  const content = body.choices?.[0]?.message?.content
  return typeof content === 'string' ? content : ''
}

const VERIFIER_KEY = 'webmedia:openrouter-pkce'

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

/** OpenRouter's sign-in takes only https and localhost pages back. */
export function canSignIn(): boolean {
  return (
    typeof location !== 'undefined' &&
    (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))
  )
}

/**
 * Starts OpenRouter's sign-in (OAuth PKCE): leaves for openrouter.ai, which
 * sends the browser back to `callbackUrl` with a one-time code.
 */
export async function startSignIn(callbackUrl: string) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))
  sessionStorage.setItem(VERIFIER_KEY, verifier)
  const url = new URL('https://openrouter.ai/auth')
  url.searchParams.set('callback_url', callbackUrl)
  url.searchParams.set('code_challenge', base64url(new Uint8Array(digest)))
  url.searchParams.set('code_challenge_method', 'S256')
  location.assign(url)
}

/** Whether a sign-in started in this tab is waiting for its code. */
export function signInPending(): boolean {
  return sessionStorage.getItem(VERIFIER_KEY) !== null
}

/** Trades the one-time code for an API key made for this app. */
export async function finishSignIn(code: string, signal?: AbortSignal): Promise<string> {
  const verifier = sessionStorage.getItem(VERIFIER_KEY)
  sessionStorage.removeItem(VERIFIER_KEY)
  if (!verifier) throw new AiError('auth', 'The sign-in was started in another tab. Try again.')
  const response = await send(`${API}/auth/keys`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
    signal,
  })
  if (response.status === 403)
    throw new AiError('auth', 'The sign-in expired before it finished. Try again.', 403)
  const body = await json<{ key?: string }>(response)
  if (!body.key) throw new AiError('server', 'OpenRouter returned no key.')
  return body.key
}
