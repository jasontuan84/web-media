import { describe, expect, it } from 'vitest'
import {
  activeGroups,
  autoTone,
  bandWeights,
  changedGroups,
  cleanCurve,
  colorUniforms,
  curveTable,
  hslBands,
  isNeutralColor,
  LINEAR,
  nearestBand,
  neutralBasic,
  neutralColor,
  parseColor,
  percentile,
  resetGroup,
  sampleCurve,
  wheelOffset,
  whiteBalanceFrom,
} from './color'
import { animate, applyEdit, toggleKey } from './keyframes'
import { parseCube } from './lut'
import {
  ADJUSTMENT_SOURCE,
  addAdjustmentClip,
  addChannel,
  addTextClip,
  emptyProject,
  updateClip,
} from './project'
import { layersAt } from './scene'
import { computeScopes } from './scopes'
import { newTextData, textPresets } from './text'

describe('curves', () => {
  it('a linear curve maps every input to itself', () => {
    const s = sampleCurve(LINEAR, 11)
    for (let i = 0; i < 11; i++) expect(s[i]).toBeCloseTo(i / 10, 5)
  })

  it('passes through its points and never overshoots them', () => {
    const pts: [number, number][] = [
      [0, 0],
      [0.25, 0.1],
      [0.5, 0.5],
      [0.75, 0.9],
      [1, 1],
    ]
    const s = sampleCurve(pts, 257)
    expect(s[64]).toBeCloseTo(0.1, 2)
    expect(s[128]).toBeCloseTo(0.5, 2)
    expect(s[192]).toBeCloseTo(0.9, 2)
    // Monotone points give a monotone curve.
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeGreaterThanOrEqual(s[i - 1] - 1e-6)
  })

  it('is flat outside its end points', () => {
    const s = sampleCurve(
      [
        [0.2, 0.3],
        [0.8, 0.6],
      ],
      11,
    )
    expect(s[0]).toBeCloseTo(0.3)
    expect(s[1]).toBeCloseTo(0.3)
    expect(s[10]).toBeCloseTo(0.6)
  })

  it('cleans points: sorted, in range, no duplicates, at most 8', () => {
    const c = cleanCurve([
      [0.5, 2],
      [0, 0],
      [0.502, 0.4],
      [1.4, 1],
    ])
    expect(c).toEqual([
      [0, 0],
      [0.5, 1],
      [1, 1],
    ])
    const many = Array.from({ length: 12 }, (_, i) => [i / 11, i / 11] as [number, number])
    expect(cleanCurve(many)).toHaveLength(8)
  })

  it('packs the four curves into one RGBA table, luma in alpha', () => {
    const t = curveTable({
      ...neutralColor.curves,
      red: [
        [0, 1],
        [1, 0],
      ],
    })
    expect(t).toHaveLength(1024)
    expect(t[0]).toBeCloseTo(1)
    expect(t[255 * 4]).toBeCloseTo(0)
    expect(t[255 * 4 + 3]).toBeCloseTo(1)
  })
})

describe('HSL bands', () => {
  it('a band center belongs to that band only', () => {
    hslBands.forEach((b, i) => {
      const w = bandWeights(b.hue)
      expect(w[i]).toBeCloseTo(1)
      expect(w.reduce((a, x) => a + x, 0)).toBeCloseTo(1)
    })
  })

  it('a hue between two bands is shared by them', () => {
    const w = bandWeights(15)
    expect(w[0]).toBeCloseTo(0.5)
    expect(w[1]).toBeCloseTo(0.5)
    // Magenta wraps around to red.
    const m = bandWeights(330)
    expect(m[7]).toBeCloseTo(0.5)
    expect(m[0]).toBeCloseTo(0.5)
  })

  it('finds the nearest band', () => {
    expect(nearestBand(5)).toBe(0)
    expect(nearestBand(115)).toBe(3)
    expect(nearestBand(-20)).toBe(0)
    expect(nearestBand(-50)).toBe(7)
  })
})

