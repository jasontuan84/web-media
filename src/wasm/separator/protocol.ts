import type { CenterOptions } from '@/lib/dsp/center'
import type { KeyAnalysis } from '@/lib/dsp/key'

export type Backend = 'webgpu' | 'wasm'
export type Engine = 'ai' | 'fast'
/** How the music stem is made from the AI stems. */
export type MusicMethod = 'add' | 'minus'

export interface AiOptions {
  /** Overlap between chunks, 0.25 standard, 0.5 smoother. */
  overlap: number
  /** Extra passes with shifted input, averaged (Demucs "shifts"). */
  passes: number
  music: MusicMethod
}

export interface SeparateRequest {
  type: 'separate'
  id: number
  engine: Engine
  left: Float32Array
  right: Float32Array
  sampleRate: number
  ai: AiOptions
  fast: CenterOptions
  analyzeKey: boolean
}

export type ToWorker =
  | { type: 'load'; model: ArrayBuffer; device: 'auto' | 'cpu' }
  | SeparateRequest
  | { type: 'cancel'; id: number }

export type FromWorker =
  | { type: 'loaded'; backend: Backend; threads: number }
  | {
      type: 'progress'
      id: number
      stage: 'separating' | 'analyzing'
      ratio: number
    }
  | {
      type: 'done'
      id: number
      vocals: [Float32Array, Float32Array]
      music: [Float32Array, Float32Array]
      key: KeyAnalysis | null
    }
  | { type: 'cancelled'; id: number }
  | { type: 'error'; id?: number; message: string }

/** HT-Demucs segment: 7.8 s at 44.1 kHz. */
export const SEGMENT = 343980
export const MODEL_RATE = 44100
