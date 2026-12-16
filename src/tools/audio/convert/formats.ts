/**
 * Pure conversion logic for the audio converter: formats, options and the
 * ffmpeg arguments they produce. No React, no WASM, so it is unit-tested.
 */

export type AudioFormat = 'wav' | 'mp3' | 'm4a' | 'flac'

export interface FormatInfo {
  id: AudioFormat
  label: string
  /** Short trade-off shown under the label. */
  hint: string
  extension: string
  mimeTypes: string[]
}

export const formats: Record<AudioFormat, FormatInfo> = {
  mp3: {
    id: 'mp3',
    label: 'MP3',
    hint: 'Plays everywhere',
    extension: 'mp3',
    mimeTypes: ['audio/mpeg', 'audio/mp3'],
  },
  m4a: {
    id: 'm4a',
    label: 'M4A',
    hint: 'Smaller, Apple-friendly',
    extension: 'm4a',
    mimeTypes: ['audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac'],
  },
  wav: {
    id: 'wav',
    label: 'WAV',
    hint: 'Lossless, for editing',
    extension: 'wav',
    mimeTypes: ['audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave'],
  },
  flac: {
    id: 'flac',
    label: 'FLAC',
    hint: 'Lossless, half the size',
    extension: 'flac',
    mimeTypes: ['audio/flac', 'audio/x-flac'],
  },
}

export const formatOrder: AudioFormat[] = ['mp3', 'm4a', 'wav', 'flac']

/** Lossy sources gain nothing from a lossless target except size. */
export const isLossy = (format: AudioFormat) => format === 'mp3' || format === 'm4a'
export const isLosslessTarget = (o: ConvertOptions) =>
  o.format === 'wav' || o.format === 'flac' || (o.format === 'm4a' && o.m4aCodec === 'alac')

export const acceptedMimeTypes = formatOrder.flatMap((id) => formats[id].mimeTypes)
export const acceptAttribute = [
  ...formatOrder.map((id) => `.${formats[id].extension}`),
  ...acceptedMimeTypes,
].join(',')

/** Detects a supported format from the extension first (MIME is often empty), then MIME. */
export function detectFormat(file: { name: string; type: string }): AudioFormat | undefined {
  const extension = file.name.split('.').pop()?.toLowerCase()
  const byExtension = formatOrder.find((id) => formats[id].extension === extension)
  if (byExtension) return byExtension
  return formatOrder.find((id) => formats[id].mimeTypes.includes(file.type))
}

export const mp3Bitrates = [128, 192, 256, 320] as const
export const aacBitrates = [128, 192, 256] as const
export type Mp3Bitrate = (typeof mp3Bitrates)[number]
export type AacBitrate = (typeof aacBitrates)[number]
export type M4aCodec = 'aac' | 'alac'
export type WavDepth = 's16' | 's24' | 'f32'
export type FlacDepth = 's16' | 's24'
export type SampleRate = 'original' | 44100 | 48000
export type Channels = 'original' | 'stereo' | 'mono'

export interface ConvertOptions {
  format: AudioFormat
  mp3Bitrate: Mp3Bitrate
  m4aCodec: M4aCodec
  aacBitrate: AacBitrate
  wavDepth: WavDepth
  flacDepth: FlacDepth
  sampleRate: SampleRate
  channels: Channels
}

export const defaultOptions: ConvertOptions = {
  format: 'mp3',
  mp3Bitrate: 192,
  m4aCodec: 'aac',
  // 256 kbps AAC is the iTunes Plus / Apple Music standard.
  aacBitrate: 256,
  wavDepth: 's16',
  flacDepth: 's16',
  sampleRate: 'original',
  channels: 'original',
}

const wavCodecs: Record<WavDepth, string> = {
  s16: 'pcm_s16le',
  s24: 'pcm_s24le',
  f32: 'pcm_f32le',
}

