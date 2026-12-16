import { describe, expect, it } from 'vitest'
import {
  aiOptions,
  buildStemExportArgs,
  chunkCount,
  defaultSettings,
  estimateSeconds,
  fastOptions,
  resultKey,
  stemFileName,
} from './settings'

describe('vocal isolator settings', () => {
  it('maps quality to overlap and passes', () => {
    expect(aiOptions(defaultSettings)).toEqual({ overlap: 0.25, passes: 1, music: 'add' })
    expect(aiOptions({ ...defaultSettings, quality: 'high', music: 'minus' })).toEqual({
      overlap: 0.5,
      passes: 2,
      music: 'minus',
    })
    expect(fastOptions(defaultSettings)).toEqual({ strength: 0.6, lowCut: 150, highCut: 12000 })
  })

  it('counts model runs and estimates time', () => {
    // 3 minutes at 25% overlap: stride 5.85 s -> 31 chunks.
    expect(chunkCount(180, 'standard')).toBe(31)
    expect(chunkCount(180, 'high')).toBeGreaterThan(2 * chunkCount(180, 'standard'))
    expect(chunkCount(5, 'standard')).toBe(1)
    expect(estimateSeconds(180, defaultSettings)).toBe(124)
    expect(estimateSeconds(180, defaultSettings, 'webgpu')).toBe(31)
    expect(estimateSeconds(180, { ...defaultSettings, engine: 'fast' })).toBe(3)
  })

  it('names stem files', () => {
    expect(stemFileName('My Song.final.m4a', 'vocals', 'mp3')).toBe('My Song.final (Vocals).mp3')
    expect(stemFileName('clip.mp4', 'music', 'wav')).toBe('clip (Music).wav')
  })

  it('encodes raw float stems with the target codec', () => {
    const args = buildStemExportArgs('in.raw', 'out.mp3', 'mp3')
    expect(args.slice(0, 9)).toEqual([
      '-hide_banner',
      '-f',
      'f32le',
      '-ar',
      '44100',
      '-ac',
      '2',
      '-i',
      'in.raw',
    ])
    expect(args).toContain('320k')
    expect(args.at(-1)).toBe('out.mp3')
    expect(buildStemExportArgs('in.raw', 'out.flac', 'flac')).toContain('flac')
  })

  it('changes the result key only for settings that matter to the engine', () => {
    const fast = { ...defaultSettings, engine: 'fast' as const }
    expect(resultKey(fast)).toBe(resultKey({ ...fast, quality: 'high' }))
    expect(resultKey(fast)).not.toBe(resultKey({ ...fast, strength: 80 }))
    expect(resultKey(defaultSettings)).not.toBe(resultKey({ ...defaultSettings, quality: 'high' }))
  })
})
