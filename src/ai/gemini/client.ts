import { AiError } from '../errors'

/**
 * A small client for the Gemini API (a Google AI Studio key), called straight
 * from the browser: there is no WebMedia server in between, so the key goes
 * only to generativelanguage.googleapis.com, which sends CORS headers.
 *
 * Images and vision both go through `generateContent`. Google's newer
 * Interactions API asks for an `Api-Revision` header its CORS policy does not
 * let a browser send, and `generateContent` stays fully supported. It is
 * stateless: nothing of a request is kept as a stored interaction.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta'

const headers = (key: string, json = false): HeadersInit => ({
  'x-goog-api-key': key,
  ...(json ? { 'Content-Type': 'application/json' } : {}),
})

interface ErrorBody {
  error?: { code?: number; message?: string; status?: string }
}

/** Google's error object; a list endpoint can wrap it in an array. */
export function errorOf(body: unknown): ErrorBody['error'] | undefined {
  const value = Array.isArray(body) ? body[0] : body
  if (!value || typeof value !== 'object') return undefined
  const error = (value as ErrorBody).error
  return error && typeof error === 'object' ? error : undefined
}

/** Turns a Gemini API error into an AiError with a message a person can act on. */
export function toError(status: number, body: unknown): AiError {
  const error = errorOf(body)
  const code = Number(error?.code) || status
  const detail = typeof error?.message === 'string' ? error.message : ''
  if (/api key not valid|api_key_invalid|api key expired/i.test(detail) || code === 401)
    return new AiError('auth', 'Google rejected the API key. Check it in Settings.', code)
  if (/location is not supported/i.test(detail))
    return new AiError(
      'input',
      'The Gemini API is not available from your location. Run on another service.',
      code,
    )
  // Prepaid credit used up: every key of the billing account stops.
  if (code === 402)
    return new AiError(
      'balance',
      'Your Gemini API credit is used up. Add credit at aistudio.google.com/billing.',
      code,
    )
  if (code === 429) {
    // Image models have no free tier: their free quota is zero.
    if (/free[_ ]tier|limit: 0\b|billing/i.test(detail))
      return new AiError(
        'balance',
        'This model needs a paid Gemini API project: the free tier does not include it. Set up billing at aistudio.google.com/billing (a prepaid credit, usually from $5), then try again.',
        code,
      )
    return new AiError(
      'server',
      'Gemini is rate limiting this key (requests a minute or a day). Try again shortly.',
      code,
    )
  }
  if (code === 403)
    return new AiError(
      'auth',
      detail || 'Google refused this key for the Gemini API. Check it in Settings.',
      code,
    )
  if (code === 404)
    return new AiError('input', detail || 'Gemini does not offer this model to this key.', code)
  if (code === 400)
    return new AiError('input', detail || 'Gemini did not accept the request.', code)
  return new AiError('server', detail || `Gemini answered with error ${code}.`, code)
}

async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init)
  } catch {
    if (init.signal?.aborted) throw new AiError('cancelled', 'Cancelled.')
    throw new AiError(
      'network',
      navigator.onLine ? 'Could not reach Google. Check your connection.' : 'You are offline.',
    )
  }
}

async function json<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => undefined)) as T | undefined
  if (!response.ok || errorOf(body)) throw toError(response.status, body)
  if (body === undefined) throw new AiError('server', 'Gemini sent an unreadable answer.')
  return body
}

interface ModelList {
  models?: { name?: string; supportedGenerationMethods?: string[] }[]
  nextPageToken?: string
}

/** Tests a key without spending anything: lists one model (an invalid key is refused). */
export async function verifyKey(key: string, signal?: AbortSignal): Promise<void> {
  await json<ModelList>(await send(`${API}/models?pageSize=1`, { headers: headers(key), signal }))
}