describe('grade', () => {
  it('neutral changes nothing; switched off groups do not count', () => {
    expect(isNeutralColor(undefined)).toBe(true)
    expect(isNeutralColor(neutralColor)).toBe(true)
    const warm = { ...neutralColor, basic: { ...neutralBasic, temperature: 30 } }
    expect(changedGroups(warm)).toEqual(new Set(['color']))
    expect(isNeutralColor(warm)).toBe(false)
    expect(isNeutralColor({ ...warm, off: { color: true } })).toBe(true)
    expect(activeGroups({ ...warm, off: { light: true } })).toEqual(new Set(['color']))
  })

  it('resets one group and keeps the others', () => {
    const c = {
      ...neutralColor,
      basic: { ...neutralBasic, exposure: 1, saturation: 20 },
      hsl: neutralColor.hsl.map((b, i) => (i === 2 ? { ...b, s: 40 } : b)),
    }
    const r = resetGroup(c, 'light')
    expect(r.basic.exposure).toBe(0)
    expect(r.basic.saturation).toBe(20)
    expect(resetGroup(c, 'hsl').hsl[2].s).toBe(0)
  })

  it('scales sliders for the shader and leaves out what is off', () => {
    const c = {
      ...neutralColor,
      basic: { ...neutralBasic, exposure: 0.5, contrast: 50, vibrance: -20, grain: 40 },
    }
    const u = colorUniforms(c)
    expect(u.light).toEqual([0.5, 0.5, 0, 0])
    expect(u.color[2]).toBeCloseTo(-0.2)
    expect(u.detail[2]).toBeCloseTo(0.4)
    expect(u.curves).toBeNull()
    expect(u.hsl).toBeNull()
    expect(colorUniforms({ ...c, off: { light: true } }).light).toEqual([0, 0, 0, 0])
  })

  it('reads stored grades safely', () => {
    expect(parseColor(null)).toBeUndefined()
    const c = parseColor({
      basic: { exposure: 9, contrast: 'x', tint: -30 },
      curves: {
        red: [
          [0.5, 0.6],
          [0, 0],
        ],
      },
      wheels: { shadows: { x: 3, y: 4, luma: 500 } },
    })
    expect(c?.basic.exposure).toBe(4)
    expect(c?.basic.contrast).toBe(0)
    expect(c?.basic.tint).toBe(-30)
    expect(c?.curves.red[0]).toEqual([0, 0])
    expect(c?.wheels.shadows.x).toBeCloseTo(0.6)
    expect(c?.wheels.shadows.luma).toBe(100)
    expect(c?.hsl).toHaveLength(8)
  })

  it('a wheel pushes toward its hue and stays balanced', () => {
    const red = wheelOffset({ x: 1, y: 0, luma: 0 })
    expect(red[0]).toBeGreaterThan(0)
    expect(red[1]).toBeLessThan(0)
    expect(red[0] + red[1] + red[2]).toBeCloseTo(0)
    expect(wheelOffset({ x: 0, y: 0, luma: 0 })).toEqual([0, 0, 0])
  })
})

describe('white balance and auto', () => {
  it('a grey pick needs no change', () => {
    expect(whiteBalanceFrom([128, 128, 128])).toEqual({ temperature: 0, tint: 0 })
  })

  it('a warm pick cools, a green pick goes magenta', () => {
    expect(whiteBalanceFrom([200, 160, 120]).temperature).toBeLessThan(0)
    expect(whiteBalanceFrom([120, 160, 200]).temperature).toBeGreaterThan(0)
    expect(whiteBalanceFrom([130, 170, 130]).tint).toBeGreaterThan(0)
  })

  it('makes the picked color neutral through the shader gains', () => {
    const rgb: [number, number, number] = [210, 170, 140]
    const { temperature, tint } = whiteBalanceFrom(rgb)
    const t = temperature / 100
    const g = tint / 100
    const out = [rgb[0] * (1 + 0.25 * t), rgb[1] * (1 - 0.25 * g), rgb[2] * (1 - 0.25 * t)]
    expect(out[0]).toBeCloseTo(out[2], -1)
    expect(out[1]).toBeCloseTo((out[0] + out[2]) / 2, -1)
  })

  it('percentiles of a histogram', () => {
    const h = new Array(256).fill(0)
    h[10] = 50
    h[200] = 50
    expect(percentile(h, 0.25)).toBeCloseTo(10 / 255)
    expect(percentile(h, 0.75)).toBeCloseTo(200 / 255)
  })

  it('auto brightens a dark frame and leaves a balanced one nearly alone', () => {
    const dark = new Array(256).fill(0)
    for (let i = 5; i < 60; i++) dark[i] = 10
    expect(autoTone(neutralBasic, dark).exposure).toBeGreaterThan(0.5)
    const ok = new Array(256).fill(0)
    for (let i = 8; i < 248; i++) ok[i] = 10
    const a = autoTone(neutralBasic, ok)
    expect(Math.abs(a.exposure)).toBeLessThan(0.15)
    expect(Math.abs(a.whites)).toBeLessThan(10)
    expect(Math.abs(a.blacks)).toBeLessThan(10)
  })
})

