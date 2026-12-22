import { describe, expect, it } from 'vitest'
import {
  bodyProportions,
  DEFAULT_AGE,
  DEFAULT_HEIGHTS,
  heightForGender,
  parseHeight,
  proportionsPrompt,
} from './body'

describe('parse height', () => {
  it('reads centimetres, metres, Vietnamese 1m75 and feet', () => {
    expect(parseHeight('cao 175cm')?.cm).toBe(175)
    expect(parseHeight('height 168 cm, smiling')?.cm).toBe(168)
    expect(parseHeight('cô gái cao 1m75')?.cm).toBe(175)
    expect(parseHeight('1m7')?.cm).toBe(170)
    expect(parseHeight('1.82m tall')?.cm).toBe(182)
    expect(parseHeight('1,6 m')?.cm).toBe(160)
    expect(parseHeight('5\'9" woman')?.cm).toBe(175)
    expect(parseHeight('6 ft')?.cm).toBe(183)
  })

  it('ignores what is not a body height', () => {
    expect(parseHeight('golden hour light')).toBeUndefined()
    expect(parseHeight('a 50 cm bag')).toBeUndefined()
    expect(parseHeight('999 cm')).toBeUndefined()
  })

  it('reads the gender only when the details say it', () => {
    expect(parseHeight('nữ, 175cm')?.gender).toBe('female')
    expect(parseHeight('a woman, 175cm')?.gender).toBe('female')
    expect(parseHeight('man 180cm')?.gender).toBe('male')
    expect(parseHeight('175cm')?.gender).toBeUndefined()
  })
})

describe('body proportions', () => {
  it('gives a tall woman about 8 heads and long, not stretched, legs', () => {
    const p = bodyProportions(175, 'female')
    expect(p.heads).toBeGreaterThanOrEqual(7.75)
    expect(p.heads).toBeLessThanOrEqual(8.25)
    expect(p.legShare).toBeGreaterThan(0.47)
    expect(p.legShare).toBeLessThanOrEqual(0.5)
    expect(p.headCm).toBeCloseTo(175 / p.heads, 1)
  })

  it('stays within a real human build at the extremes', () => {
    for (const cm of [130, 150, 200, 215]) {
      const p = bodyProportions(cm, 'male')
      expect(p.heads).toBeGreaterThanOrEqual(7)
      expect(p.heads).toBeLessThanOrEqual(8.25)
      expect(p.legShare).toBeGreaterThanOrEqual(0.45)
      expect(p.legShare).toBeLessThanOrEqual(0.5)
    }
  })

  it('puts the landmarks in order, from the chin down to the soles', () => {
    const p = bodyProportions(175, 'female')
    const at = p.landmarks.map((l) => l.heads)
    expect(at).toEqual([...at].sort((a, b) => a - b))
    expect(at[0]).toBe(1)
    expect(at[at.length - 1]).toBeLessThan(p.heads)
    // The crotch sits where the legs begin.
    const crotch = p.landmarks.find((l) => l.name === 'crotch')?.heads ?? 0
    expect(crotch).toBeCloseTo(p.heads * (1 - p.legShare), 1)
  })

  it('writes proportions and limits, never a studio shot', () => {
    const text = proportionsPrompt({ cm: 175, gender: 'female' })
    expect(text).toContain('Head-to-body ratio')
    expect(text).toContain('ANATOMICAL CONSTRAINTS')
    expect(text).not.toMatch(/studio|background|front-facing/i)
  })
})

describe('default heights', () => {
  it('follow the gender only while untouched', () => {
    expect(DEFAULT_HEIGHTS).toEqual({ female: 175, male: 192 })
    expect(DEFAULT_AGE).toBe(24)
    expect(heightForGender(175, 'female', 'male')).toBe(192)
    expect(heightForGender(192, 'male', 'female')).toBe(175)
    expect(heightForGender(168, 'female', 'male')).toBe(168)
    expect(heightForGender(175, 'female', 'female')).toBe(175)
  })
})
