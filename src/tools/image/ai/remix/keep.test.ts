import { describe, expect, it } from 'vitest'
import {
  blendThroughMask,
  boxBlur,
  clothesSpecks,
  itemsShown,
  labelsFromLogits,
  maskSize,
  outfitMask,
  PARTS,
  toParseInput,
} from './keep'

describe('labels from logits', () => {
  it('takes the highest class and scales up to the asked size', () => {
    // 2 classes, 1×2 logits: left pixel class 0, right pixel class 1.
    const logits = new Float32Array([5, 0, 0, 5])
    expect([...labelsFromLogits(logits, 2, 1, 2, 4, 1)]).toEqual([0, 0, 1, 1])
    expect([...labelsFromLogits(logits, 2, 1, 2, 2, 2)]).toEqual([0, 1, 0, 1])
  })
})

describe('parse input', () => {
  it('is planar and ImageNet-normalised', () => {
    const rgba = new Uint8ClampedArray([255, 0, 128, 255])
    const input = toParseInput(rgba, 1)
    expect(input[0]).toBeCloseTo((1 - 0.485) / 0.229)
    expect(input[1]).toBeCloseTo((0 - 0.456) / 0.224)
    expect(input[2]).toBeCloseTo((128 / 255 - 0.406) / 0.225)
  })
})

describe('mask size', () => {
  it('caps the longest side and keeps the shape', () => {
    expect(maskSize(4000, 3000)).toEqual({ width: 1024, height: 768 })
    expect(maskSize(600, 800)).toEqual({ width: 600, height: 800 })
  })
})

describe('box blur', () => {
  it('keeps a flat mask flat and spreads an edge', () => {
    const flat = new Float32Array(25).fill(1)
    expect([...boxBlur(flat, 5, 5, 1)].every((v) => Math.abs(v - 1) < 1e-6)).toBe(true)
    const edge = new Float32Array([0, 0, 1, 1])
    const out = boxBlur(edge, 4, 1, 1)
    expect(out[1]).toBeCloseTo(1 / 3)
    expect(out[2]).toBeCloseTo(2 / 3)
  })
})

describe('outfit mask', () => {
  const size = 60
  const fill = (rows: [number, number, number][]) => {
    const labels = new Uint8Array(size * size)
    for (const [from, to, part] of rows) labels.fill(part, from * size, to * size)
    return labels
  }

  it('shows the result on old and new clothes, keeps the face and background', () => {
    // Template: face on rows 0-20, a dress on rows 20-40. Result: a top on rows 15-35.
    const template = fill([
      [0, 20, PARTS.face],
      [20, 40, PARTS.dress],
    ])
    const result = fill([
      [0, 15, PARTS.face],
      [15, 35, PARTS.upperClothes],
    ])
    const mask = outfitMask(template, result, size, size)
    expect(mask).toBeDefined()
    const at = (row: number) => mask?.[row * size + size / 2] ?? Number.NaN
    expect(at(2)).toBe(0) // face: the template's
    expect(at(17)).toBeCloseTo(1) // new top over the old face
    expect(at(38)).toBeCloseTo(1) // old dress: the result's
    expect(at(55)).toBe(0) // background: the template's
  })

  it('keeps the whole result when it shows no clothes', () => {
    const template = fill([[20, 40, PARTS.dress]])
    const result = fill([[0, 20, PARTS.face]])
    expect(outfitMask(template, result, size, size)).toBeUndefined()
  })

  it('keeps the template’s shoes when the outfit photo shows none', () => {
    const template = fill([
      [10, 40, PARTS.dress],
      [50, 60, PARTS.leftShoe],
    ])
    const result = fill([
      [10, 40, PARTS.dress],
      [50, 60, PARTS.rightShoe],
    ])
    const at = (mask: Float32Array | undefined) => mask?.[55 * size + size / 2] ?? Number.NaN
    expect(at(outfitMask(template, result, size, size, new Set()))).toBe(0)
    expect(at(outfitMask(template, result, size, size, new Set([PARTS.leftShoe])))).toBeCloseTo(1)
  })
})

describe('clothes specks', () => {
  it('marks small patches apart from the outfit, like socks read as pants', () => {
    const width = 100
    const labels = new Uint8Array(width * 100)
    labels.fill(PARTS.dress, 0, 50 * width) // the dress: rows 0-49
    for (let y = 90; y < 94; y++) labels.fill(PARTS.pants, y * width + 10, y * width + 14) // a sock
    const specks = clothesSpecks(labels, width, 100)
    expect(specks[92 * width + 12]).toBe(1)
    expect(specks[10 * width + 50]).toBe(0)
  })
})

describe('items shown', () => {
  it('finds the items an outfit photo has; one shoe means a pair', () => {
    const labels = new Uint8Array(1000)
    labels.fill(PARTS.dress, 0, 500)
    labels.fill(PARTS.bag, 500, 600)
    labels.fill(PARTS.leftShoe, 600, 610)
    labels[700] = PARTS.hat // a stray pixel is not a hat
    const shown = itemsShown(labels)
    expect(shown.has(PARTS.bag)).toBe(true)
    expect(shown.has(PARTS.rightShoe)).toBe(true)
    expect(shown.has(PARTS.hat)).toBe(false)
    expect(shown.has(PARTS.dress)).toBe(false)
  })
})

describe('blend through mask', () => {
  it('takes the result where the mask is 1 and the template where it is 0', () => {
    const template = new Uint8ClampedArray([10, 10, 10, 255, 10, 10, 10, 255])
    const result = new Uint8ClampedArray([200, 200, 200, 255, 200, 200, 200, 255])
    const out = blendThroughMask(template, result, 2, 1, new Float32Array([0, 1]), 2, 1)
    expect([...out.slice(0, 3)]).toEqual([10, 10, 10])
    expect([...out.slice(4, 7)]).toEqual([200, 200, 200])
  })
})
