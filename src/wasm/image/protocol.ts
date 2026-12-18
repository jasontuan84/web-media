import type { ImageFormat } from '@/tools/image/convert/formats'

export interface EncodeSettings {
  target: ImageFormat
  width: number
  height: number
  /** 0..1 for JPEG and WebP, 0..100 for AVIF. Unused by PNG, GIF and HEIC. */
  quality: number
  /** CSS colour painted under transparent pixels when the target has no alpha. */
  background: string
}

export type ToWorker =
  | { type: 'inspect'; id: number; file: Blob; thumbSize: number }
  | { type: 'encode'; id: number; file: Blob; source: ImageFormat; settings: EncodeSettings }

export type FromWorker =
  | {
      type: 'inspected'
      id: number
      format: ImageFormat | null
      width: number
      height: number
      alpha: boolean
      animated: boolean
      thumb: Blob
    }
  /** HEIC is returned as raw RGBA: its encoder is ffmpeg, on the main thread. */
  | { type: 'encoded'; id: number; blob: Blob }
  | { type: 'pixels'; id: number; rgba: ArrayBuffer; width: number; height: number }
  | { type: 'error'; id: number; kind: 'decode' | 'memory' | 'encode'; message: string }
