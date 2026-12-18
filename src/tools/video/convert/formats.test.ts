import { describe, expect, it } from 'vitest'
import {
  buildConvertArgs,
  type ConvertOptions,
  defaultOptions,
  detectFormat,
  isRemux,
  outputFileName,
  planStreams,
  remuxTargets,
  type SourceStreams,
  sameOutput,
  videoFilter,
} from './formats'

const opts = (patch: Partial<ConvertOptions>): ConvertOptions => ({ ...defaultOptions, ...patch })
const src = (video?: string, audio?: string): SourceStreams => ({
  video: video ? { codec: video } : undefined,
  audio: audio ? { codec: audio } : undefined,
})

const iphone = src('h264', 'aac')
const webm = src('vp9', 'opus')

describe('detectFormat', () => {
  it('knows all six formats and their aliases', () => {
    for (const ext of ['mp4', 'mov', 'mkv', 'webm', 'avi', 'wmv']) {
      expect(detectFormat({ name: `a.${ext}`, type: '' })).toBe(ext)
    }
    expect(detectFormat({ name: 'a.m4v', type: '' })).toBe('mp4')
    expect(detectFormat({ name: 'a.ASF', type: '' })).toBe('wmv')
  })

  it('prefers the extension, then falls back to the MIME type', () => {
    expect(detectFormat({ name: 'a.mov', type: 'video/mp4' })).toBe('mov')
    expect(detectFormat({ name: 'clip', type: 'video/x-matroska' })).toBe('mkv')
    expect(detectFormat({ name: 'clip.bin', type: 'video/x-msvideo' })).toBe('avi')
  })

  it('rejects unsupported files', () => {
    expect(detectFormat({ name: 'a.flv', type: 'video/x-flv' })).toBeUndefined()
    expect(detectFormat({ name: 'song.mp3', type: 'audio/mpeg' })).toBeUndefined()
  })
})

describe('planStreams', () => {
  it('only repackages when the target takes both streams', () => {
    expect(planStreams(iphone, opts({ format: 'mkv' }))).toEqual({ video: 'copy', audio: 'copy' })
    expect(planStreams(iphone, opts({ format: 'mov' }))).toEqual({ video: 'copy', audio: 'copy' })
    expect(planStreams(webm, opts({ format: 'mkv' }))).toEqual({ video: 'copy', audio: 'copy' })
  })

  it('re-encodes only the stream the target cannot hold', () => {
    // Opus has no place in MP4 here, VP9 does not either.
    expect(planStreams(src('h264', 'opus'), opts({ format: 'mp4' }))).toEqual({
      video: 'copy',
      audio: 'encode',
    })
    expect(planStreams(iphone, opts({ format: 'webm' }))).toEqual({
      video: 'encode',
      audio: 'encode',
    })
    expect(planStreams(iphone, opts({ format: 'avi' })).video).toBe('encode')
    expect(planStreams(iphone, opts({ format: 'wmv' }))).toEqual({
      video: 'encode',
      audio: 'encode',
    })
  })

  it('re-encodes everything when asked, or when the picture changes', () => {
    expect(planStreams(iphone, opts({ format: 'mkv', mode: 'encode' }))).toEqual({
      video: 'encode',
      audio: 'encode',
    })
    expect(planStreams(iphone, opts({ format: 'mkv', resolution: 720 }))).toEqual({
      video: 'encode',
      audio: 'copy',
    })
  })

  it('makes ProRes with PCM audio for MOV editing files', () => {
    expect(planStreams(iphone, opts({ format: 'mov', movCodec: 'prores' }))).toEqual({
      video: 'encode',
      audio: 'encode',
    })
    expect(
      planStreams(src('prores', 'pcm_s16le'), opts({ format: 'mov', movCodec: 'prores' })),
    ).toEqual({ video: 'copy', audio: 'copy' })
  })

  it('drops audio when asked or when there is none', () => {
    expect(planStreams(iphone, opts({ audio: 'remove' })).audio).toBe('none')
    expect(planStreams(src('h264'), opts({})).audio).toBe('none')
  })

  it('tells a pure repackage apart', () => {
    expect(isRemux({ video: 'copy', audio: 'copy' })).toBe(true)
    expect(isRemux({ video: 'copy', audio: 'none' })).toBe(true)
    expect(isRemux({ video: 'copy', audio: 'encode' })).toBe(false)
    expect(isRemux({ video: 'encode', audio: 'copy' })).toBe(false)
  })
})

