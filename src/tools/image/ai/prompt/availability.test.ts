import { beforeEach, describe, expect, it } from 'vitest'
import {
  availableOn,
  clearRegionBlocks,
  hiddenOn,
  isRegionError,
  markRegionBlocked,
  pickFrom,
} from './availability'
import { falRuns, parseOpenRouter } from './catalog'

describe('model availability', () => {
  beforeEach(() => clearRegionBlocks())

  it('reads fal.ai’s record of an endpoint', () => {
    const now = Date.parse('2026-12-24')
    expect(falRuns(undefined)).toBe(false)
    expect(falRuns({ metadata: { status: 'active' } }, now)).toBe(true)
    expect(falRuns({ metadata: { status: 'deprecated' } }, now)).toBe(false)
    expect(falRuns({ metadata: { status: 'active' }, retires_at: '2026-12-01' }, now)).toBe(false)
    expect(falRuns({ metadata: { status: 'active' }, retires_at: '2027-03-01' }, now)).toBe(true)
  })

  it('reads OpenRouter’s list: live models, prices and free ones', () => {
    const now = Date.parse('2026-12-24')
    const body = {
      data: [
        { id: 'a/live', name: 'Live', pricing: { image_output: '0.00003', prompt: '0.000001' } },
        { id: 'b/later', expiration_date: '2027-02-10', pricing: { image_output: '0.04' } },
        { id: 'c/gone', expiration_date: '2026-12-01', pricing: { image_output: '0.04' } },
        { id: 'd/promo:free', name: 'Promo', pricing: { image_output: '0.01' } },
        { id: 'e/zero', name: 'Zero', pricing: { image_output: '0', prompt: '0' } },
      ],
    }
    const parsed = parseOpenRouter(body, now)
    expect(parsed?.ids).toEqual(['a/live', 'b/later', 'd/promo:free', 'e/zero'])
    expect(parsed?.rates['a/live']).toBe(0.00003)
    expect(parsed?.free.map((m) => m.id)).toEqual(['d/promo:free', 'e/zero'])
    // An empty or unreadable list says nothing.
    expect(parseOpenRouter({ data: [] })).toBeNull()
    expect(parseOpenRouter(undefined)).toBeNull()
  })

  it('hides what the lists leave out', () => {
    expect(hiddenOn('fal', { fal: { at: 1, retired: ['turbo'] } })).toEqual({ turbo: 'retired' })
    const openrouter = {
      at: 1,
      ids: ['black-forest-labs/flux.2-pro', 'bytedance-seed/seedream-4.5', 'openai/gpt-image-2'],
      rates: {},
      free: [],
    }
    const hidden = hiddenOn('openrouter', {
      openrouter,
      accountIds: ['black-forest-labs/flux.2-pro', 'bytedance-seed/seedream-4.5'],
    })
    expect(hidden['nano-banana-3']).toBe('retired')
    expect(hidden['gpt-image-2']).toBe('account')
    expect(hidden.pro).toBeUndefined()
  })

  it('tells a region refusal from other errors', () => {
    expect(isRegionError(new Error('This model is not available in your region.'))).toBe(true)
    expect(isRegionError(new Error('Insufficient credits'))).toBe(false)
  })

  it('takes a refused maker’s models off the OpenRouter list only', () => {
    markRegionBlocked('nano-banana-3')
    const hidden = hiddenOn('openrouter')
    expect(hidden['nano-banana-3']).toBe('region')
    expect(hidden['nano-banana-pro']).toBe('region')
    expect(hidden['nano-banana']).toBe('region')
    expect(hidden.pro).toBeUndefined()
    expect(hidden['gpt-image-2']).toBeUndefined()
    expect(hiddenOn('fal')['nano-banana-3']).toBeUndefined()

    const available = availableOn('openrouter', hidden)
    expect(available).toEqual(['pro', 'seedream', 'gpt-image-2'])
    // The recommended model is gone: the first listed takes its place.
    expect(pickFrom(available, 'nano-banana-3')).toBe('pro')
    expect(pickFrom(available, 'seedream')).toBe('seedream')

    clearRegionBlocks()
    expect(hiddenOn('openrouter')['nano-banana-3']).toBeUndefined()
  })

  it('lists everything when everything would be hidden', () => {
    const all = availableOn('openrouter', {})
    const hidden = Object.fromEntries(all.map((model) => [model, 'region' as const]))
    expect(availableOn('openrouter', hidden)).toEqual(all)
  })
})
