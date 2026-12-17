import type { Backend } from '../modelStore'
import type { Segment } from './core'

export type ToWorker =
  | {
      type: 'load'
      /** encoder, decoder, tokenizer.json, config.json, generation_config.json */
      files: ArrayBuffer[]
      device: 'auto' | 'cpu'
    }
  | {
      type: 'transcribe'
      id: number
      /** 16 kHz mono. */
      audio: Float32Array<ArrayBuffer>
      language?: string
    }
  | { type: 'stop'; id: number }

export type FromWorker =
  | { type: 'loaded'; backend: Backend; threads: number }
  | { type: 'progress'; id: number; done: number; total: number }
  | { type: 'segments'; id: number; segments: Segment[] }
  | { type: 'done'; id: number; language: string; segments: Segment[] }
  | { type: 'error'; id?: number; message: string; aborted?: boolean }
