/**
 * Pure logic for pulling frames out of a video: how the video is cut into
 * chunks, the ffmpeg arguments per chunk, and reading the results back.
 * No React, no WASM, so it is unit-tested.
 */

export type FrameMode = 'keyframes' | 'scene' | 'interval'

export interface FrameSettings {
  mode: FrameMode
  /** Seconds between frames in interval mode. */
  interval: number
}

export const defaultFrameSettings: FrameSettings = { mode: 'keyframes', interval: 5 }

/** Past this many frames extraction stops: memory and the grid stay usable. */
export const MAX_FRAMES = 300

/** Scene score (0..1) above which a frame counts as a new shot. */
export const SCENE_THRESHOLD = 0.3

/** High enough to look like the source when saved as JPG or PNG later. */
export const WEBP_QUALITY = 92

export const intervalOptions = [1, 2, 5, 10, 30] as const

export interface Chunk {
  start: number
  duration: number
}

/**
 * Splits the video so frames show up while extraction runs, and so it can be
 * cancelled without losing what is done. Modes that decode every frame get
 * shorter chunks. Interval chunks are whole multiples of the interval, so the
 * spacing stays even across chunk boundaries.
 */
export function planChunks(duration: number, settings: FrameSettings): Chunk[] {
  if (!Number.isFinite(duration) || duration <= 0) return [{ start: 0, duration: 0 }]
  let size: number
  if (settings.mode === 'keyframes') size = 60
  else if (settings.mode === 'scene') size = 20
  else size = Math.max(1, Math.ceil(30 / settings.interval)) * settings.interval
  const chunks: Chunk[] = []
  for (let start = 0; start < duration - 0.001; start += size) {
    chunks.push({ start: round(start), duration: round(Math.min(size, duration - start)) })
  }
  return chunks
}

/** Which frames a chunk keeps, as an ffmpeg `select` expression, if any. */
function selectFilter(settings: FrameSettings, first: boolean): string | undefined {
  if (settings.mode === 'scene') {
    // The very first frame has no previous one to differ from: keep it.
    return first
      ? `select='eq(n,0)+gt(scene,${SCENE_THRESHOLD})'`
      : `select='gt(scene,${SCENE_THRESHOLD})'`
  }
  if (settings.mode === 'interval') {
    return `select='isnan(prev_selected_t)+gte(t-prev_selected_t,${settings.interval - 0.001})'`
  }
  return undefined
}

/**
 * ffmpeg arguments writing one chunk's frames as a stream of WebP images into
 * one file (the number of frames is not known in advance). `showinfo` logs
 * each kept frame's time, relative to the chunk start.
 *
 * WebP, not JPEG: the mjpeg encoder hangs in the ffmpeg.wasm build we ship,
 * even for a single frame. libwebp is fast there and far smaller than PNG.
 */
export function buildFrameArgs(
  input: string,
  output: string,
  chunk: Chunk,
  settings: FrameSettings,
): string[] {
  const filters = [selectFilter(settings, chunk.start === 0), 'showinfo'].filter(Boolean)
  return [
    '-hide_banner',
    // Keyframe mode decodes only the keyframes: by far the fastest.
    ...(settings.mode === 'keyframes' ? ['-skip_frame', 'nokey'] : []),
    ...(chunk.start > 0 ? ['-ss', String(chunk.start)] : []),
    ...(chunk.duration > 0 ? ['-t', String(chunk.duration)] : []),
    '-i',
    input,
    '-map',
    '0:v:0',
    '-an',
    '-sn',
    '-vf',
    filters.join(','),
    // One output image per kept frame, never duplicated or dropped.
    '-fps_mode',
    'passthrough',
    '-c:v',
    'libwebp',
    '-quality',
    String(WEBP_QUALITY),
    '-f',
    'image2pipe',
    '-y',
    output,
  ]
}

/**
 * A chunk where no frame was kept makes ffmpeg exit with an error (its
 * encoder never opens). That is an empty result, not a failure.
 */
export function isEmptyChunkFailure(log: string[]): boolean {
  // Wording differs between ffmpeg versions: the wasm core is older than most.
  const signs = ['received no packets', 'Could not open encoder before EOF', 'nothing was encoded']
  return log.some((line) => signs.some((sign) => line.includes(sign)))
}

/** The frame time `showinfo` logs, or undefined for any other line. */
export function parseShowinfoTime(line: string): number | undefined {
  if (!line.includes('showinfo')) return undefined
  const match = line.match(/pts_time:\s*(-?\d+(?:\.\d+)?(?:e-?\d+)?)/)
  return match ? Number(match[1]) : undefined
}

/**
 * Splits concatenated WebP images (ffmpeg's image2pipe output) into single
 * files. Each is a RIFF container whose header gives its exact length.
 */
export function splitWebpStream(data: Uint8Array): Uint8Array[] {
  const images: Uint8Array[] = []
  const tag = (at: number, text: string) =>
    [...text].every((c, i) => data[at + i] === c.charCodeAt(0))
  let i = 0
  while (i + 12 <= data.length) {
    if (!tag(i, 'RIFF') || !tag(i + 8, 'WEBP')) break
    const size =
      (data[i + 4] | (data[i + 5] << 8) | (data[i + 6] << 16) | (data[i + 7] << 24)) >>> 0
    // RIFF chunks are padded to an even length.
    const end = i + 8 + size + (size % 2)
    if (end > data.length) break
    images.push(data.subarray(i, i + 8 + size))
    i = end
  }
  return images
}

/** 42.25 → "00m42s250"; past an hour "1h02m05s000". Sorts in time order. */
export function frameStamp(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000))
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  const rest = ms % 1000
  const pad = (n: number, w = 2) => String(n).padStart(w, '0')
  return `${h > 0 ? `${h}h` : ''}${pad(m)}m${pad(s)}s${pad(rest, 3)}`
}

export function baseName(fileName: string): string {
  const dot = fileName.lastIndexOf('.')
  return dot > 0 ? fileName.slice(0, dot) : fileName
}

/** `trip.mp4` at 42.25 s → `trip - 00m42s250.jpg`. */
export function frameFileName(videoName: string, seconds: number, extension: string): string {
  return `${baseName(videoName)} - ${frameStamp(seconds)}.${extension}`
}

/** Index of the last frame at or before `time` in a time-sorted list, or -1. */
export function frameAt(times: number[], time: number): number {
  let lo = 0
  let hi = times.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (times[mid] <= time + 0.01) {
      found = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  return found
}

const round = (n: number) => Math.round(n * 1000) / 1000
