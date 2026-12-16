import { ffmpegEngine } from '@/wasm'

/**
 * The browser decodes to 32-bit float at full rate: an hour of stereo is
 * about 1.3 GB. Past these limits ffmpeg makes a small mono copy instead.
 */
const BROWSER_MAX_BYTES = 150 * 1024 * 1024
const BROWSER_MAX_SECONDS = 20 * 60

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

/** Low-rate mono decode through ffmpeg; the file is mounted, not copied. */
async function decodeWithFFmpeg(
  file: Blob,
  extension: string,
  rate: number,
): Promise<Float32Array[]> {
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
      '1',
      '-ar',
      String(rate),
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
  { duration }: { duration?: number } = {},
): Promise<Float32Array | undefined> {
  const long = (duration ?? 0) > BROWSER_MAX_SECONDS || file.size > BROWSER_MAX_BYTES
  if (!long) {
    try {
      return peaksFromSamples(await decodeInBrowser(file), bars)
    } catch {
      // Fall through to ffmpeg (e.g. FLAC in some Safari versions).
    }
  }
  try {
    // 2 kHz is plenty for the shape of a long file and keeps an hour near 29 MB.
    return peaksFromSamples(await decodeWithFFmpeg(file, extension, long ? 2000 : 8000), bars)
  } catch {
    return undefined
  }
}
