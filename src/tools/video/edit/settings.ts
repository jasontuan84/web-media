/**
 * Project settings of the video editor: frame shape and size, frame rate,
 * background and audio. Pure and unit-tested.
 */

export type Ratio = '9:16' | '16:9' | '1:1' | '4:5' | '4:3' | '21:9'
export type SizePreset = 'hd' | 'fhd'
export type FrameRate = 24 | 25 | 30 | 60
export type BackgroundKind = 'black' | 'blur' | 'color'
export type AudioBitrate = 128 | 192 | 256 | 320
export type SampleRate = 44100 | 48000

export interface ProjectSettings {
  ratio: Ratio
  size: SizePreset
  fps: FrameRate
  background: { kind: BackgroundKind; color: string }
  audio: { bitrate: AudioBitrate; sampleRate: SampleRate }
}

/** Short vertical video first: TikTok, Reels and Shorts all take 9:16 at 1080×1920. */
export const defaultSettings: ProjectSettings = {
  ratio: '9:16',
  size: 'fhd',
  fps: 30,
  background: { kind: 'blur', color: '#000000' },
  audio: { bitrate: 192, sampleRate: 48000 },
}

export interface RatioOption {
  value: Ratio
  w: number
  h: number
  use: string
}

export const ratios: RatioOption[] = [
  { value: '9:16', w: 9, h: 16, use: 'TikTok, Reels, Shorts' },
  { value: '16:9', w: 16, h: 9, use: 'YouTube, landscape' },
  { value: '1:1', w: 1, h: 1, use: 'Square post' },
  { value: '4:5', w: 4, h: 5, use: 'Instagram feed' },
  { value: '4:3', w: 4, h: 3, use: 'Classic' },
  { value: '21:9', w: 21, h: 9, use: 'Cinema wide' },
]

export const sizePresets: { value: SizePreset; label: string; short: number; tag: string }[] = [
  { value: 'hd', label: 'HD 720p', short: 720, tag: 'HD' },
  { value: 'fhd', label: 'Full HD 1080p', short: 1080, tag: 'FHD' },
]

export const frameRates: FrameRate[] = [24, 25, 30, 60]
export const audioBitrates: AudioBitrate[] = [128, 192, 256, 320]
export const sampleRates: SampleRate[] = [44100, 48000]

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)

/**
 * Frame size in pixels. The short side is 720 or 1080; the long side follows
 * the ratio, rounded to an even number since H.264 needs even sizes.
 */
export function frameSize(ratio: Ratio, size: SizePreset): { width: number; height: number } {
  const r = ratios.find((o) => o.value === ratio) ?? ratios[0]
  const short = sizePresets.find((s) => s.value === size)?.short ?? 1080
  if (r.w <= r.h) return { width: even(short), height: even((short * r.h) / r.w) }
  return { width: even((short * r.w) / r.h), height: even(short) }
}

export type VideoQuality = 'standard' | 'high' | 'max'

/** Video bitrate in Mbps for a 1080p (or 720p) frame at 30 fps. */
const BASE_MBPS: Record<SizePreset, Record<VideoQuality, number>> = {
  hd: { standard: 3, high: 5, max: 8 },
  fhd: { standard: 6, high: 10, max: 16 },
}

/**
 * Bitrate in bits per second: the base for the size, scaled by frame area
 * against the 9:16 frame of that size, and up by half at 60 fps.
 */
export function videoBitrate(
  settings: Pick<ProjectSettings, 'ratio' | 'size' | 'fps'>,
  quality: VideoQuality,
): number {
  const { width, height } = frameSize(settings.ratio, settings.size)
  const ref = frameSize('9:16', settings.size)
  const area = (width * height) / (ref.width * ref.height)
  const fps = settings.fps > 30 ? 1.5 : 1
  return Math.round(BASE_MBPS[settings.size][quality] * area * fps * 1_000_000)
}

/** Expected file size in bytes for `duration` seconds. */
export function estimateBytes(duration: number, videoBps: number, audioKbps: number): number {
  return Math.max(0, duration) * ((videoBps + audioKbps * 1000) / 8)
}
