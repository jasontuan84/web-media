/**
 * Pure logic for the audio splitter: parts, time parsing, video
 * audio extraction and per-part ffmpeg arguments. Unit-tested.
 */
import { type AudioFormat, codecArgs, defaultOptions, formats } from '../convert/formats'

/** Shortest part allowed, in seconds. */
export const MIN_PART = 0.1

export interface Part {
  /** Stable for the same start and end, so cached exports stay matched. */
  id: string
  start: number
  end: number
}

const round = (t: number) => Math.round(t * 1000) / 1000
export const partId = (start: number, end: number) => `${round(start)}-${round(end)}`

/** Clamps a range into the file and keeps it at least MIN_PART long. */
export function clampRange(start: number, end: number, duration: number) {
  const s = Math.min(Math.max(0, start), Math.max(0, duration - MIN_PART))
  const e = Math.min(Math.max(end, s + MIN_PART), duration)
  return { start: round(s), end: round(e) }
}

/**
 * Parses "75", "1:15", "1:15.5", "01:02:03.250" or "1m15.5s" into seconds.
 * Returns undefined for anything else.
 */
export function parseTime(text: string): number | undefined {
  const value = text.trim()
  if (!value) return undefined
  const units = value.match(/^(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+(?:\.\d+)?)s)?$/i)
  if (units && /[hms]/i.test(value)) {
    return Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0)
  }
  const parts = value.split(':')
  if (
    parts.length > 3 ||
    !parts.every((p, i) => (i === parts.length - 1 ? /^\d+(\.\d+)?$/ : /^\d+$/).test(p))
  ) {
    return undefined
  }
  return parts.reduce((total, p) => total * 60 + Number(p), 0)
}

/** 75.5 → "1:15.500"; with hours "1:02:03.250"; `ms: false` drops the decimals. */
export function formatTime(seconds: number, { ms = true } = {}): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0)
  const totalMs = Math.round(safe * 1000)
  const h = Math.floor(totalMs / 3_600_000)
  const m = Math.floor((totalMs % 3_600_000) / 60_000)
  const s = Math.floor((totalMs % 60_000) / 1000)
  const frac = ms ? `.${String(totalMs % 1000).padStart(3, '0')}` : ''
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}${frac}` : `${m}:${ss}${frac}`
}

const TICK_STEPS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600]

/** Ruler step so labels sit at least `minSpacing` pixels apart. */
export function tickStep(duration: number, width: number, minSpacing = 80): number {
  if (duration <= 0 || width <= 0) return 1
  const perPixel = duration / width
  return TICK_STEPS.find((step) => step / perPixel >= minSpacing) ?? 3600
}

/* Video: get a working audio file out of it. */

export interface ExtractionPlan {
  /** Format of the extracted working file. */
  format: AudioFormat
  /** True when the stream is copied as is (fast, lossless). */
  copy: boolean
}

/** Copy the audio stream when a supported container takes it, else encode FLAC. */
export function extractionPlan(codec: string | undefined): ExtractionPlan {
  switch (codec) {
    case 'aac':
    case 'alac':
      return { format: 'm4a', copy: true }
    case 'mp3':
      return { format: 'mp3', copy: true }
    case 'flac':
      return { format: 'flac', copy: true }
    case 'pcm_s16le':
    case 'pcm_s24le':
    case 'pcm_f32le':
      return { format: 'wav', copy: true }
    default:
      return { format: 'flac', copy: false }
  }
}

const copyArgs: Record<AudioFormat, string[]> = {
  mp3: ['-c:a', 'copy', '-f', 'mp3'],
  m4a: ['-c:a', 'copy', '-movflags', '+faststart', '-f', 'ipod'],
  wav: ['-c:a', 'copy', '-f', 'wav'],
  flac: ['-c:a', 'copy', '-f', 'flac'],
}

export function buildExtractArgs(input: string, output: string, plan: ExtractionPlan): string[] {
  return [
    '-hide_banner',
    '-i',
    input,
    '-vn',
    '-map',
    '0:a:0',
    '-map_metadata',
    '0',
    ...(plan.copy ? copyArgs[plan.format] : codecArgs({ ...defaultOptions, format: 'flac' })),
    '-y',
    output,
  ]
}

/* Export. */

/** 'source' keeps the working file's format and codec; others re-encode. */
export type SplitTarget = 'source' | AudioFormat

/**
 * Arguments that keep the source's codec. Lossy streams (MP3, AAC) are copied:
 * no quality loss, cuts land on the nearest frame (about 25 ms). Lossless ones
 * are re-encoded with the same codec instead: identical audio, sample-accurate
 * cuts and a correct header (a copied FLAC keeps the full file's length).
 */
export function sourceArgs(source: AudioFormat, codec?: string): string[] {
  if (source === 'wav') {
    return ['-c:a', codec?.startsWith('pcm_') ? codec : 'pcm_s16le', '-f', 'wav']
  }
  if (source === 'flac') return ['-c:a', 'flac', '-f', 'flac']
  if (source === 'm4a' && codec === 'alac') {
    return ['-c:a', 'alac', '-movflags', '+faststart', '-f', 'ipod']
  }
  return copyArgs[source]
}

export const targetFormat = (target: SplitTarget, source: AudioFormat): AudioFormat =>
  target === 'source' ? source : target

export function buildPartArgs(
  input: string,
  output: string,
  part: Pick<Part, 'start' | 'end'>,
  source: AudioFormat,
  target: SplitTarget,
  sourceCodec?: string,
): string[] {
  const keep = target === 'source' || target === source
  return [
    '-hide_banner',
    // Input-side seeking: jumps straight to the part instead of decoding up to it.
    '-ss',
    part.start.toFixed(3),
    '-t',
    (part.end - part.start).toFixed(3),
    '-i',
    input,
    '-map',
    '0:a:0',
    '-map_metadata',
    '0',
    ...(keep ? sourceArgs(source, sourceCodec) : codecArgs({ ...defaultOptions, format: target })),
    '-y',
    output,
  ]
}

/** "Song.mp3", part 3 of 12 → "Song - part 03.mp3". */
export function partFileName(
  sourceName: string,
  index: number,
  total: number,
  format: AudioFormat,
) {
  const dot = sourceName.lastIndexOf('.')
  const base = dot > 0 ? sourceName.slice(0, dot) : sourceName
  const digits = Math.max(2, String(total).length)
  return `${base} - part ${String(index + 1).padStart(digits, '0')}.${formats[format].extension}`
}