/** The ids of the models this key can call, e.g. "gemini-nano-banana-3". Free to read. */
export async function listModels(key: string, signal?: AbortSignal): Promise<string[]> {
  const ids: string[] = []
  let page: string | undefined
  // A few pages at most: the list is some dozens of models.
  for (let i = 0; i < 5; i++) {
    const query = `pageSize=1000${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`
    const body = await json<ModelList>(
      await send(`${API}/models?${query}`, { headers: headers(key), signal }),
    )
    for (const model of body.models ?? [])
      if (typeof model.name === 'string') ids.push(model.name.replace(/^models\//, ''))
    page = body.nextPageToken
    if (!page) break
  }
  return ids
}

/** Google reports no balance through the API: it is on AI Studio's Billing page only. */
export async function getBalance(): Promise<never> {
  throw new AiError('auth', 'Google does not report a balance through the API.', 403)
}

interface Part {
  text?: string
  thought?: boolean
  inlineData?: { mimeType?: string; data?: string }
  inline_data?: { mime_type?: string; data?: string }
}

interface TokenDetail {
  modality?: string
  tokenCount?: number
}

export interface Usage {
  promptTokenCount?: number
  candidatesTokenCount?: number
  thoughtsTokenCount?: number
  candidatesTokensDetails?: TokenDetail[]
}

interface GenerateResponse {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[]
  promptFeedback?: { blockReason?: string }
  usageMetadata?: Usage
}

/** USD per token, as Google's price list gives them per million. */
export interface TokenRates {
  /** Text, image and video going in. */
  input: number
  /** Text and thinking coming out. */
  text: number
  /** Image coming out. */
  image: number
}

/** What a request cost, from the tokens Google counted and its list rates. */
export function costOf(usage: Usage | undefined, rates: TokenRates): number | undefined {
  if (!usage || typeof usage.candidatesTokenCount !== 'number') return undefined
  const out = usage.candidatesTokenCount
  const detail = usage.candidatesTokensDetails?.find((d) => d.modality === 'IMAGE')
  // Without the split, an image answer is all image tokens but a few words.
  const image = Math.min(out, detail?.tokenCount ?? out)
  const text = out - image + (usage.thoughtsTokenCount ?? 0)
  return (usage.promptTokenCount ?? 0) * rates.input + text * rates.text + image * rates.image
}

/** A data URI split for the API; anything else is downloaded first. */
async function inline(image: string, signal?: AbortSignal) {
  const match = /^data:([^;,]+);base64,(.*)$/s.exec(image)
  if (match) return { mimeType: match[1], data: match[2] }
  const response = await send(image, { signal, mode: 'cors' })
  if (!response.ok) throw new AiError('input', `Could not read an image (${response.status}).`)
  const blob = await response.blob()
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { mimeType: blob.type || 'image/png', data: btoa(binary) }
}

async function parts(prompt: string, images: string[], signal?: AbortSignal) {
  const media = await Promise.all(images.map((image) => inline(image, signal)))
  return [{ text: prompt }, ...media.map((inlineData) => ({ inlineData }))]
}

/** Why an answer holds nothing usable, in words a person can act on. */
function refusal(result: GenerateResponse): AiError | undefined {
  const blocked = result.promptFeedback?.blockReason
  if (blocked)
    return new AiError(
      'input',
      `Gemini blocked the request (${blocked}). Change the prompt or the images.`,
    )
  const reason = result.candidates?.[0]?.finishReason
  if (reason && !['STOP', 'MAX_TOKENS'].includes(reason))
    return new AiError(
      'input',
      `Gemini stopped without a result (${reason}). Change the prompt or the images.`,
    )
  return undefined
}

export interface ImageRequestBody {
  /** Gemini's model id, e.g. "gemini-nano-banana-3". */
  model: string
  prompt: string
  /** Reference images: data URIs or URLs. */
  images?: string[]
  aspectRatio: string
  /** "1K", "2K" or "4K", for the models that take one. */
  imageSize?: string
  /** "MINIMAL", "MEDIUM" or "HIGH", for the models that think. */
  thinkingLevel?: string
}

export interface ImageResult {
  blob: Blob
  /** What the request cost in USD, worked out from the tokens Google counted. */
  cost?: number
}

/**
 * Makes one image: a single request that stays open until the image is ready
 * (minutes at 4K). Aborting stops waiting; there is no cancel call, so a
 * request already running may still be billed. A failed or blocked request is
 * not billed.
 */
export async function generateImage(
  key: string,
  request: ImageRequestBody,
  rates: TokenRates,
  signal?: AbortSignal,
): Promise<ImageResult> {
  const response = await send(`${API}/models/${request.model}:generateContent`, {
    method: 'POST',
    headers: headers(key, true),
    body: JSON.stringify({
      contents: [
        { role: 'user', parts: await parts(request.prompt, request.images ?? [], signal) },
      ],
      generationConfig: {
        responseModalities: ['IMAGE'],
        imageConfig: {
          aspectRatio: request.aspectRatio,
          ...(request.imageSize ? { imageSize: request.imageSize } : {}),
        },
        ...(request.thinkingLevel
          ? { thinkingConfig: { thinkingLevel: request.thinkingLevel } }
          : {}),
      },
    }),
    signal,
  })
  const result = await json<GenerateResponse>(response)
  // The last image that is not a thought: thinking models draw drafts first.
  const image = (result.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => ({
      type: part.inlineData?.mimeType ?? part.inline_data?.mime_type,
      data: part.inlineData?.data ?? part.inline_data?.data,
    }))
    .filter((part) => part.data)
    .pop()
  if (!image?.data) throw refusal(result) ?? new AiError('server', 'Gemini returned no image.')
  const data = await send(`data:${image.type ?? 'image/png'};base64,${image.data}`, { signal })
  return { blob: await data.blob(), cost: costOf(result.usageMetadata, rates) }
}

/** Asks a vision model about images (data URIs or URLs) and returns its words. */
export async function describe(
  key: string,
  request: {
    /** Gemini's model id, e.g. "gemini-3.8-flash". */
    model: string
    prompt: string
    images: string[]
    temperature?: number
    maxTokens?: number
  },
  signal?: AbortSignal,
): Promise<string> {
  const response = await send(`${API}/models/${request.model}:generateContent`, {
    method: 'POST',
    headers: headers(key, true),
    body: JSON.stringify({
      contents: [{ role: 'user', parts: await parts(request.prompt, request.images, signal) }],
      generationConfig: {
        ...(request.temperature === undefined ? {} : { temperature: request.temperature }),
        ...(request.maxTokens === undefined ? {} : { maxOutputTokens: request.maxTokens }),
      },
    }),
    signal,
  })
  const result = await json<GenerateResponse>(response)
  const text = (result.candidates?.[0]?.content?.parts ?? [])
    .filter((part) => !part.thought && typeof part.text === 'string')
    .map((part) => part.text)
    .join('')
  if (!text) {
    const error = refusal(result)
    if (error) throw error
  }
  return text
}
