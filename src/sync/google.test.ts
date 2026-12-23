import { beforeEach, describe, expect, it, vi } from 'vitest'

const TOKEN_KEY = 'webmedia:sync-token'

/** The module reads the kept token when it loads: loaded afresh over this storage. */
async function load(kept: Record<string, string>) {
  const items = new Map(Object.entries(kept))
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  })
  vi.resetModules()
  return import('./google')
}

const token = (email?: string) =>
  JSON.stringify({ value: 'secret', expires: Date.now() + 3_600_000, ...(email ? { email } : {}) })

describe('the token and its account', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('says the account the token is for, not the saved one', async () => {
    const google = await load({
      [TOKEN_KEY]: token('a@example.com'),
      'webmedia:sync-account': 'b@example.com',
    })
    expect(google.savedAccount()).toBe('b@example.com')
    expect(google.tokenAccount()).toBe('a@example.com')
  })

  it('drops a token kept without its account', async () => {
    const google = await load({ [TOKEN_KEY]: token() })
    expect(google.hasToken()).toBe(false)
    expect(() => google.tokenAccount()).toThrow(google.NeedsSignIn)
  })

  it('refuses a token of another account than the pass started with', async () => {
    const google = await load({ [TOKEN_KEY]: token('b@example.com') })
    google.pinAccount('a@example.com')
    expect(() => google.accessToken()).toThrow(google.NeedsSignIn)
    google.pinAccount('b@example.com')
    expect(google.accessToken()).toBe('secret')
    google.pinAccount(null)
    expect(google.accessToken()).toBe('secret')
  })
})
