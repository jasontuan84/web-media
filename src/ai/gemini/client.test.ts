import { describe, expect, it } from 'vitest'
import { hiddenOn } from '@/tools/image/ai/prompt/availability'
import {
  geminiInput,
  geminiSize,
  listPriceOn,
  maxImagesOn,
  models,
  modelsOn,
  referencesCost,
} from '@/tools/image/ai/prompt/options'
import { costOf, errorOf, toError } from './client'

const error = (code: number, message: string) => ({ error: { code, message } })

describe('Gemini API errors', () => {
  it('reads the error object, also from a list', () => {
    expect(errorOf(error(400, 'x'))?.message).toBe('x')
    expect(errorOf([error(403, 'y')])?.code).toBe(403)
    expect(errorOf({})).toBeUndefined()
  })

  it('tells a bad key, an empty credit and a free key apart', () => {
    expect(toError(400, error(400, 'API key not valid. Please pass a valid API key.')).kind).toBe(
      'auth',
    )
    expect(toError(402, error(402, 'Payment required')).kind).toBe('balance')
    const free = toError(
      429,
      error(429, 'Quota exceeded for metric generate_content_free_tier_requests, limit: 0'),
    )
    expect(free.kind).toBe('balance')
    expect(free.message).toContain('paid')
    expect(toError(429, error(429, 'Resource has been exhausted')).kind).toBe('server')
    expect(toError(400, error(400, 'User location is not supported')).message).toContain('location')
    expect(toError(404, error(404, 'models/x is not found')).kind).toBe('input')
    expect(toError(500, {}).kind).toBe('server')
  })
})

describe('Gemini API cost', () => {
  const rates = { input: 1.5e-6, text: 7.5e-6, image: 30e-6 }

  it('is the tokens Google counted at its list rates', () => {
    const cost = costOf(
      {
        promptTokenCount: 1000,
        candidatesTokenCount: 1700,
        thoughtsTokenCount: 800,
        candidatesTokensDetails: [{ modality: 'IMAGE', tokenCount: 1680 }],
      },
      rates,
    )
    // 1,000 in, 1,680 image out, 20 text and 800 thinking out.
    expect(cost).toBeCloseTo(1000 * 1.5e-6 + 1680 * 30e-6 + 820 * 7.5e-6, 10)
  })

  it('is unknown without a count', () => {
    expect(costOf(undefined, rates)).toBeUndefined()
    expect(costOf({}, rates)).toBeUndefined()
  })
})

describe('models on the Gemini API', () => {
  it('lists the Nano Banana family only', () => {
    const list = modelsOn('gemini')
    expect(list).toEqual([
      'nano-banana-3',
      'nano-banana-2.1',
      'nano-banana-pro',
      'nano-banana-2',
      'nano-banana-2-lite',
      'nano-banana',
    ])
    expect(list.every((model) => models[model].family === 'Nano Banana')).toBe(true)
    // The ones only Google runs are not offered on the other services.
    expect(modelsOn('fal')).not.toContain('nano-banana-2.1')
    expect(modelsOn('openrouter')).not.toContain('nano-banana-2-lite')
  })

  it('asks for the nearest ratio and the smallest resolution that covers the size', () => {
    const request = { prompt: 'p', width: 1280, height: 2048, format: 'png' as const }
    expect(geminiInput('nano-banana-3', request)).toMatchObject({
      model: 'gemini-nano-banana-3',
      aspectRatio: '2:3',
      imageSize: '2K',
      images: [],
    })
    // 1K only: nothing larger to ask for.
    expect(geminiInput('nano-banana-2-lite', request).imageSize).toBe('1K')
    // Takes no resolution at all.
    expect(geminiInput('nano-banana', request).imageSize).toBeUndefined()
    const remote = models['nano-banana-pro'].gemini
    expect(remote && geminiSize(remote, 1024, 1024)).toBe('1K')
    const many = Array.from({ length: 6 }, (_, i) => `data:image/png;base64,${i}`)
    expect(geminiInput('nano-banana', { ...request, imageUrls: many }).images).toHaveLength(3)
    expect(maxImagesOn('gemini', 'nano-banana-3')).toBe(14)
  })

  it('prices an image by Google’s tokens', () => {
    const k1 = { width: 1024, height: 1024 }
    const k2 = { width: 2048, height: 2048 }
    // Google's own figures for the image alone, before rounding: $0.134 and $0.039.
    expect(listPriceOn('gemini', 'nano-banana-pro', k2)).toBeCloseTo(1120 * 120e-6 + 600 * 2e-6, 6)
    expect(listPriceOn('gemini', 'nano-banana', k1)).toBeCloseTo(0.0387 + 600 * 0.3e-6, 6)
    // Nano Banana 3 at 2K: $0.0504 for the image, plus thinking and the prompt.
    const nano3 = listPriceOn('gemini', 'nano-banana-3', k2)
    expect(nano3).toBeGreaterThan(0.0504)
    expect(nano3).toBeLessThan(0.07)
    // A reference image is a fixed number of input tokens.
    expect(referencesCost('nano-banana-pro', [k1, k2], 'gemini')).toBeCloseTo(2 * 560 * 2e-6, 10)
  })

  it('leaves out a model the key cannot call', () => {
    expect(hiddenOn('gemini', {})).toEqual({})
    expect(
      hiddenOn('gemini', {
        geminiIds: ['gemini-nano-banana-3', 'gemini-3-pro-image', 'gemini-3.8-flash'],
      }),
    ).toEqual({
      'nano-banana-2.1': 'retired',
      'nano-banana-2': 'retired',
      'nano-banana-2-lite': 'retired',
      'nano-banana': 'retired',
    })
  })
})
