import { deinterleave } from '@/lib/dsp/wav'
import { parseProbe } from '@/lib/probe'
import { ffmpegEngine } from '@/wasm'
import { formats } from '../convert/formats'
import { buildExtractArgs, extractionPlan } from '../split/split'

/** Every source is decoded at this rate, so clips from different files line up exactly. */
export const SAMPLE_RATE = 48_000
/** Waveform resolution: peak values per second of audio. */
export const PEAK_RATE = 200
/** Decoded audio costs ~23 MB per stereo minute: keep a project within memory. */
const MAX_SECONDS = 60 * 60
const MAX_BYTES = 1024 * 1024 * 1024

const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', '3gp', 'ogv', 'mpg', 'mpeg']

/** Videos get their audio extracted first; the video itself is never decoded. */
export function isVideoFile(file: { name: string; type: string }): boolean {
  return file.type.startsWith('video/') || VIDEO_EXTENSIONS.includes(extensionOf(file.name))
}

export interface Source {
  id: string
  name: string
  buffer: AudioBuffer
  duration: number
  /** Max absolute sample per 1/PEAK_RATE s, 0..1, not normalized: quiet files look quiet. */
  peaks: Float32Array
  /** The audio was extracted from a video. */
  fromVideo: boolean
}

export type LoadStage = 'extracting' | 'decoding'

export class SourceError extends Error {}

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() || 'bin'

/** Max absolute value per bin across channels. */
export function computePeaks(channels: Float32Array[], sampleRate: number, rate = PEAK_RATE) {
  const length = channels[0]?.length ?? 0
  const size = Math.max(1, Math.round(sampleRate / rate))
  const bins = Math.ceil(length / size)
  const peaks = new Float32Array(bins)
  for (const data of channels) {
    for (let bin = 0; bin < bins; bin++) {
      const end = Math.min(length, (bin + 1) * size)
      let max = peaks[bin]
      for (let i = bin * size; i < end; i++) {
        const v = data[i] < 0 ? -data[i] : data[i]
        if (v > max) max = v
      }
      peaks[bin] = Math.min(1, max)
    }
  }
  return peaks
}

async function decodeInBrowser(file: Blob): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, 1, SAMPLE_RATE)
  return context.decodeAudioData(await file.arrayBuffer())
}

/** Fallback for what the browser cannot decode (most videos in Safari, Opus in MKV…). */
async function decodeWithFFmpeg(
  file: Blob,
  extension: string,
  signal?: AbortSignal,
): Promise<AudioBuffer> {
  const input = ffmpegEngine.uniqueName(extension)
  const output = ffmpegEngine.uniqueName('raw')
  const { files } = await ffmpegEngine.run(
    [{ name: input, data: file, mount: true }],
    [
      '-hide_banner',
      '-i',
      input,
      '-map',
      '0:a:0',
      '-ac',
      '2',
      '-ar',
      String(SAMPLE_RATE),
      '-f',
      'f32le',
      output,
    ],
    [output],
    { signal },
  )
  const bytes = files[0].data
  const samples = new Float32Array(
    bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength - (bytes.byteLength % 4),
    ),
  )
  const channels = deinterleave(samples, 2)
  if (!channels[0]?.length) throw new SourceError('No audio found in this file.')
  const buffer = new AudioBuffer({
    length: channels[0].length,
    numberOfChannels: 2,
    sampleRate: SAMPLE_RATE,
  })
  channels.forEach((data, i) => {
    buffer.copyToChannel(data as Float32Array<ArrayBuffer>, i)
  })
  return buffer
}

/**
 * Takes the audio track out of a video. The video is mounted, not copied, so
 * its size does not matter; the stream is copied as is when a supported
 * container takes it (fast, original quality), else encoded to FLAC.
 */
async function extractAudio(
  file: File,
  signal?: AbortSignal,
  onProgress?: (ratio: number) => void,
): Promise<{ audio: Blob; extension: string }> {
  const ext = extensionOf(file.name)
  const probe = parseProbe(await ffmpegEngine.inspect(file, ext, signal))
  if (!probe.audio) {
    throw new SourceError(
      probe.video
        ? `${file.name} has no audio track.`
        : `Could not read any audio in ${file.name}.`,
    )
  }
  const plan = extractionPlan(probe.audio.codec)
  const { extension, mimeTypes } = formats[plan.format]
  const input = ffmpegEngine.uniqueName(ext)
  const output = ffmpegEngine.uniqueName(extension)
  const { files } = await ffmpegEngine.run(
    [{ name: input, data: file, mount: true }],
    buildExtractArgs(input, output, plan),
    [output],
    { signal, onProgress },
  )
  return {
    audio: new Blob([files[0].data as Uint8Array<ArrayBuffer>], { type: mimeTypes[0] }),
    extension,
  }
}

/** Decodes an audio file, or the audio of a video, into memory for editing. */
export async function loadSource(
  id: string,
  file: File,
  {
    signal,
    onStage,
    onProgress,
  }: {
    signal?: AbortSignal
    onStage?: (stage: LoadStage) => void
    onProgress?: (ratio: number) => void
  } = {},
): Promise<Source> {
  const fromVideo = isVideoFile(file)
  let audio: Blob = file
  let extension = extensionOf(file.name)
  if (fromVideo) {
    onStage?.('extracting')
    try {
      ;({ audio, extension } = await extractAudio(file, signal, onProgress))
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof SourceError) throw error
      throw new SourceError(`Could not extract the audio from ${file.name}.`)
    }
  }
  if (audio.size > MAX_BYTES) throw new SourceError(`${file.name} is larger than 1 GB.`)

  onStage?.('decoding')
  let buffer: AudioBuffer
  try {
    buffer = await decodeInBrowser(audio)
  } catch {
    signal?.throwIfAborted()
    try {
      buffer = await decodeWithFFmpeg(audio, extension, signal)
    } catch (error) {
      signal?.throwIfAborted()
      if (error instanceof SourceError) throw error
      throw new SourceError(`Could not read any audio in ${file.name}.`)
    }
  }
  signal?.throwIfAborted()
  if (buffer.duration > MAX_SECONDS) {
    throw new SourceError(`${file.name} is longer than an hour, too long to edit in the browser.`)
  }
  const channels = Array.from({ length: Math.min(buffer.numberOfChannels, 2) }, (_, i) =>
    buffer.getChannelData(i),
  )
  return {
    id,
    name: file.name.replace(/\.[^.]+$/, ''),
    buffer,
    duration: buffer.duration,
    peaks: computePeaks(channels, buffer.sampleRate),
    fromVideo,
  }
}
