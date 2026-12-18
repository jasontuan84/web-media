/// <reference lib="webworker" />
/**
 * Image worker: decodes any supported image, scales it, and encodes it again.
 *
 * Decoding uses the browser first (createImageBitmap, which also applies the
 * EXIF orientation) and falls back to WASM where the browser cannot read the
 * format: libheif for HEIC/HEIF outside Safari, libavif for AVIF on old
 * browsers. Encoding uses OffscreenCanvas for JPEG, PNG and WebP, libavif for
 * AVIF, libwebp where the browser has no WebP encoder (Safari), and gifenc
 * for GIF. HEIC pixels go back to the main thread, where ffmpeg encodes them.
 *
 * Every codec library is imported on first use, so a JPEG to PNG job never
 * downloads AVIF or HEIF code.
 */

import type { HeifImage } from 'libheif-js/libheif-wasm/libheif-bundle.mjs'
import { formats, type ImageFormat, isAnimated, sniffFormat } from '@/tools/image/convert/formats'
import type { EncodeSettings, FromWorker, ToWorker } from './protocol'

declare const self: DedicatedWorkerGlobalScope

const post = (message: FromWorker, transfer: Transferable[] = []) =>
  self.postMessage(message, transfer)

class DecodeError extends Error {}

let heifDecoder: Promise<{ decode(data: Uint8Array): HeifImage[] }> | undefined

function getHeifDecoder() {
  heifDecoder ??= import('libheif-js/libheif-wasm/libheif-bundle.mjs').then(async (mod) => {
    const libheif = await mod.default()
    return new libheif.HeifDecoder()
  })
  return heifDecoder
}

async function decodeHeif(bytes: Uint8Array): Promise<ImageData> {
  const images = (await getHeifDecoder()).decode(bytes)
  const image = images.find((i) => i.is_primary()) ?? images[0]
  if (!image) throw new DecodeError('No image in this HEIF file')
  const width = image.get_width()
  const height = image.get_height()
  const pixels = await new Promise<Uint8ClampedArray>((resolve, reject) =>
    image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, (result) =>
      result ? resolve(result.data) : reject(new DecodeError('libheif could not decode')),
    ),
  )
  for (const i of images) i.free()
  return new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, width, height)
}

async function decodeAvif(bytes: Uint8Array): Promise<ImageData> {
  const { default: decode } = await import('@jsquash/avif/decode')
  const image = await decode(bytes.slice().buffer)
  if (!image) throw new DecodeError('libavif could not decode')
  return image
}

/** The full-size picture, upright. */
async function decode(file: Blob, bytes: Uint8Array, format: ImageFormat): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file)
  } catch (error) {
    if (format === 'heic') return createImageBitmap(await decodeHeif(bytes))
    if (format === 'avif') return createImageBitmap(await decodeAvif(bytes))
    throw new DecodeError(String(error))
  }
}

