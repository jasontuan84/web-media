/**
 * Pure conversion logic for the video converter: containers, the codecs each
 * one takes, which streams can be copied as they are, and the ffmpeg
 * arguments that follow. No React, no WASM, so it is unit-tested.
 */

import type { ProbeInfo } from '@/lib/probe'

export type VideoFormat = 'mp4' | 'mov' | 'mkv' | 'webm' | 'avi' | 'wmv'

export interface FormatInfo {
  id: VideoFormat
  label: string
  /** Short trade-off shown under the label. */
  hint: string
  extension: string
  /** Other extensions that mean the same container. */
  aliases: string[]
  mimeTypes: string[]
  /** ffmpeg muxer name. */
  muxer: string
  /** Codec names (as `ffmpeg -i` prints them) the container takes as they are. */
  copyVideo: string[]
  copyAudio: string[]
}

export const formats: Record<VideoFormat, FormatInfo> = {
  mp4: {
    id: 'mp4',
    label: 'MP4',
    hint: 'Plays everywhere',
    extension: 'mp4',
    aliases: ['m4v'],
    mimeTypes: ['video/mp4', 'video/x-m4v'],
    muxer: 'mp4',
    // MPEG-4 Part 2 (XviD) is valid here but browsers and phones will not play it.
    copyVideo: ['h264', 'hevc', 'av1'],
    copyAudio: ['aac', 'mp3', 'ac3', 'eac3', 'alac'],
  },
  mov: {
    id: 'mov',
    label: 'MOV',
    hint: 'Apple, Final Cut',
    extension: 'mov',
    aliases: ['qt'],
    mimeTypes: ['video/quicktime'],
    muxer: 'mov',
    copyVideo: ['h264', 'hevc', 'prores', 'mjpeg'],
    copyAudio: ['aac', 'mp3', 'alac', 'pcm_s16le', 'pcm_s24le', 'pcm_s16be', 'pcm_s24be'],
  },
  mkv: {
    id: 'mkv',
    label: 'MKV',
    hint: 'Takes any codec',
    extension: 'mkv',
    aliases: [],
    mimeTypes: ['video/x-matroska', 'video/matroska'],
    muxer: 'matroska',
    copyVideo: [
      'h264',
      'hevc',
      'av1',
      'vp8',
      'vp9',
      'mpeg4',
      'mpeg2video',
      'prores',
      'mjpeg',
      'theora',
    ],
    copyAudio: [
      'aac',
      'mp3',
      'opus',
      'vorbis',
      'flac',
      'ac3',
      'eac3',
      'alac',
      'pcm_s16le',
      'pcm_s24le',
    ],
  },
  webm: {
    id: 'webm',
    label: 'WebM',
    hint: 'For the web',
    extension: 'webm',
    aliases: [],
    mimeTypes: ['video/webm'],
    muxer: 'webm',
    copyVideo: ['vp8', 'vp9', 'av1'],
    copyAudio: ['opus', 'vorbis'],
  },
  avi: {
    id: 'avi',
    label: 'AVI',
    hint: 'Older players, TVs',
    extension: 'avi',
    aliases: [],
    mimeTypes: ['video/x-msvideo', 'video/avi', 'video/msvideo'],
    muxer: 'avi',
    copyVideo: ['mpeg4', 'mjpeg', 'msmpeg4v2', 'msmpeg4v3'],
    copyAudio: ['mp3', 'ac3', 'pcm_s16le'],
  },
  wmv: {
    id: 'wmv',
    label: 'WMV',
    hint: 'Windows Media',
    extension: 'wmv',
    aliases: ['asf'],
    mimeTypes: ['video/x-ms-wmv', 'video/x-ms-asf'],
    muxer: 'asf',
    copyVideo: ['wmv1', 'wmv2', 'wmv3', 'vc1'],
    copyAudio: ['wmav1', 'wmav2', 'wmapro'],
  },
}

export const formatOrder: VideoFormat[] = ['mp4', 'mov', 'mkv', 'webm', 'avi', 'wmv']

const extensionsOf = (id: VideoFormat) => [formats[id].extension, ...formats[id].aliases]

export const acceptedMimeTypes = formatOrder.flatMap((id) => formats[id].mimeTypes)
export const acceptAttribute = [
  ...formatOrder.flatMap((id) => extensionsOf(id).map((e) => `.${e}`)),
  ...acceptedMimeTypes,
].join(',')

