import type { Backend } from '../modelStore'

/** One frame to cut out: RGBA pixels at the model's input size (multiples of 32). */
export interface MatteRequest {
  type: 'matte'
  id: number
  rgba: Uint8ClampedArray<ArrayBuffer>
  width: number
  height: number
}

export type ToWorker = { type: 'load'; model: ArrayBuffer; device: 'auto' | 'cpu' } | MatteRequest

export type FromWorker =
  | { type: 'loaded'; backend: Backend; threads: number }
  /** The foreground mask, 0 (background) to 255 (subject), one byte per pixel at the input size. */
  | { type: 'matte'; id: number; mask: Uint8Array<ArrayBuffer> }
  | { type: 'error'; id?: number; message: string }
