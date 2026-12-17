import { describe, expect, it } from 'vitest'
import { dHash, grayFromRgba, hammingDistance, markSimilar } from './dedupe'

const ramp = (shift = 0) => Array.from({ length: 72 }, (_, i) => ((i % 9) * 20 + shift) % 256)

describe('dHash', () => {
  it('is stable under uniform brightness changes', () => {
    expect(dHash(ramp())).toBe(dHash(ramp(10)))
  })

  it('differs for different pictures', () => {
    const reversed = ramp().map((v) => 255 - v)
    expect(hammingDistance(dHash(ramp()), dHash(reversed))).toBe(64)
  })
})

describe('markSimilar', () => {
  it('hides runs of near-identical frames but keeps the first', () => {
    const a = 0b1111n
    const nearA = 0b1110n
    const b = 0xffff_ffffn
    expect(markSimilar([a, nearA, a, b, null, b])).toEqual([false, true, true, false, false, false])
  })
})

describe('grayFromRgba', () => {
  it('weights channels by luma', () => {
    expect(grayFromRgba([255, 255, 255, 255, 0, 0, 0, 255])).toEqual([255, 0])
  })
})