/** Detects a supported format from the extension first (MIME is often empty), then MIME. */
export function detectFormat(file: { name: string; type: string }): VideoFormat | undefined {
  const dot = file.name.lastIndexOf('.')
  const extension = dot > 0 ? file.name.slice(dot + 1).toLowerCase() : ''
  const byExtension = formatOrder.find((id) => extensionsOf(id).includes(extension))
  if (byExtension) return byExtension
  return formatOrder.find((id) => formats[id].mimeTypes.includes(file.type))
}

export type Quality = 'small' | 'standard' | 'high'
export type Resolution = 'original' | 1080 | 720 | 480
export type Mode = 'auto' | 'encode'
export type MovCodec = 'h264' | 'prores'
export type AudioMode = 'keep' | 'remove'

export interface ConvertOptions {
  format: VideoFormat
  /** Auto copies streams the target takes as they are; encode always re-encodes. */
  mode: Mode
  quality: Quality
  /** Caps the short side of the picture; never upscales. */
  resolution: Resolution
  movCodec: MovCodec
  audio: AudioMode
}

export const defaultOptions: ConvertOptions = {
  format: 'mp4',
  mode: 'auto',
  quality: 'standard',
  resolution: 'original',
  movCodec: 'h264',
  audio: 'keep',
}

/** What happens to each stream of one file. */
export interface StreamPlan {
  video: 'copy' | 'encode'
  audio: 'copy' | 'encode' | 'none'
}

/** The source streams the plan needs, as the probe reports them. */
export type SourceStreams = Pick<ProbeInfo, 'video' | 'audio'>

/**
 * Re-encoding is only needed when the target cannot hold a stream as it is,
 * or when an option changes the picture or asks for it.
 */
export function planStreams(source: SourceStreams, o: ConvertOptions): StreamPlan {
  const target = formats[o.format]
  const videoCodec = source.video?.codec
  const audioCodec = source.audio?.codec
  const forceVideo =
    o.mode === 'encode' ||
    o.resolution !== 'original' ||
    (o.format === 'mov' && o.movCodec === 'prores' && videoCodec !== 'prores')
  const video =
    !forceVideo && videoCodec && target.copyVideo.includes(videoCodec) ? 'copy' : 'encode'

  let audio: StreamPlan['audio'] = 'none'
  if (audioCodec && o.audio === 'keep') {
    // ProRes is for editing: its audio is uncompressed PCM, never AAC.
    const wantsPcm = o.format === 'mov' && o.movCodec === 'prores'
    const copyable = wantsPcm
      ? audioCodec.startsWith('pcm_')
      : target.copyAudio.includes(audioCodec)
    audio = o.mode === 'auto' && copyable ? 'copy' : 'encode'
  }
  return { video, audio }
}

/** A plan that keeps every stream as it is: the file is only repackaged. */
export const isRemux = (plan: StreamPlan) => plan.video === 'copy' && plan.audio !== 'encode'

/** Constant-quality values per encoder: lower is better and bigger. */
const crf = {
  h264: { small: 28, standard: 23, high: 18 },
  vp8: { small: 30, standard: 12, high: 4 },
} as const
/** Quantizer for the older MPEG-4 style encoders (AVI, WMV): 2 best, 31 worst. */
const qscale = { small: 8, standard: 4, high: 2 } as const

/**
 * Scales so the short side is at most `resolution`, keeping the aspect, then
 * rounds both sides to even numbers, which 4:2:0 encoders require.
 */
export function videoFilter(resolution: Resolution): string {
  const even = 'scale=trunc(iw/2)*2:trunc(ih/2)*2'
  if (resolution === 'original') return even
  const r = resolution
  return `scale='if(gte(iw,ih),-2,min(${r},iw))':'if(gte(iw,ih),min(${r},ih),-2)',${even}`
}

