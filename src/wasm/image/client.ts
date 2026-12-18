/**
 * Main-thread side of the image converter. Two workers run the same script:
 * one reads files as they are added (size, thumbnail), the other converts, so
 * a long AVIF encode never holds up the thumbnails. Each runs one job at a
 * time, which keeps memory to one decoded picture per worker.
 */

import {
  backgroundColor,
  type ConvertOptions,
  codedSize,
  formats,
  heicEncodeArgs,
  type ImageFormat,
  qualityTable,
} from '@/tools/image/convert/formats'
import { muxHeif, parseHevcStill } from '@/tools/image/convert/heif'
import { ffmpegThreadedEngine } from '../ffmpeg/engine'
import type { EncodeSettings, FromWorker, ToWorker } from './protocol'

/** A worker failed in a way the UI explains differently. */
export class ImageError extends Error {
  readonly kind: 'decode' | 'memory' | 'encode'
  constructor(kind: 'decode' | 'memory' | 'encode', message: string) {
    super(message)
    this.name = 'ImageError'
    this.kind = kind
  }
}

type Payload =
  | Omit<Extract<ToWorker, { type: 'inspect' }>, 'id'>
  | Omit<Extract<ToWorker, { type: 'encode' }>, 'id'>

class WorkerLane {
  private worker: Worker | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private nextId = 0

  private get(): Worker {
    this.worker ??= new Worker(new URL('./image.worker.ts', import.meta.url), { type: 'module' })
    return this.worker
  }

  /** Aborting terminates the worker: the next job starts a fresh one. */
  run(payload: Payload, signal?: AbortSignal): Promise<FromWorker> {
    const job = this.queue.then(
      () =>
        new Promise<FromWorker>((resolve, reject) => {
          if (signal?.aborted) return reject(new DOMException('Cancelled', 'AbortError'))
          const id = ++this.nextId
          const worker = this.get()
          const finish = () => {
            worker.removeEventListener('message', onMessage)
            worker.removeEventListener('error', onError)
            signal?.removeEventListener('abort', onAbort)
          }
          const onMessage = (event: MessageEvent<FromWorker>) => {
            if (event.data.id !== id) return
            finish()
            const m = event.data
            if (m.type === 'error') reject(new ImageError(m.kind, m.message))
            else resolve(m)
          }
          const onError = (event: ErrorEvent) => {
            finish()
            this.worker?.terminate()
            this.worker = null
            reject(new ImageError('memory', event.message || 'The image worker crashed'))
          }
          const onAbort = () => {
            finish()
            this.worker?.terminate()
            this.worker = null
            reject(new DOMException('Cancelled', 'AbortError'))
          }
          worker.addEventListener('message', onMessage)
          worker.addEventListener('error', onError)
          signal?.addEventListener('abort', onAbort)
          worker.postMessage({ ...payload, id } as ToWorker)
        }),
    )
    this.queue = job.catch(() => undefined)
    return job
  }
}

const reader = new WorkerLane()
const converter = new WorkerLane()

export interface ImageInfo {
  format: ImageFormat
  width: number
  height: number
  alpha: boolean
  animated: boolean
  thumb: Blob
}

/** Reads the real format (from the bytes), the size and a thumbnail. */
export async function inspectImage(file: File, thumbSize = 224): Promise<ImageInfo> {
  const m = await reader.run({ type: 'inspect', file, thumbSize })
  if (m.type !== 'inspected' || !m.format) throw new ImageError('decode', 'Unknown image')
  return {
    format: m.format,
    width: m.width,
    height: m.height,
    alpha: m.alpha,
    animated: m.animated,
    thumb: m.thumb,
  }
}

export interface ConvertRequest {
  file: File
  source: ImageFormat
  width: number
  height: number
  options: ConvertOptions
  signal?: AbortSignal
  /** Reported for HEIC, the only slow step that can measure itself. */
  onProgress?: (ratio: number) => void
}

export async function convertImage(request: ConvertRequest): Promise<Blob> {
  const { file, source, width, height, options, signal } = request
  const quality = qualityTable[options.quality]
  const settings: EncodeSettings = {
    target: options.format,
    width,
    height,
    quality:
      options.format === 'avif'
        ? quality.avif
        : options.format === 'webp'
          ? quality.webp
          : quality.jpeg,
    background: backgroundColor[options.background],
  }
  const m = await converter.run({ type: 'encode', file, source, settings }, signal)
  if (m.type === 'encoded') return m.blob
  if (m.type !== 'pixels') throw new ImageError('encode', 'Unexpected reply from the worker')

  // HEIC: libx265 in ffmpeg.wasm makes the HEVC picture, heif.ts wraps it.
  // The threaded core, because libx265 hangs in the single-thread one.
  const input = ffmpegThreadedEngine.uniqueName('rgba')
  const output = ffmpegThreadedEngine.uniqueName('hevc')
  const run = await ffmpegThreadedEngine.run(
    [{ name: input, data: new Uint8Array(m.rgba) }],
    heicEncodeArgs(input, output, m.width, m.height, options.quality),
    [output],
    { signal, onProgress: request.onProgress },
  )
  const coded = codedSize(m.width, m.height)
  const heif = muxHeif(parseHevcStill(run.files[0].data), {
    codedWidth: coded.width,
    codedHeight: coded.height,
    width: m.width,
    height: m.height,
    brand: options.heicExtension === 'heif' ? 'mif1' : 'heic',
  })
  return new Blob([heif as Uint8Array<ArrayBuffer>], {
    type: formats.heic.mimeTypes[options.heicExtension === 'heif' ? 1 : 0],
  })
}
