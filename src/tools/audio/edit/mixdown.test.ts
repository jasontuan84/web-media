import { describe, expect, it, vi } from 'vitest'

vi.mock('@/wasm', () => ({ ffmpegEngine: {} }))
const {
  buildEncodeArgs,
  defaultExportSettings,
  estimateBytes,
  exportFileName,
  finishChannels,
  NORMALIZE_PEAK,
  needsEncoder,
} = await import('./mixdown')
const { computePeaks, isVideoFile } = await import('./sources')

describe('finishChannels', () => {
  it('averages channels into mono', () => {
    const [mono] = finishChannels([Float32Array.of(1, 0), Float32Array.of(0, 1)], {
      mono: true,
      normalize: false,
    })
    expect([...mono]).toEqual([0.5, 0.5])
  })

  it('normalizes the loudest peak to -1 dBFS without touching the input', () => {
    const input = Float32Array.of(0.25, -0.5)
    const [out] = finishChannels([input], { mono: false, normalize: true })
    expect(Math.abs(out[1])).toBeCloseTo(NORMALIZE_PEAK)
    expect(out[0]).toBeCloseTo(NORMALIZE_PEAK / 2)
    expect(input[1]).toBe(-0.5)
  })
})

describe('encoding', () => {
  it('reads raw float input and encodes with the chosen bitrate', () => {
    const args = buildEncodeArgs(
      'in.raw',
      'out.mp3',
      { ...defaultExportSettings, mp3Bitrate: 192 },
      2,
    )
    expect(args.slice(0, 9)).toEqual([
      '-hide_banner',
      '-f',
      'f32le',
      '-ar',
      '48000',
      '-ac',
      '2',
      '-i',
      'in.raw',
    ])
    expect(args).toContain('libmp3lame')
    expect(args).toContain('192k')
    expect(args.at(-1)).toBe('out.mp3')
  })

  it('uses 24-bit for FLAC when asked', () => {
    const args = buildEncodeArgs(
      'i',
      'o',
      { ...defaultExportSettings, format: 'flac', bitDepth: 24 },
      1,
    )
    expect(args).toContain('-bits_per_raw_sample')
  })

  it('writes 16-bit WAV without ffmpeg', () => {
    expect(needsEncoder({ format: 'wav', bitDepth: 16 })).toBe(false)
    expect(needsEncoder({ format: 'wav', bitDepth: 24 })).toBe(true)
    expect(needsEncoder({ format: 'mp3', bitDepth: 16 })).toBe(true)
  })

  it('estimates sizes it can know', () => {
    expect(estimateBytes(60, { ...defaultExportSettings, mp3Bitrate: 320 })).toBe(2_400_000)
    expect(estimateBytes(1, { ...defaultExportSettings, format: 'wav' })).toBe(192_000)
    expect(estimateBytes(60, { ...defaultExportSettings, format: 'flac' })).toBeUndefined()
  })

  it('cleans file names', () => {
    expect(exportFileName({ fileName: 'a/b: c', format: 'wav' })).toBe('a b c.wav')
    expect(exportFileName({ fileName: '  ', format: 'm4a' })).toBe('Mix.m4a')
  })
})

describe('computePeaks', () => {
  it('takes the max absolute sample per bin across channels', () => {
    const peaks = computePeaks(
      [Float32Array.of(0.1, -0.8, 0.2, 0.3), Float32Array.of(0.5, 0, 0, -0.4)],
      4,
      2,
    )
    expect([...peaks].map((v) => Math.round(v * 10) / 10)).toEqual([0.8, 0.4])
  })
})

describe('isVideoFile', () => {
  it('detects videos by MIME type or extension', () => {
    expect(isVideoFile({ name: 'clip.MOV', type: '' })).toBe(true)
    expect(isVideoFile({ name: 'x', type: 'video/mp4' })).toBe(true)
    expect(isVideoFile({ name: 'song.m4a', type: 'audio/mp4' })).toBe(false)
  })
})
