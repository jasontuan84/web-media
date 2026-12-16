/**
 * Export of the mix: settings, post-processing (mono, normalize) and the
 * encoder arguments. Pure parts are unit-tested.
 */
import { encodeWav, interleaveF32 } from '@/lib/dsp/wav'
import { ffmpegEngine } from '@/wasm'
import {
  type AacBitrate,
  type AudioFormat,
  codecArgs,
  defaultOptions,
  formats,
  type Mp3Bitrate,
} from '../convert/formats'
import { renderMix } from './engine'
import type { Project } from './project'
import type { Source } from './sources'

export type BitDepth = 16 | 24

export interface ExportSettings {
  fileName: string
  format: AudioFormat
  mp3Bitrate: Mp3Bitrate
  aacBitrate: AacBitrate
  /** WAV and FLAC. */
  bitDepth: BitDepth
  sampleRate: 44100 | 48000
  channels: 'stereo' | 'mono'
  /** Scale the mix so its loudest peak sits at -1 dBFS. */
  normalize: boolean
}

export const defaultExportSettings: ExportSettings = {
  fileName: 'My mix',
  format: 'mp3',
  mp3Bitrate: 320,
  aacBitrate: 256,
  bitDepth: 16,
  sampleRate: 48000,
  channels: 'stereo',
  normalize: false,
}

/** -1 dBFS: headroom so lossy encoders do not clip. */
export const NORMALIZE_PEAK = 10 ** (-1 / 20)

/** Downmixes to mono and normalizes as asked. Returns new arrays; the input is not touched. */
export function finishChannels(
  channels: Float32Array[],
  { mono, normalize }: { mono: boolean; normalize: boolean },
): Float32Array[] {
  let out: Float32Array[]
  if (mono && channels.length > 1) {
    const mixed = new Float32Array(channels[0].length)
    for (const data of channels)
      for (let i = 0; i < data.length; i++) mixed[i] += data[i] / channels.length
    out = [mixed]
  } else {
    out = channels.map((c) => c.slice())
  }
  if (normalize) {
    let peak = 0
    for (const data of out) for (const v of data) if (Math.abs(v) > peak) peak = Math.abs(v)
    if (peak > 0) {
      const scale = NORMALIZE_PEAK / peak
      for (const data of out) for (let i = 0; i < data.length; i++) data[i] *= scale
    }
  }
  return out
}

/** ffmpeg arguments encoding raw interleaved float32 into the chosen format. */
export function buildEncodeArgs(
  input: string,
  output: string,
  s: ExportSettings,
  channelCount: number,
): string[] {
  const depth = s.bitDepth === 24 ? 's24' : 's16'
  return [
    '-hide_banner',
    '-f',
    'f32le',
    '-ar',
    String(s.sampleRate),
    '-ac',
    String(channelCount),
    '-i',
    input,
    '-metadata',
    `title=${s.fileName}`,
    ...codecArgs({
      ...defaultOptions,
      format: s.format,
      mp3Bitrate: s.mp3Bitrate,
      aacBitrate: s.aacBitrate,
      wavDepth: depth,
      flacDepth: depth,
    }),
    '-y',
    output,
  ]
}

/** 16-bit WAV is written directly; everything else needs the ffmpeg engine. */
export const needsEncoder = (s: Pick<ExportSettings, 'format' | 'bitDepth'>) =>
  !(s.format === 'wav' && s.bitDepth === 16)

/** Expected file size in bytes, when it can be known up front. */
export function estimateBytes(duration: number, s: ExportSettings): number | undefined {
  if (duration <= 0) return undefined
  const channels = s.channels === 'mono' ? 1 : 2
  if (s.format === 'mp3') return (s.mp3Bitrate * 1000 * duration) / 8
  if (s.format === 'm4a') return (s.aacBitrate * 1000 * duration) / 8
  if (s.format === 'wav') return duration * s.sampleRate * channels * (s.bitDepth / 8)
  return undefined
}

/** "My mix" → "My mix.mp3"; strips characters file systems reject. */
export function exportFileName(s: Pick<ExportSettings, 'fileName' | 'format'>): string {
  const base =
    s.fileName
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Mix'
  return `${base}.${formats[s.format].extension}`
}

export type ExportStage = 'rendering' | 'encoding'

/** Renders and encodes the mix. */
export async function exportMix(
  project: Project,
  sources: Map<string, Source>,
  settings: ExportSettings,
  masterVolume: number,
  {
    signal,
    onStage,
    onProgress,
  }: {
    signal?: AbortSignal
    onStage?: (stage: ExportStage) => void
    onProgress?: (ratio: number) => void
  } = {},
): Promise<Blob> {
  onStage?.('rendering')
  const rendered = await renderMix(project, sources, settings.sampleRate, masterVolume)
  signal?.throwIfAborted()
  const channels = finishChannels([rendered.getChannelData(0), rendered.getChannelData(1)], {
    mono: settings.channels === 'mono',
    normalize: settings.normalize,
  })
  onStage?.('encoding')
  if (!needsEncoder(settings)) return encodeWav(channels, settings.sampleRate)

  const input = ffmpegEngine.uniqueName('raw')
  const output = ffmpegEngine.uniqueName(formats[settings.format].extension)
  const { files } = await ffmpegEngine.run(
    [{ name: input, data: interleaveF32(channels) }],
    buildEncodeArgs(input, output, settings, channels.length),
    [output],
    { signal, onProgress },
  )
  return new Blob([files[0].data as Uint8Array<ArrayBuffer>], {
    type: formats[settings.format].mimeTypes[0],
  })
}