/** Draws the picture at the given size, over a background if one is given. */
async function render(
  bitmap: ImageBitmap,
  width: number,
  height: number,
  background?: string,
): Promise<OffscreenCanvas> {
  let source = bitmap
  if (width !== bitmap.width || height !== bitmap.height) {
    // The browser's own high-quality scaler beats a single drawImage on big reductions.
    try {
      source = await createImageBitmap(bitmap, {
        resizeWidth: width,
        resizeHeight: height,
        resizeQuality: 'high',
      })
    } catch {
      source = bitmap
    }
  }
  const canvas = new OffscreenCanvas(width, height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No 2D canvas in this browser')
  if (background) {
    context.fillStyle = background
    context.fillRect(0, 0, width, height)
  }
  context.imageSmoothingQuality = 'high'
  context.drawImage(source, 0, 0, width, height)
  if (source !== bitmap) source.close()
  return canvas
}

const pixelsOf = (canvas: OffscreenCanvas) =>
  (canvas.getContext('2d') as OffscreenCanvasRenderingContext2D).getImageData(
    0,
    0,
    canvas.width,
    canvas.height,
  )

/** convertToBlob falls back to PNG for types it cannot write, so check what came back. */
async function canvasBlob(canvas: OffscreenCanvas, type: string, quality?: number) {
  const blob = await canvas.convertToBlob({ type, quality })
  return blob.type === type ? blob : null
}

async function encode(canvas: OffscreenCanvas, settings: EncodeSettings): Promise<Blob> {
  const mime = formats[settings.target].mimeTypes[0]
  switch (settings.target) {
    case 'jpeg':
    case 'png': {
      const blob = await canvasBlob(canvas, mime, settings.quality)
      if (!blob) throw new Error(`This browser cannot write ${formats[settings.target].label}`)
      return blob
    }
    case 'webp': {
      const blob = await canvasBlob(canvas, mime, settings.quality)
      if (blob) return blob
      const { default: encodeWebp } = await import('@jsquash/webp/encode')
      const data = await encodeWebp(pixelsOf(canvas), { quality: settings.quality * 100 })
      return new Blob([data], { type: mime })
    }
    case 'avif': {
      const { default: encodeAvif } = await import('@jsquash/avif/encode')
      const data = await encodeAvif(pixelsOf(canvas), { quality: settings.quality, speed: 6 })
      return new Blob([data], { type: mime })
    }
    case 'gif': {
      const { encodeGif } = await import('@/tools/image/convert/gif')
      const { data, width, height } = pixelsOf(canvas)
      return new Blob([encodeGif(data, width, height) as Uint8Array<ArrayBuffer>], { type: mime })
    }
    default:
      throw new Error(`No encoder for ${settings.target} in the worker`)
  }
}

function hasAlpha(image: ImageData): boolean {
  const data = image.data
  for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true
  return false
}

function errorKind(error: unknown): 'decode' | 'memory' | 'encode' {
  if (error instanceof DecodeError) return 'decode'
  if (
    error instanceof RangeError ||
    /out of memory|allocation|cannot enlarge|too large/i.test(String(error))
  ) {
    return 'memory'
  }
  return 'encode'
}

async function handle(message: ToWorker) {
  const bytes = new Uint8Array(await message.file.arrayBuffer())

  if (message.type === 'inspect') {
    const format = sniffFormat(bytes) ?? null
    if (!format) throw new DecodeError('Not an image this tool reads')
    const bitmap = await decode(message.file, bytes, format)
    const scale = Math.min(1, message.thumbSize / Math.max(bitmap.width, bitmap.height))
    const thumbCanvas = await render(
      bitmap,
      Math.max(1, Math.round(bitmap.width * scale)),
      Math.max(1, Math.round(bitmap.height * scale)),
    )
    const thumb = await thumbCanvas.convertToBlob({ type: 'image/png' })
    post({
      type: 'inspected',
      id: message.id,
      format,
      width: bitmap.width,
      height: bitmap.height,
      alpha: format !== 'jpeg' && hasAlpha(pixelsOf(thumbCanvas)),
      animated: isAnimated(bytes, format),
      thumb,
    })
    bitmap.close()
    return
  }

  const { settings } = message
  const bitmap = await decode(message.file, bytes, message.source)
  const flatten = !formats[settings.target].alpha
  const canvas = await render(
    bitmap,
    settings.width,
    settings.height,
    flatten ? settings.background : undefined,
  )
  bitmap.close()

  if (settings.target === 'heic') {
    const { data, width, height } = pixelsOf(canvas)
    post({ type: 'pixels', id: message.id, rgba: data.buffer, width, height }, [data.buffer])
    return
  }
  post({ type: 'encoded', id: message.id, blob: await encode(canvas, settings) })
}

self.addEventListener('message', (event: MessageEvent<ToWorker>) => {
  const message = event.data
  handle(message).catch((error: unknown) => {
    post({ type: 'error', id: message.id, kind: errorKind(error), message: String(error) })
  })
})
