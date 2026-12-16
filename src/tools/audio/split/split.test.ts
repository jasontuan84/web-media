import { describe, expect, it } from 'vitest'
import {
  buildExtractArgs,
  buildPartArgs,
  clampRange,
  extractionPlan,
  formatTime,
  parseTime,
  partFileName,
  tickStep,
} from './split'

describe('ranges', () => {
  it('clamps ranges into the file', () => {
    expect(clampRange(-5, 10, 60)).toEqual({ start: 0, end: 10 })
    expect(clampRange(50, 99, 60)).toEqual({ start: 50, end: 60 })
    expect(clampRange(20, 10, 60)).toEqual({ start: 20, end: 20.1 })
  })
})

describe('time text', () => {
  it('parses the common ways people write times', () => {
    expect(parseTime('75')).toBe(75)
    expect(parseTime('1:15')).toBe(75)
    expect(parseTime('1:15.5')).toBe(75.5)
    expect(parseTime('01:02:03.250')).toBeCloseTo(3723.25)
    expect(parseTime('1m15.5s')).toBe(75.5)
    expect(parseTime('2h')).toBe(7200)
  })

  it('rejects nonsense', () => {
    for (const bad of ['', 'abc', '1:2:3:4', '1.5:20', '-3', '1::2']) {
      expect(parseTime(bad)).toBeUndefined()
    }
  })

  it('formats with milliseconds, and hours when needed', () => {
    expect(formatTime(75.5)).toBe('1:15.500')
    expect(formatTime(3723.25)).toBe('1:02:03.250')
    expect(formatTime(5, { ms: false })).toBe('0:05')
    expect(formatTime(Number.NaN)).toBe('0:00.000')
  })

  it('round-trips', () => {
    for (const t of [0, 0.1, 59.999, 61.5, 3600.001])
      expect(parseTime(formatTime(t))).toBeCloseTo(t, 3)
  })

  it('picks a readable ruler step', () => {
    expect(tickStep(60, 800)).toBe(10)
    expect(tickStep(60, 800 * 16)).toBe(0.5)
    expect(tickStep(3600, 1000)).toBe(300)
  })
})

describe('video extraction', () => {
  it('copies streams containers can hold, encodes FLAC otherwise', () => {
    expect(extractionPlan('aac')).toEqual({ format: 'm4a', copy: true })
    expect(extractionPlan('mp3')).toEqual({ format: 'mp3', copy: true })
    expect(extractionPlan('pcm_s16le')).toEqual({ format: 'wav', copy: true })
    expect(extractionPlan('opus')).toEqual({ format: 'flac', copy: false })
    expect(extractionPlan(undefined)).toEqual({ format: 'flac', copy: false })
  })

  it('drops video and copies or encodes the first audio stream', () => {
    const copy = buildExtractArgs('in.mp4', 'out.m4a', { format: 'm4a', copy: true })
    expect(copy).toEqual(
      expect.arrayContaining(['-vn', '-map', '0:a:0', '-c:a', 'copy', '-f', 'ipod']),
    )
    const encode = buildExtractArgs('in.webm', 'out.flac', { format: 'flac', copy: false })
    expect(encode).toEqual(expect.arrayContaining(['-c:a', 'flac', '-f', 'flac']))
  })
})

describe('part export', () => {
  it('seeks on the input and stream-copies for the original format', () => {
    const args = buildPartArgs('in.mp3', 'out.mp3', { start: 12.5, end: 30 }, 'mp3', 'source')
    expect(args.slice(0, 7)).toEqual([
      '-hide_banner',
      '-ss',
      '12.500',
      '-t',
      '17.500',
      '-i',
      'in.mp3',
    ])
    expect(args).toEqual(expect.arrayContaining(['-c:a', 'copy', '-f', 'mp3']))
  })

  it('re-encodes when a different format is chosen', () => {
    const args = buildPartArgs('in.wav', 'out.mp3', { start: 0, end: 1 }, 'wav', 'mp3')
    expect(args).toEqual(expect.arrayContaining(['-c:a', 'libmp3lame']))
    expect(args).not.toContain('copy')
  })

  it('re-encodes lossless sources with their own codec for exact cuts', () => {
    const flac = buildPartArgs('i', 'o', { start: 0, end: 1 }, 'flac', 'source')
    expect(flac).toEqual(expect.arrayContaining(['-c:a', 'flac']))
    expect(flac).not.toContain('copy')
    expect(buildPartArgs('i', 'o', { start: 0, end: 1 }, 'wav', 'wav', 'pcm_s24le')).toContain(
      'pcm_s24le',
    )
    expect(buildPartArgs('i', 'o', { start: 0, end: 1 }, 'm4a', 'source', 'alac')).toContain('alac')
  })

  it('copies AAC in M4A', () => {
    expect(buildPartArgs('i', 'o', { start: 0, end: 1 }, 'm4a', 'source', 'aac')).toContain('copy')
  })

  it('names parts with zero-padded numbers', () => {
    expect(partFileName('My Song.mp3', 0, 3, 'mp3')).toBe('My Song - part 01.mp3')
    expect(partFileName('clip.mov', 9, 120, 'm4a')).toBe('clip - part 010.m4a')
  })
})
