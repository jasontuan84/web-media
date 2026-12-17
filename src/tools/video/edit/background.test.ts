import { describe, expect, it } from 'vitest'
import {
  applyChroma,
  BLUE,
  defaultChroma,
  detectScreenColor,
  GREEN,
  hexToRgb,
  maskBlend,
  maskFramesFor,
  modelInputSize,
  type Rgb,
  rgbToHex,
} from './background'
import { uvAt } from './transform'

describe('colors', () => {
  it('round-trips hex', () => {
    expect(hexToRgb('#00b140')).toEqual([0, 177, 64])
    expect(rgbToHex([0, 177, 64])).toBe('#00b140')
    expect(rgbToHex([300, -4, 12.6])).toBe('#ff000d')
  })
})

describe('applyChroma', () => {
  it('removes the screen and keeps skin, clothes and hair', () => {
    expect(applyChroma([0, 177, 64], defaultChroma).alpha).toBe(0)
    // A slightly darker, unevenly lit patch of the same screen.
    expect(applyChroma([20, 150, 70], defaultChroma).alpha).toBeLessThan(0.05)
    for (const kept of [
      [220, 170, 140],
      [30, 60, 200],
      [40, 30, 25],
      [250, 250, 250],
    ] as Rgb[]) {
      expect(applyChroma(kept, defaultChroma).alpha).toBe(1)
    }
  })

  it('takes the green tint off edges by the spill amount', () => {
    const tinted: Rgb = [60, 120, 60]
    expect(applyChroma(tinted, { ...defaultChroma, spill: 0 }).rgb).toEqual(tinted)
    expect(applyChroma(tinted, { ...defaultChroma, spill: 0.5 }).rgb).toEqual([60, 90, 60])
    expect(applyChroma(tinted, { ...defaultChroma, spill: 1 }).rgb).toEqual([60, 60, 60])
  })

  it('keys a blue screen on its blue channel', () => {
    const key = { ...defaultChroma, color: BLUE }
    expect(applyChroma([0, 71, 187], key).alpha).toBe(0)
    expect(applyChroma([0, 177, 64], key).alpha).toBe(1)
    expect(applyChroma([60, 60, 120], { ...key, spill: 1 }).rgb).toEqual([60, 60, 60])
  })

  it('a wider similarity removes more', () => {
    const near: Rgb = [70, 160, 90]
    const narrow = applyChroma(near, { ...defaultChroma, similarity: 0.1 }).alpha
    const wide = applyChroma(near, { ...defaultChroma, similarity: 0.8 }).alpha
    expect(wide).toBeLessThan(narrow)
  })
})

describe('detectScreenColor', () => {
  const screen = (n: number, rgb: Rgb) => Array.from({ length: n }, () => rgb)

  it('finds a green screen even with the subject touching the border', () => {
    const border = [...screen(70, [10, 180, 70]), ...screen(30, [200, 160, 130])]
    expect(detectScreenColor(border)).toBe('#0ab446')
  })

  it('finds a blue screen', () => {
    expect(detectScreenColor(screen(50, [10, 60, 190]))).toBe('#0a3cbe')
  })

  it('says null when there is no screen', () => {
    expect(detectScreenColor(screen(100, [120, 120, 120]))).toBeNull()
    expect(
      detectScreenColor([...screen(10, [10, 180, 70]), ...screen(90, [200, 160, 130])]),
    ).toBeNull()
  })
})

describe('AI mask timing', () => {
  it('sizes model input to multiples of 32 on a 512 long side', () => {
    expect(modelInputSize(1920, 1080)).toEqual({ width: 512, height: 288 })
    expect(modelInputSize(1080, 1920)).toEqual({ width: 288, height: 512 })
    expect(modelInputSize(1000, 1000)).toEqual({ width: 512, height: 512 })
    expect(modelInputSize(4000, 100)).toEqual({ width: 512, height: 32 })
  })

  it('lists the mask frames a range needs, inside the media', () => {
    expect(maskFramesFor(1, 1.2, 10, 10)).toEqual([9, 10, 11, 12, 13])
    expect(maskFramesFor(0, 0.1, 10, 10)).toEqual([0, 1, 2])
    expect(maskFramesFor(9.8, 10, 10, 10)).toEqual([97, 98, 99])
  })

  it('blends between the two frames around a time', () => {
    expect(maskBlend(1.25, 100, 10)).toEqual({ a: 12, b: 13, mix: expect.closeTo(0.5) })
    expect(maskBlend(50, 100, 10)).toEqual({ a: 99, b: 99, mix: 0 })
    expect(maskBlend(-1, 100, 10)).toEqual({ a: 0, b: 1, mix: 0 })
  })
})

it('green is the default key', () => {
  expect(defaultChroma.color).toBe(GREEN)
})

describe('uvAt', () => {
  const box = { cx: 100, cy: 50, width: 200, height: 100, angle: 0 }
  it('maps frame points onto the picture', () => {
    expect(uvAt(box, 0, 0)).toEqual({ u: 0, v: 0 })
    expect(uvAt(box, 150, 75)).toEqual({ u: 0.75, v: 0.75 })
    expect(uvAt(box, 250, 75)).toBeNull()
  })
  it('follows rotation and flips', () => {
    const turned = { ...box, angle: Math.PI / 2 }
    // Rotated 90° clockwise: the picture's top edge now faces right.
    const r = uvAt(turned, 150, 50)
    expect(r?.u).toBeCloseTo(0.5)
    expect(r?.v).toBeCloseTo(0)
    expect(uvAt(box, 150, 75, { flipX: true, flipY: false })).toEqual({ u: 0.25, v: 0.75 })
  })
})
