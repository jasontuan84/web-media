import { describe, expect, it } from 'vitest'
import {
  buildConvertArgs,
  type ConvertOptions,
  dedupeNames,
  defaultOptions,
  detectFormat,
  estimateOutputBytes,
  outputFileName,
  sameOutput,
} from './formats'

const opts = (patch: Partial<ConvertOptions>): ConvertOptions => ({ ...defaultOptions, ...patch })

describe('detectFormat', () => {
  it('knows all four formats', () => {
    expect(detectFormat({ name: 'a.flac', type: '' })).toBe('flac')
    expect(detectFormat({ name: 'a', type: 'audio/x-flac' })).toBe('flac')
  })

  it('prefers the extension, case-insensitively', () => {
    expect(detectFormat({ name: 'a.WAV', type: '' })).toBe('wav')
    expect(detectFormat({ name: 'a.m4a', type: 'audio/mpeg' })).toBe('m4a')
  })

  it('falls back to the MIME type', () => {
    expect(detectFormat({ name: 'recording', type: 'audio/x-m4a' })).toBe('m4a')
    expect(detectFormat({ name: 'clip.bin', type: 'audio/mpeg' })).toBe('mp3')
  })

  it('rejects unsupported files', () => {
    expect(detectFormat({ name: 'song.ogg', type: 'audio/ogg' })).toBeUndefined()
    expect(detectFormat({ name: 'notes.txt', type: 'text/plain' })).toBeUndefined()
  })
})

describe('buildConvertArgs', () => {
  it('encodes MP3 at the chosen bitrate with ID3v2.3 tags', () => {
    const args = buildConvertArgs('in.wav', 'out.mp3', opts({ format: 'mp3', mp3Bitrate: 320 }))
    expect(args).toEqual([
      '-hide_banner',
      '-i',
      'in.wav',
      '-map',
      '0:a:0',
      '-map_metadata',
      '0',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '320k',
      '-id3v2_version',
      '3',
      '-f',
      'mp3',
      '-y',
      'out.mp3',
    ])
  })

  it('encodes M4A as AAC or ALAC in an iPod MP4 container', () => {
    const aac = buildConvertArgs('in.mp3', 'out.m4a', opts({ format: 'm4a', aacBitrate: 256 }))
    expect(aac).toEqual(expect.arrayContaining(['-c:a', 'aac', '-b:a', '256k', '-f', 'ipod']))
    expect(aac).toContain('+faststart')

    const alac = buildConvertArgs('in.wav', 'out.m4a', opts({ format: 'm4a', m4aCodec: 'alac' }))
    expect(alac).toEqual(expect.arrayContaining(['-c:a', 'alac']))
    expect(alac).not.toContain('-b:a')
  })

  it('maps WAV bit depth to the PCM codec', () => {
    expect(buildConvertArgs('i', 'o', opts({ format: 'wav', wavDepth: 's16' }))).toContain(
      'pcm_s16le',
    )
    expect(buildConvertArgs('i', 'o', opts({ format: 'wav', wavDepth: 's24' }))).toContain(
      'pcm_s24le',
    )
    expect(buildConvertArgs('i', 'o', opts({ format: 'wav', wavDepth: 'f32' }))).toContain(
      'pcm_f32le',
    )
  })

  it('encodes FLAC at 16 or 24 bit', () => {
    const s16 = buildConvertArgs('i', 'o', opts({ format: 'flac' }))
    expect(s16).toEqual(
      expect.arrayContaining(['-c:a', 'flac', '-sample_fmt', 's16', '-f', 'flac']),
    )
    const s24 = buildConvertArgs('i', 'o', opts({ format: 'flac', flacDepth: 's24' }))
    expect(s24).toEqual(
      expect.arrayContaining(['-sample_fmt', 's32', '-bits_per_raw_sample', '24']),
    )
  })

  it('resamples and remixes only when asked', () => {
    const keep = buildConvertArgs('i', 'o', opts({}))
    expect(keep).not.toContain('-ar')
    expect(keep).not.toContain('-ac')

    const changed = buildConvertArgs('i', 'o', opts({ sampleRate: 48000, channels: 'mono' }))
    expect(changed).toEqual(expect.arrayContaining(['-ar', '48000', '-ac', '1']))
  })

  it('always ends with the output file', () => {
    expect(buildConvertArgs('i', 'out.wav', opts({ format: 'wav' })).at(-1)).toBe('out.wav')
  })
})

describe('outputFileName', () => {
  it('swaps the extension', () => {
    expect(outputFileName('My Song.wav', 'mp3')).toBe('My Song.mp3')
    expect(outputFileName('a.b.c.mp3', 'm4a')).toBe('a.b.c.m4a')
  })

  it('marks same-format re-encodes so the original name stays free', () => {
    expect(outputFileName('song.MP3', 'mp3')).toBe('song-converted.mp3')
  })

  it('handles names without an extension', () => {
    expect(outputFileName('recording', 'wav')).toBe('recording.wav')
    expect(outputFileName('.hidden', 'wav')).toBe('.hidden.wav')
  })
})

describe('estimateOutputBytes', () => {
  it('uses bitrate for MP3 and AAC', () => {
    expect(estimateOutputBytes(60, opts({ format: 'mp3', mp3Bitrate: 128 }))).toBe(960_000)
    expect(estimateOutputBytes(10, opts({ format: 'm4a', aacBitrate: 192 }))).toBe(240_000)
  })

  it('computes PCM size only when rate and channels are fixed', () => {
    expect(estimateOutputBytes(1, opts({ format: 'wav' }))).toBeUndefined()
    expect(
      estimateOutputBytes(1, opts({ format: 'wav', sampleRate: 44100, channels: 'stereo' })),
    ).toBe(176_400)
  })

  it('gives up on compressed lossless and on unknown durations', () => {
    expect(estimateOutputBytes(60, opts({ format: 'flac' }))).toBeUndefined()
    expect(estimateOutputBytes(60, opts({ format: 'm4a', m4aCodec: 'alac' }))).toBeUndefined()
    expect(estimateOutputBytes(Number.NaN, opts({}))).toBeUndefined()
  })
})

describe('sameOutput', () => {
  it('ignores options the chosen format does not use', () => {
    const mp3 = opts({ format: 'mp3' })
    expect(sameOutput(mp3, { ...mp3, wavDepth: 's24', aacBitrate: 128 })).toBe(true)
  })

  it('detects changes that alter the file', () => {
    const mp3 = opts({ format: 'mp3' })
    expect(sameOutput(mp3, { ...mp3, mp3Bitrate: 320 })).toBe(false)
    expect(sameOutput(mp3, { ...mp3, format: 'wav' })).toBe(false)
    expect(sameOutput(mp3, { ...mp3, channels: 'mono' })).toBe(false)
  })
})

describe('dedupeNames', () => {
  it('numbers repeated names, case-insensitively', () => {
    expect(dedupeNames(['a.mp3', 'b.mp3', 'A.mp3', 'a.mp3'])).toEqual([
      'a.mp3',
      'b.mp3',
      'A (2).mp3',
      'a (3).mp3',
    ])
  })
})
