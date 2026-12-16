/**
 * Vocal isolator settings and the pure helpers around them. Unit-tested.
 */
import type { CenterOptions } from '@/lib/dsp/center'
import { planChunks } from '@/lib/dsp/overlap'
import type { AiOptions, Backend, Engine, MusicMethod } from '@/wasm/separator/protocol'
import { MODEL_RATE, SEGMENT } from '@/wasm/separator/protocol'
import { type AudioFormat, codecArgs, defaultOptions, formats } from '../convert/formats'

export type Quality = 'standard' | 'high'
export type StemKind = 'vocals' | 'music'

export interface IsolatorSettings {
  engine: Engine
  /** AI: standard is one pass with 25% overlap; high is two shifted passes with 50%. */
  quality: Quality
  music: MusicMethod
  /** Fast: 0..100, how readily centered sound counts as vocal. */
  strength: number
  /** Fast: vocal band in Hz. */
  lowCut: number
  highCut: number
  detectKey: boolean
}

export const defaultSettings: IsolatorSettings = {
  engine: 'ai',
  quality: 'standard',
  music: 'add',
  strength: 60,
  lowCut: 150,
  highCut: 12000,
  detectKey: true,
}

/** Longest file we accept: separation keeps several full-length float copies in memory. */
export const MAX_SECONDS = 30 * 60

const QUALITY: Record<Quality, { overlap: number; passes: number }> = {
  standard: { overlap: 0.25, passes: 1 },
  high: { overlap: 0.5, passes: 2 },
}

export const aiOptions = (s: IsolatorSettings): AiOptions => ({
  ...QUALITY[s.quality],
  music: s.music,
})

export const fastOptions = (s: IsolatorSettings): CenterOptions => ({
  strength: s.strength / 100,
  lowCut: s.lowCut,
  highCut: s.highCut,
})

/** Model runs needed for a track of `seconds`. */
export function chunkCount(seconds: number, quality: Quality): number {
  const { overlap, passes } = QUALITY[quality]
  const samples = Math.ceil(seconds * MODEL_RATE)
  return planChunks(samples, SEGMENT, overlap).length * passes
}

/**
 * Rough processing time in seconds. Measured: ~4 s per chunk on a 4-thread
 * CPU, about 4x faster on a GPU. The Fast engine runs ~60x real time.
 */
export function estimateSeconds(
  seconds: number,
  settings: IsolatorSettings,
  backend: Backend = 'wasm',
): number {
  if (settings.engine === 'fast') return Math.max(1, seconds / 60)
  return chunkCount(seconds, settings.quality) * (backend === 'webgpu' ? 1 : 4)
}

const STEM_LABEL: Record<StemKind, string> = { vocals: 'Vocals', music: 'Music' }

/** "Song (Vocals).mp3" */
export function stemFileName(inputName: string, stem: StemKind, format: AudioFormat): string {
  const base = inputName.replace(/\.[^./\\]+$/, '') || 'audio'
  return `${base} (${STEM_LABEL[stem]}).${formats[format].extension}`
}

/** ffmpeg arguments encoding raw stereo float32 at 44.1 kHz into `format`. */
export function buildStemExportArgs(input: string, output: string, format: AudioFormat): string[] {
  return [
    '-hide_banner',
    '-f',
    'f32le',
    '-ar',
    String(MODEL_RATE),
    '-ac',
    '2',
    '-i',
    input,
    // Stems are worth the highest MP3 bitrate; the rest uses the converter's defaults.
    ...codecArgs({ ...defaultOptions, format, mp3Bitrate: 320 }),
    output,
  ]
}

/** Settings that change the separation result (export format does not). */
export const resultKey = (s: IsolatorSettings) =>
  s.engine === 'ai'
    ? `ai|${s.quality}|${s.music}|${s.detectKey}`
    : `fast|${s.strength}|${s.lowCut}|${s.highCut}|${s.detectKey}`