/** Video encoder arguments for a target, when the video is re-encoded. */
export function videoCodecArgs(o: ConvertOptions): string[] {
  switch (o.format) {
    case 'mp4':
    case 'mkv':
    case 'mov':
      if (o.format === 'mov' && o.movCodec === 'prores') {
        // ffmpeg's own ProRes encoder: about 4x faster than prores_ks. Profile 2 is ProRes 422.
        return ['-c:v', 'prores', '-profile:v', '2', '-pix_fmt', 'yuv422p10le']
      }
      // veryfast: ffmpeg.wasm runs on one thread, so speed matters more than the last few percent of size.
      return [
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        String(crf.h264[o.quality]),
        '-pix_fmt',
        'yuv420p',
      ]
    case 'webm':
      // VP8, not VP9: libvpx-vp9 in this ffmpeg.wasm build crashes after the
      // first frame ("memory access out of bounds"). The bitrate is only a
      // ceiling, so the CRF sets the quality.
      return [
        '-c:v',
        'libvpx',
        '-crf',
        String(crf.vp8[o.quality]),
        '-b:v',
        '20M',
        '-qmin',
        '0',
        '-deadline',
        'good',
        '-cpu-used',
        '4',
        '-pix_fmt',
        'yuv420p',
      ]
    case 'avi':
      // MPEG-4 Part 2 tagged as XviD: what DVD players and old TVs read.
      return [
        '-c:v',
        'mpeg4',
        '-vtag',
        'XVID',
        '-q:v',
        String(qscale[o.quality]),
        '-pix_fmt',
        'yuv420p',
      ]
    case 'wmv':
      return ['-c:v', 'wmv2', '-q:v', String(qscale[o.quality]), '-pix_fmt', 'yuv420p']
  }
}

/** Audio encoder arguments for a target, when the audio is re-encoded. */
export function audioCodecArgs(o: ConvertOptions): string[] {
  switch (o.format) {
    case 'mov':
      if (o.movCodec === 'prores') return ['-c:a', 'pcm_s16le']
      return ['-c:a', 'aac', '-b:a', '192k']
    case 'mp4':
    case 'mkv':
      return ['-c:a', 'aac', '-b:a', '192k']
    case 'webm':
      return ['-c:a', 'libopus', '-b:a', '128k']
    case 'avi':
      return ['-c:a', 'libmp3lame', '-b:a', '192k']
    case 'wmv':
      return ['-c:a', 'wmav2', '-b:a', '192k']
  }
}

/** ffmpeg arguments converting `input` to `output` following `plan`. */
export function buildConvertArgs(
  input: string,
  output: string,
  source: SourceStreams,
  o: ConvertOptions,
  plan: StreamPlan = planStreams(source, o),
): string[] {
  const target = formats[o.format]
  const args = [
    '-hide_banner',
    '-i',
    input,
    // First video and first audio only: subtitles, data and extra tracks
    // often have no place in the target container. Text tags are carried over.
    '-map',
    '0:v:0',
    ...(plan.audio === 'none' ? [] : ['-map', '0:a:0']),
    '-map_metadata',
    '0',
  ]

  if (plan.video === 'copy') {
    args.push('-c:v', 'copy')
    // Apple players only open HEVC in MP4/MOV when it is tagged hvc1.
    if (source.video?.codec === 'hevc' && (o.format === 'mp4' || o.format === 'mov')) {
      args.push('-tag:v', 'hvc1')
    }
  } else {
    args.push('-vf', videoFilter(o.resolution), ...videoCodecArgs(o))
  }

  if (plan.audio === 'copy') args.push('-c:a', 'copy')
  else if (plan.audio === 'encode') args.push(...audioCodecArgs(o))
  else args.push('-an')

  // Index at the front so playback can start before the whole file loads.
  if (o.format === 'mp4' || o.format === 'mov') args.push('-movflags', '+faststart')
  args.push('-f', target.muxer, '-y', output)
  return args
}

/** `clip.mov` to `clip.mp4`; same-format conversions become `clip-converted.mp4`. */
export function outputFileName(inputName: string, format: VideoFormat): string {
  const dot = inputName.lastIndexOf('.')
  const base = dot > 0 ? inputName.slice(0, dot) : inputName
  const extension = formats[format].extension
  const sameExtension = dot > 0 && inputName.slice(dot + 1).toLowerCase() === extension
  return `${base}${sameExtension ? '-converted' : ''}.${extension}`
}

/**
 * Two option sets give the same file for a source when they give the same
 * ffmpeg command, so a finished result stays valid if only unrelated options changed.
 */
export function sameOutput(source: SourceStreams, a: ConvertOptions, b: ConvertOptions): boolean {
  return (
    buildConvertArgs('i', 'o', source, a).join(' ') ===
    buildConvertArgs('i', 'o', source, b).join(' ')
  )
}

/**
 * Codecs this ffmpeg.wasm build can repackage but not decode: re-encoding
 * them fails, so the tool says so before trying.
 */
export const undecodableCodecs = ['av1']

/** The formats a file can still go to when its video cannot be decoded. */
export function remuxTargets(codec: string): VideoFormat[] {
  return formatOrder.filter((id) => formats[id].copyVideo.includes(codec))
}
