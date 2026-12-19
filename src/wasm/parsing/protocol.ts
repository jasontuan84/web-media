import type { Backend } from '../modelStore'

/** Lays the result's outfit over the template; both are drawn at width × height. */
export interface KeepRequest {
  type: 'keep'
  id: number
  template: ImageBitmap
  result: ImageBitmap
  /** The outfit photo: shoes, a bag or a hat are taken only when it shows them. */
  outfit?: ImageBitmap
  width: number
  height: number
  /** Type of the image sent back. */
  format: 'image/png' | 'image/jpeg'
}

export type ToWorker = { type: 'load'; model: ArrayBuffer } | KeepRequest

export type FromWorker =
  | { type: 'loaded'; backend: Backend; threads: number }
  /** The merged image, or no blob when the result showed no clothes to take. */
  | { type: 'kept'; id: number; blob?: Blob }
  | { type: 'error'; id?: number; message: string }
