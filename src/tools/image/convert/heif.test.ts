/// <reference types="node" />
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { codedSize, heicEncodeArgs } from './formats'
import { hvcC, muxHeif, nalType, parseHevcStill, readProfile, splitAnnexB } from './heif'

const nal = (type: number, ...payload: number[]) => Uint8Array.from([type << 1, 1, ...payload])

/** An SPS whose profile_tier_level reads Main profile, level 3.0. */
const sps = nal(33, 0x01, 0x01, 0x60, 0, 0, 0, 0x90, 0, 0, 0, 0, 0, 90, 0xa0)

describe('Annex B parsing', () => {
  it('splits on 3- and 4-byte start codes and drops trailing zeros', () => {
    const stream = Uint8Array.from([
      0, 0, 0, 1, 0x40, 1, 7, 0, 0, 1, 0x42, 1, 8, 9, 0, 0, 0, 1, 0x44, 1, 5,
    ])
    const units = splitAnnexB(stream)
    expect(units.map((u) => [...u])).toEqual([
      [0x40, 1, 7],
      [0x42, 1, 8, 9],
      [0x44, 1, 5],
    ])
    expect(units.map(nalType)).toEqual([32, 33, 34])
  })

  it('reads the profile after removing emulation prevention bytes', () => {
    const profile = readProfile(sps)
    expect(profile.profileByte).toBe(0x01) // Main
    expect([...profile.compatibility]).toEqual([0x60, 0, 0, 0])
    expect(profile.level).toBe(90)

    const escaped = nal(33, 0x01, 0x01, 0, 0, 3, 0, 0, 0x90, 0, 0, 3, 0, 0, 0, 90)
    expect(readProfile(escaped).level).toBe(90)
    expect([...readProfile(escaped).compatibility]).toEqual([0, 0, 0, 0])
  })

  it('sorts parameter sets from slices and skips SEI', () => {
    const start = [0, 0, 0, 1]
    const stream = Uint8Array.from([
      ...start,
      ...nal(32, 1),
      ...start,
      ...sps,
      ...start,
      ...nal(34, 2),
      ...start,
      ...nal(39, 3), // prefix SEI
      ...start,
      ...nal(19, 4, 5), // IDR slice
    ])
    const still = parseHevcStill(stream)
    expect(still.slices).toHaveLength(1)
    expect(nalType(still.slices[0])).toBe(19)
    expect(() => parseHevcStill(Uint8Array.from([...start, ...nal(19, 4)]))).toThrow()
  })
})

describe('muxHeif', () => {
  const still = { vps: nal(32, 1), sps, pps: nal(34, 2), slices: [nal(19, 4, 5, 6)] }
  const text = (data: Uint8Array) => String.fromCharCode(...data)

  it('writes ftyp, meta and mdat, with iloc pointing at the slice', () => {
    const file = muxHeif(still, {
      codedWidth: 64,
      codedHeight: 48,
      width: 64,
      height: 48,
      brand: 'heic',
    })
    expect(text(file.subarray(4, 12))).toBe('ftypheic')
    const s = text(file)
    for (const type of [
      'hdlr',
      'pict',
      'pitm',
      'iloc',
      'iinf',
      'infe',
      'hvc1',
      'hvcC',
      'ispe',
      'colr',
      'nclx',
      'pixi',
      'ipma',
      'mdat',
    ]) {
      expect(s).toContain(type)
    }
    expect(s).not.toContain('clap')
    // The slice sits at the end, after its 4-byte length.
    expect([...file.subarray(-9)]).toEqual([0, 0, 0, 5, 0x26, 1, 4, 5, 6])
    const iloc = s.indexOf('iloc') + 4
    const view = new DataView(file.buffer)
    const offset = view.getUint32(iloc + 4 + 2 + 2 + 2 + 2 + 2)
    expect(offset).toBe(file.length - 9)
  })

  it('adds a clean aperture when the coded picture was padded', () => {
    const file = muxHeif(still, {
      codedWidth: 642,
      codedHeight: 482,
      width: 641,
      height: 481,
      brand: 'mif1',
    })
    expect(text(file.subarray(4, 12))).toBe('ftypmif1')
    expect(text(file)).toContain('clap')
  })

  it('builds hvcC with the profile and the three parameter sets', () => {
    const record = hvcC(still)
    expect(text(record.subarray(4, 8))).toBe('hvcC')
    expect(record[8]).toBe(1) // configurationVersion
    expect(record[9]).toBe(0x01) // Main
    expect(record[20]).toBe(90) // level
    expect(record[30]).toBe(3) // numOfArrays
  })
})

function hasFfmpegX265() {
  try {
    return execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }).includes(
      'libx265',
    )
  } catch {
    return false
  }
}

/**
 * The full path with a native ffmpeg standing in for ffmpeg.wasm (same
 * arguments): encode, mux, then decode with libheif, as the converter reads
 * HEIC files.
 */
describe.skipIf(!hasFfmpegX265())('HEIC round trip', () => {
  it('decodes at the original odd size with the original colours', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'heif-'))
    try {
      const width = 97
      const height = 61
      const rgba = new Uint8Array(width * height * 4)
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const i = (y * width + x) * 4
          // Left half red, right half blue: flat areas survive compression.
          rgba.set(x < width / 2 ? [220, 40, 40, 255] : [40, 60, 220, 255], i)
        }
      }
      writeFileSync(join(dir, 'in.rgba'), rgba)
      const args = heicEncodeArgs(
        join(dir, 'in.rgba'),
        join(dir, 'out.hevc'),
        width,
        height,
        'high',
      )
      execFileSync('ffmpeg', ['-v', 'error', ...args.slice(1)])

      const coded = codedSize(width, height)
      const file = muxHeif(parseHevcStill(new Uint8Array(readFileSync(join(dir, 'out.hevc')))), {
        codedWidth: coded.width,
        codedHeight: coded.height,
        width,
        height,
        brand: 'heic',
      })

      const require = createRequire(import.meta.url)
      const libheif = require('libheif-js/wasm-bundle')
      const [image] = new libheif.HeifDecoder().decode(file)
      expect([image.get_width(), image.get_height()]).toEqual([width, height])
      const pixels: Uint8ClampedArray = await new Promise((resolve, reject) =>
        image.display(
          { data: new Uint8ClampedArray(width * height * 4), width, height },
          (out: { data: Uint8ClampedArray } | null) => (out ? resolve(out.data) : reject()),
        ),
      )
      const at = (x: number, y: number) => [
        ...pixels.subarray((y * width + x) * 4, (y * width + x) * 4 + 3),
      ]
      for (const [actual, expected] of [
        [at(10, 30), [220, 40, 40]],
        [at(85, 30), [40, 60, 220]],
      ]) {
        for (const [c, value] of actual.entries()) {
          expect(Math.abs(value - expected[c])).toBeLessThan(8)
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
