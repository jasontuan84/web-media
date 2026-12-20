import { describe, expect, it } from 'vitest'
import { models } from '../prompt/options'
import { buildFlatLayPrompt, flatLayCost, flatLaySize } from './recipe'

describe('flatLaySize', () => {
  it('keeps the longest side and the shape, in multiples of 16', () => {
    expect(flatLaySize('2:3', '2k')).toMatchObject({ width: 1360, height: 2048, ratio: '2:3' })
    expect(flatLaySize('3:4', 'hd')).toMatchObject({ width: 1152, height: 1536 })
    expect(flatLaySize('1:1', '1k')).toMatchObject({ width: 1024, height: 1024 })
  })
})

describe('buildFlatLayPrompt', () => {
  it('asks for a grey flat lay with no person and no text', () => {
    const prompt = buildFlatLayPrompt()
    expect(prompt).toMatch(/flat lay/)
    expect(prompt).toMatch(/No person/)
    expect(prompt).toMatch(/light neutral grey/)
    expect(prompt).toMatch(/no text anywhere/i)
    expect(prompt).not.toMatch(/Also:/)
  })

  it('adds the details, trimmed', () => {
    expect(buildFlatLayPrompt('  leave out the bag ')).toMatch(/Also: leave out the bag\n/)
  })
})

describe('flatLayCost', () => {
  it('is the model price plus the photo sent, per megapixel', () => {
    const out = { width: 1360, height: 2048 }
    const photo = { width: 1000, height: 1000 }
    expect(flatLayCost('nano-banana-pro', out, photo)).toBe(models['nano-banana-pro'].price(out))
    expect(flatLayCost('dev', out, photo)).toBeCloseTo(models.dev.price(out) + 0.012)
  })
})
