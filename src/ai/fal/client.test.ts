import { afterEach, describe, expect, it, vi } from 'vitest'
import { maskKey, parseConnection } from '../connections'
import { errorMessage, estimate, FalError, getBalance, runQueued, verifyKey } from './client'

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

describe('verifyKey', () => {
  it('sends the key as "Key …" to fal’s API only', async () => {
    const fetch = mockFetch(() => json({ models: [] }))
    await verifyKey('abc:123')
    const [url, init] = fetch.mock.calls[0]
    expect(String(url)).toBe('https://api.fal.ai/v1/models?limit=1')
    expect(new Headers(init?.headers).get('Authorization')).toBe('Key abc:123')
  })

  it('reports a rejected key', async () => {
    mockFetch(() => json({ error: { type: 'authorization_error', message: 'Invalid' } }, 401))
    await expect(verifyKey('bad')).rejects.toMatchObject({ kind: 'auth', status: 401 })
  })

  it('reports a network failure', async () => {
    vi.stubGlobal('navigator', { onLine: true })
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    await expect(verifyKey('k')).rejects.toMatchObject({ kind: 'network' })
  })
})

describe('runQueued', () => {
  it('submits, polls and fetches the result', async () => {
    let polls = 0
    const states: string[] = []
    mockFetch((url, init) => {
      if (url === 'https://queue.fal.run/fal-ai/flux-2/turbo') {
        expect(init.method).toBe('POST')
        expect(JSON.parse(String(init.body))).toEqual({ prompt: 'fox' })
        return json({
          request_id: 'r1',
          status_url: 'https://queue.fal.run/s',
          response_url: 'https://queue.fal.run/r',
          cancel_url: 'https://queue.fal.run/c',
        })
      }
      if (url === 'https://queue.fal.run/s') {
        polls++
        return json(
          polls === 1
            ? { status: 'IN_QUEUE', queue_position: 2 }
            : polls === 2
              ? { status: 'IN_PROGRESS' }
              : { status: 'COMPLETED' },
        )
      }
      if (url === 'https://queue.fal.run/r') return json({ images: [{ url: 'u' }], seed: 7 })
      throw new Error(`unexpected ${url}`)
    })
    const result = await runQueued<{ seed: number }>(
      'fal-ai/flux-2/turbo',
      { prompt: 'fox' },
      { key: 'k', interval: 1, onState: (s) => states.push(s.status) },
    )
    expect(result.seed).toBe(7)
    expect(states).toEqual(['IN_QUEUE', 'IN_PROGRESS', 'COMPLETED'])
  })

  it('cancels on fal’s side when aborted', async () => {
    const controller = new AbortController()
    const fetch = mockFetch((url) => {
      if (url.endsWith('/turbo'))
        return json({ request_id: 'r', status_url: 's', response_url: 'r', cancel_url: 'c' })
      if (url === 's') {
        controller.abort()
        return json({ status: 'IN_QUEUE' })
      }
      return json({})
    })
    await expect(
      runQueued('fal-ai/flux-2/turbo', {}, { key: 'k', signal: controller.signal, interval: 5 }),
    ).rejects.toMatchObject({ kind: 'cancelled' })
    expect(fetch.mock.calls.some(([url, init]) => url === 'c' && init?.method === 'PUT')).toBe(true)
  })

  it('passes on fal’s validation message', async () => {
    mockFetch(() =>
      json({ detail: [{ loc: ['body', 'image_size', 'width'], msg: 'must be ≤ 2048' }] }, 422),
    )
    const error = await runQueued('m', {}, { key: 'k' }).catch((e: FalError) => e)
    expect(error).toBeInstanceOf(FalError)
    expect(error).toMatchObject({ kind: 'input', message: 'image_size.width: must be ≤ 2048' })
  })

  it('names an empty balance', async () => {
    mockFetch(() => json({ detail: 'User is locked. Reason: Exhausted balance.' }, 403))
    await expect(runQueued('m', {}, { key: 'k' })).rejects.toMatchObject({ kind: 'balance' })
  })
})

describe('getBalance', () => {
  it('reads credits.current_balance', async () => {
    const fetch = mockFetch(() =>
      json({ username: 'me', credits: { current_balance: 24.5, currency: 'USD' } }),
    )
    await expect(getBalance('k')).resolves.toEqual({ amount: 24.5, currency: 'USD' })
    expect(String(fetch.mock.calls[0][0])).toBe(
      'https://api.fal.ai/v1/account/billing?expand=credits',
    )
  })

  it('tells a key without billing permission apart', async () => {
    mockFetch(() => json({ error: { type: 'authorization_error', message: 'Forbidden' } }, 403))
    await expect(getBalance('k')).rejects.toMatchObject({ status: 403 })
  })
})

describe('estimate', () => {
  it('prices each request at the account’s prices', async () => {
    const fetch = mockFetch(() =>
      json({
        pricing: 'account',
        cost_total: '0.03',
        items: [
          { index: 0, cost_total: '0.010000', cost_subtotal: '0.0125' },
          { index: 1, cost_total: null, cost_subtotal: '0.02' },
          { index: 2, error: { type: 'not_supported' } },
        ],
      }),
    )
    const result = await estimate('k', [
      { endpoint: 'a', input: { prompt: 'x' } },
      { endpoint: 'b', input: {} },
      { endpoint: 'c', input: {} },
    ])
    expect(result.account).toBe(true)
    expect(result.items.slice(0, 2)).toEqual([0.01, 0.02])
    expect(result.items[2]).toBeNaN()
    const body = JSON.parse(String(fetch.mock.calls[0][1]?.body))
    expect(body.items[0]).toEqual({ endpoint_id: 'a', input: { prompt: 'x' } })
  })
})

describe('errorMessage', () => {
  it('reads fal’s error shapes', () => {
    expect(errorMessage({ detail: 'Nope' })).toBe('Nope')
    expect(errorMessage({ error: { message: 'Bad key' } })).toBe('Bad key')
    expect(errorMessage('text')).toBeUndefined()
  })
})

describe('connection', () => {
  it('only accepts a saved, tested key', () => {
    expect(parseConnection(null)).toBeNull()
    expect(parseConnection('{oops')).toBeNull()
    expect(parseConnection(JSON.stringify({ key: 'k' }))).toBeNull()
    expect(parseConnection(JSON.stringify({ key: 'k', verifiedAt: 5 }))).toEqual({
      key: 'k',
      verifiedAt: 5,
    })
  })

  it('masks all but the last four characters', () => {
    expect(maskKey('abcd:1234567890')).toBe('••••••••7890')
  })
})
