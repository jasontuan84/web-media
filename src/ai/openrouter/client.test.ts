import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultServiceOf, toolServiceOf } from '../connections'
import { generateImage, getBalance, toError, verifyKey } from './client'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function mockFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const fn = vi.fn((url: string | URL | Request, init?: RequestInit) =>
    Promise.resolve(handler(String(url), init ?? {})),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => vi.unstubAllGlobals())

describe('OpenRouter client', () => {
  it('sends the key as a Bearer token to openrouter.ai only', async () => {
    const fetch = mockFetch(() => json({ data: { limit_remaining: 4.5 } }))
    expect(await verifyKey('sk-or-1')).toEqual({ limitRemaining: 4.5 })
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('https://openrouter.ai/api/v1/key')
    expect((init as RequestInit).headers).toMatchObject({ Authorization: 'Bearer sk-or-1' })
  })

  it('reads the balance as credits bought minus used', async () => {
    mockFetch(() => json({ data: { total_credits: 20, total_usage: 7.5 } }))
    expect(await getBalance('k')).toEqual({ amount: 12.5, currency: 'USD' })
  })

  it('falls back to the key’s own limit when credits are off limits', async () => {
    mockFetch((url) =>
      url.endsWith('/credits')
        ? json({ error: { code: 403, message: 'Only management keys' } }, 403)
        : json({ data: { limit_remaining: 3 } }),
    )
    expect(await getBalance('k')).toEqual({ amount: 3, currency: 'USD' })
  })

  it('passes the 403 on when the key has no limit either', async () => {
    mockFetch((url) =>
      url.endsWith('/credits') ? json({}, 403) : json({ data: { limit_remaining: null } }),
    )
    await expect(getBalance('k')).rejects.toMatchObject({ status: 403 })
  })

  it('treats an error body in a 200 answer as a failure', async () => {
    mockFetch(() => json({ error: { code: 402, message: 'Insufficient credits' } }))
    await expect(generateImage('k', { model: 'm', prompt: 'p' })).rejects.toMatchObject({
      kind: 'balance',
    })
  })

  it('maps error codes to kinds', () => {
    expect(toError(401, {}).kind).toBe('auth')
    expect(toError(402, {}).kind).toBe('balance')
    expect(toError(403, { error: { message: 'flagged' } })).toMatchObject({
      kind: 'input',
      message: 'flagged (OpenRouter, error 403)',
    })
    expect(toError(502, {}).kind).toBe('server')
  })
})

describe('the default service', () => {
  const key = { key: 'k', verifiedAt: 1 }
  const none = {
    fal: null,
    openrouter: null,
    gemini: null,
    local: null,
    preferred: null,
    picks: {},
  }

  it('is the picked one only while it is connected', () => {
    expect(defaultServiceOf(none)).toBeNull()
    expect(defaultServiceOf({ ...none, openrouter: key })).toBe('openrouter')
    expect(defaultServiceOf({ ...none, fal: key, openrouter: key })).toBe('fal')
    expect(defaultServiceOf({ ...none, fal: key, openrouter: key, preferred: 'openrouter' })).toBe(
      'openrouter',
    )
    expect(defaultServiceOf({ ...none, fal: key, preferred: 'openrouter' })).toBe('fal')
  })

  it('gives way to a tool’s own pick while that is connected', () => {
    const both = { ...none, fal: key, openrouter: key, picks: { remix: 'openrouter' as const } }
    expect(toolServiceOf(both, 'remix')).toBe('openrouter')
    expect(toolServiceOf(both, 'other')).toBe('fal')
    expect(toolServiceOf({ ...both, openrouter: null }, 'remix')).toBe('fal')
  })
})
