import { defaultOptions as convertDefaults } from '@/tools/image/convert/formats'
import { convertImage, inspectImage } from '@/wasm/image/client'
import { referenceSize } from './options'

/** An image attached to the prompt, as the UI shows it. */
export interface Reference {
  id: string
  name: string
  status: 'preparing' | 'ready' | 'error'
  /** Object URL of the prepared image (or the original while preparing). */
  thumbUrl?: string
  prepared?: PreparedReference
  error?: string
}

/** What is sent to fal: re-encoded, scaled down, without metadata. */
export interface PreparedReference {
  name: string
  blob: Blob
  dataUrl: string
  width: number
  height: number
}

/** File types the picker offers; HEIC and AVIF decode through the image worker. */
export const referenceAccept = 'image/*,.heic,.heif,.avif'

/** Files over this size are refused before decoding. */
export const REFERENCE_MAX_BYTES = 50 * 1024 * 1024

export function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

/**
 * Decodes any image the Image Converter reads (HEIC and AVIF too), turns it
 * upright, caps the longest side and re-encodes it: JPEG, or PNG when it has
 * transparency or when asked to be lossless. EXIF, camera details and GPS
 * location are not copied, so they never reach fal.
 */
export async function prepareReference(
  file: File,
  maxSide?: number,
  lossless = false,
): Promise<PreparedReference> {
  const info = await inspectImage(file)
  const { width, height } = referenceSize(info.width, info.height, maxSide)
  const format = lossless || info.alpha ? 'png' : 'jpeg'
  const blob = await convertImage({
    file,
    source: info.format,
    width,
    height,
    options: { ...convertDefaults, format, quality: 'high', maxSize: 'original' },
  })
  return { name: file.name, blob, dataUrl: await toDataUrl(blob), width, height }
}