describe('.cube LUTs', () => {
  const identity = (n: number) => {
    const lines = ['TITLE "Identity"', `LUT_3D_SIZE ${n}`]
    for (let b = 0; b < n; b++)
      for (let g = 0; g < n; g++)
        for (let r = 0; r < n; r++) lines.push(`${r / (n - 1)} ${g / (n - 1)} ${b / (n - 1)}`)
    return lines.join('\n')
  }

  it('reads a 3D table with red changing fastest', () => {
    const lut = parseCube(identity(2), 'file')
    expect(lut.name).toBe('Identity')
    expect(lut.size).toBe(2)
    expect(Array.from(lut.data.slice(0, 6))).toEqual([0, 0, 0, 1, 0, 0])
  })

  it('maps a custom domain to 0..1', () => {
    const lut = parseCube(
      `LUT_3D_SIZE 2\nDOMAIN_MIN 0 0 0\nDOMAIN_MAX 2 2 2\n${'2 0 1\n'.repeat(8)}`,
    )
    expect(Array.from(lut.data.slice(0, 3))).toEqual([1, 0, 0.5])
  })

  it('refuses what it cannot use', () => {
    expect(() => parseCube('LUT_1D_SIZE 16\n0 0 0')).toThrow(/1D/)
    expect(() => parseCube('LUT_3D_SIZE 2\n0 0 0')).toThrow(/Expected 8/)
    expect(() => parseCube('hello')).toThrow(/LUT_3D_SIZE/)
  })
})

describe('scopes', () => {
  it('counts channels, luma and clipped pixels', () => {
    // Two pixels: black and white.
    const px = new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255])
    const s = computeScopes(px, 2, 1)
    expect(s.r[0]).toBe(1)
    expect(s.r[255]).toBe(1)
    expect(s.luma[0]).toBe(1)
    expect(s.luma[255]).toBe(1)
    expect(s.clipLow).toBeCloseTo(0.5)
    expect(s.clipHigh).toBeCloseTo(0.5)
    expect(s.waveform.reduce((a, x) => a + x, 0)).toBe(2)
    expect(s.vector.reduce((a, x) => a + x, 0)).toBe(2)
  })
})

describe('adjustment layers and keyframes', () => {
  function setup() {
    const v = addChannel(emptyProject(), 'visual')
    let p = addTextClip(v.project, {
      channelId: v.channel.id,
      data: newTextData(textPresets[0]),
      at: 0,
      duration: 4,
    })
    const fx = addChannel(p, 'effect')
    p = addAdjustmentClip(fx.project, { channelId: fx.channel.id, at: 0, duration: 3 })
    const layer = p.clips.find((c) => c.sourceId === ADJUSTMENT_SOURCE)
    if (!layer) throw new Error('no adjustment layer')
    return { p, layerId: layer.id }
  }

  it('an adjustment layer draws nothing until it grades', () => {
    const { p } = setup()
    expect(layersAt(p, 1, () => undefined).some((l) => l.kind === 'adjust')).toBe(false)
  })

  it('a graded adjustment layer grades what is below, while it lasts', () => {
    const { p, layerId } = setup()
    const graded = updateClip(p, layerId, {
      color: { ...neutralColor, basic: { ...neutralBasic, saturation: -100 } },
    })
    const at1 = layersAt(graded, 1, () => undefined)
    expect(at1.map((l) => l.kind)).toEqual(['clip', 'adjust'])
    expect(layersAt(graded, 3.5, () => undefined).some((l) => l.kind === 'adjust')).toBe(false)
  })

  it('Basic values take keyframes like any other value', () => {
    const { p, layerId } = setup()
    const clip = p.clips.find((c) => c.id === layerId)
    if (!clip) throw new Error('missing')
    // A keyframe at 0 with exposure 0, then an edit at 2 s adds one with exposure 1.
    let c = toggleKey(clip, 'color.exposure', clip.offset)
    const edited = { ...c, color: { ...neutralColor, basic: { ...neutralBasic, exposure: 1 } } }
    c = applyEdit(c, edited, clip.offset + 2)
    expect(c.keys?.['color.exposure']).toHaveLength(2)
    expect(animate(c, clip.offset + 1).color?.basic.exposure).toBeCloseTo(0.5, 1)
    expect(animate(c, clip.offset + 2).color?.basic.exposure).toBeCloseTo(1)
  })
})