describe('buildConvertArgs', () => {
  it('repackages MOV to MP4 without re-encoding', () => {
    expect(buildConvertArgs('in.mov', 'out.mp4', iphone, opts({}))).toEqual([
      '-hide_banner',
      '-i',
      'in.mov',
      '-map',
      '0:v:0',
      '-map',
      '0:a:0',
      '-map_metadata',
      '0',
      '-c:v',
      'copy',
      '-c:a',
      'copy',
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      '-y',
      'out.mp4',
    ])
  })

  it('tags copied HEVC as hvc1 for Apple players', () => {
    const args = buildConvertArgs('i', 'o', src('hevc', 'aac'), opts({ format: 'mov' }))
    expect(args).toEqual(expect.arrayContaining(['-c:v', 'copy', '-tag:v', 'hvc1']))
    expect(buildConvertArgs('i', 'o', src('hevc', 'aac'), opts({ format: 'mkv' }))).not.toContain(
      'hvc1',
    )
  })

  it('encodes H.264 + AAC at the chosen quality', () => {
    const args = buildConvertArgs('i', 'o', webm, opts({ format: 'mp4', quality: 'high' }))
    expect(args).toEqual(
      expect.arrayContaining(['-c:v', 'libx264', '-crf', '18', '-c:a', 'aac', '-b:a', '192k']),
    )
  })

  it('encodes VP8 + Opus for WebM', () => {
    const args = buildConvertArgs('i', 'o', iphone, opts({ format: 'webm' }))
    expect(args).toEqual(
      expect.arrayContaining(['-c:v', 'libvpx', '-crf', '12', '-b:v', '20M', '-c:a', 'libopus']),
    )
    expect(args).not.toContain('-movflags')
    expect(args).toEqual(expect.arrayContaining(['-f', 'webm']))
  })

  it('encodes XviD + MP3 for AVI and WMV2 + WMA for WMV', () => {
    expect(buildConvertArgs('i', 'o', iphone, opts({ format: 'avi' }))).toEqual(
      expect.arrayContaining(['-c:v', 'mpeg4', '-vtag', 'XVID', '-c:a', 'libmp3lame', '-f', 'avi']),
    )
    expect(buildConvertArgs('i', 'o', iphone, opts({ format: 'wmv' }))).toEqual(
      expect.arrayContaining(['-c:v', 'wmv2', '-c:a', 'wmav2', '-f', 'asf']),
    )
  })

  it('removes audio with -an and maps no audio stream', () => {
    const args = buildConvertArgs('i', 'o', iphone, opts({ audio: 'remove' }))
    expect(args).toContain('-an')
    expect(args).not.toContain('0:a:0')
  })

  it('always ends with the output file', () => {
    expect(buildConvertArgs('i', 'out.wmv', iphone, opts({ format: 'wmv' })).at(-1)).toBe('out.wmv')
  })
})

describe('videoFilter', () => {
  it('only evens out the size at the original resolution', () => {
    expect(videoFilter('original')).toBe('scale=trunc(iw/2)*2:trunc(ih/2)*2')
  })

  it('caps the short side for both orientations', () => {
    const filter = videoFilter(720)
    expect(filter).toContain("'if(gte(iw,ih),-2,min(720,iw))'")
    expect(filter).toContain("'if(gte(iw,ih),min(720,ih),-2)'")
  })
})

describe('outputFileName', () => {
  it('swaps the extension', () => {
    expect(outputFileName('Holiday 2026.mov', 'mp4')).toBe('Holiday 2026.mp4')
    expect(outputFileName('a.b.mkv', 'webm')).toBe('a.b.webm')
  })

  it('marks same-format conversions so the original name stays free', () => {
    expect(outputFileName('clip.MP4', 'mp4')).toBe('clip-converted.mp4')
  })
})

describe('sameOutput', () => {
  it('ignores options the chosen format does not use', () => {
    const mp4 = opts({ format: 'mp4' })
    expect(sameOutput(iphone, mp4, { ...mp4, movCodec: 'prores' })).toBe(true)
    // A pure repackage ignores the quality.
    expect(sameOutput(iphone, mp4, { ...mp4, quality: 'high' })).toBe(true)
  })

  it('detects changes that alter the file', () => {
    const mp4 = opts({ format: 'mp4' })
    expect(sameOutput(webm, mp4, { ...mp4, quality: 'high' })).toBe(false)
    expect(sameOutput(iphone, mp4, { ...mp4, resolution: 720 })).toBe(false)
    expect(sameOutput(iphone, mp4, { ...mp4, format: 'mkv' })).toBe(false)
  })
})

describe('remuxTargets', () => {
  it('lists the containers that take a codec as it is', () => {
    expect(remuxTargets('av1')).toEqual(['mp4', 'mkv', 'webm'])
  })
})
