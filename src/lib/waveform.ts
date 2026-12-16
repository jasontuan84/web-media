import { ffmpegEngine } from '@/wasm'

/** Above this size, decoding the whole file for a picture costs too much memory. */
const MAX_BYTES = 150 * 1024 * 1024

/** Reduces samples to `bars` peak values in 0..1, normalized to the loudest bar. */
export function peaksFromSamples(channels: Float32Array[], bars: number): Float32Array {
  const length = channels[0]?.length ?? 0
  const peaks = new Float32Array(bars)
  if (length === 0) return peaks
  const step = length / bars
  let loudest = 0
  for (let bar = 0; bar < bars; bar++) {
    const start = Math.floor(bar * step)
    const end = Math.max(start + 1, Math.floor((bar + 1) * step))
    let max = 0
    // Every sample would be slow on long files; 64 per bar is plenty for a picture.
    const stride = Math.max(1, Math.floor((end - start) / 64))
    for (const data of channels) {
      for (let i = start; i < end; i += stride) {
        const value = Math.abs(data[i])
        if (value > max) max = value
      }
    }
    peaks[bar] = max
    if (max > loudest) loudest = max
  }
  if (loudest > 0) for (let i = 0; i < bars; i++) peaks[i] /= loudest
  return peaks
}

async function decodeInBrowser(file: Blob): Promise<Float32Array[]> {
  const context = new OfflineAudioContext(1, 1, 44_100)
  const buffer = await context.decodeAudioData(await file.arrayBuffer())
  return Array.from({ length: Math.min(buffer.numberOfChannels, 2) }, (_, i) =>
    buffer.getChannelData(i),
  )
}

/** For formats the browser cannot decode (e.g. FLAC in some Safari versions). */
async function decodeWithFFmpeg(file: Blob, extension: string): Promise<Float32Array[]> {
  const input = ffmpegEngine.uniqueName(extension)
  const output = ffmpegEngine.uniqueName('raw')
  const { files } = await ffmpegEngine.run(
    [{ name: input, data: file }],
    [
      '-hide_banner',
      '-i',
      input,
      '-map',
      '0:a:0',
      '-ac',
      '1',
      '-ar',
      '8000',
      '-f',
      'f32le',
      output,
    ],
    [output],
  )
  const bytes = files[0].data
  return [new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4))]
}

/** Peak values for drawing a waveform, or undefined if the file cannot be decoded. */
export async function computePeaks(
  file: Blob,
  extension: string,
  bars = 160,
): Promise<Float32Array | undefined> {
  if (file.size > MAX_BYTES) return undefined
  try {
    return peaksFromSamples(await decodeInBrowser(file), bars)
  } catch {
    try {
      return peaksFromSamples(await decodeWithFFmpeg(file, extension), bars)
    } catch {
      return undefined
    }
  }
}