/** Encoder and container arguments for a target format (no input or output). */
export function codecArgs(o: ConvertOptions): string[] {
  switch (o.format) {
    case 'mp3':
      // ID3v2.3 is the version most players and OSes read tags from.
      return ['-c:a', 'libmp3lame', '-b:a', `${o.mp3Bitrate}k`, '-id3v2_version', '3', '-f', 'mp3']
    case 'm4a':
      return [
        ...(o.m4aCodec === 'aac' ? ['-c:a', 'aac', '-b:a', `${o.aacBitrate}k`] : ['-c:a', 'alac']),
        // Index at the front so playback can start before the whole file loads.
        '-movflags',
        '+faststart',
        '-f',
        'ipod',
      ]
    case 'wav':
      return ['-c:a', wavCodecs[o.wavDepth], '-f', 'wav']
    case 'flac':
      return [
        '-c:a',
        'flac',
        // Level 5 is FLAC's own default: good size, quick to encode.
        '-compression_level',
        '5',
        ...(o.flacDepth === 's16'
          ? ['-sample_fmt', 's16']
          : ['-sample_fmt', 's32', '-bits_per_raw_sample', '24']),
        '-f',
        'flac',
      ]
  }
}

/** ffmpeg arguments converting `input` to `output` with the given options. */
export function buildConvertArgs(input: string, output: string, o: ConvertOptions): string[] {
  return [
    '-hide_banner',
    '-i',
    input,
    // First audio stream only: drops cover art and other streams the target
    // container may not accept. Text tags are carried over.
    '-map',
    '0:a:0',
    '-map_metadata',
    '0',
    ...(o.sampleRate === 'original' ? [] : ['-ar', String(o.sampleRate)]),
    ...(o.channels === 'original' ? [] : ['-ac', o.channels === 'mono' ? '1' : '2']),
    ...codecArgs(o),
    '-y',
    output,
  ]
}

/** `song.wav` to `song.mp3`; same-format re-encodes become `song-converted.mp3`. */
export function outputFileName(inputName: string, format: AudioFormat): string {
  const dot = inputName.lastIndexOf('.')
  const base = dot > 0 ? inputName.slice(0, dot) : inputName
  const extension = formats[format].extension
  const sameExtension = dot > 0 && inputName.slice(dot + 1).toLowerCase() === extension
  return `${base}${sameExtension ? '-converted' : ''}.${extension}`
}

/**
 * Expected output size in bytes, when it can be known from the options alone:
 * constant bitrate (MP3, AAC) or PCM with a known rate and channel count.
 */
export function estimateOutputBytes(
  durationSeconds: number,
  o: ConvertOptions,
): number | undefined {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return undefined
  if (o.format === 'mp3') return (o.mp3Bitrate * 1000 * durationSeconds) / 8
  if (o.format === 'm4a' && o.m4aCodec === 'aac') return (o.aacBitrate * 1000 * durationSeconds) / 8
  if (o.format === 'wav' && o.sampleRate !== 'original' && o.channels !== 'original') {
    const bytesPerSample = o.wavDepth === 's16' ? 2 : o.wavDepth === 's24' ? 3 : 4
    const channelCount = o.channels === 'mono' ? 1 : 2
    return durationSeconds * o.sampleRate * channelCount * bytesPerSample
  }
  return undefined
}

/**
 * Two option sets give the same file when they give the same ffmpeg command,
 * so a finished result stays valid if only unrelated options changed.
 */
export function sameOutput(a: ConvertOptions, b: ConvertOptions): boolean {
  return buildConvertArgs('i', 'o', a).join(' ') === buildConvertArgs('i', 'o', b).join(' ')
}

/** Makes output names unique within a batch: `song.mp3`, `song (2).mp3`. */
export function dedupeNames(names: string[]): string[] {
  const seen = new Map<string, number>()
  return names.map((name) => {
    const key = name.toLowerCase()
    const count = (seen.get(key) ?? 0) + 1
    seen.set(key, count)
    if (count === 1) return name
    const dot = name.lastIndexOf('.')
    return dot > 0 ? `${name.slice(0, dot)} (${count})${name.slice(dot)}` : `${name} (${count})`
  })
}
