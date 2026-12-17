import { dHash, grayFromRgba, HASH_HEIGHT, HASH_WIDTH } from './dedupe'

export type ImageFormat = 'jpg' | 'png' | 'webp'

export const imageFormats: Record<
  ImageFormat,
  {
    label: string
    mime: string
    extension: string
    /** Rough size vs. the extracted WebP. */
    sizeFactor: number
  }
> = {
  jpg: { label: 'JPG', mime: 'image/jpeg', extension: 'jpg', sizeFactor: 1.6 },
  png: { label: 'PNG', mime: 'image/png', extension: 'png', sizeFactor: 7 },
  webp: { label: 'WebP', mime: 'image/webp', extension: 'webp', sizeFactor: 1 },
}

export const imageFormatOrder: ImageFormat[] = ['jpg', 'png', 'webp']

/** Grid thumbnails: big enough for the L size on a retina screen. */
const THUMB_WIDTH = 480

function canvas(width: number, height: number) {
  const c = new OffscreenCanvas(width, height)
  const context = c.getContext('2d')
  if (!context) throw new Error('No 2D canvas')
  return { canvas: c, context }
}

/**
 * Makes a small thumbnail for the grid (so hundreds of 4K frames scroll
 * smoothly) and a dHash for near-duplicate detection. Either may be null if
 * the browser cannot decode the image; the full image still works.
 */
export async function analyzeFrame(
  blob: Blob,
  sourceWidth?: number,
): Promise<{ thumb: Blob | null; hash: bigint | null }> {
  try {
    const needsThumb = !sourceWidth || sourceWidth > THUMB_WIDTH * 1.4
    const bitmap = await createImageBitmap(
      blob,
      needsThumb ? { resizeWidth: THUMB_WIDTH, resizeQuality: 'medium' } : {},
    )
    let thumb: Blob | null = null
    if (needsThumb) {
      const t = canvas(bitmap.width, bitmap.height)
      t.context.drawImage(bitmap, 0, 0)
      thumb = await t.canvas.convertToBlob({ type: 'image/webp', quality: 0.8 })
    }
    const h = canvas(HASH_WIDTH, HASH_HEIGHT)
    h.context.drawImage(bitmap, 0, 0, HASH_WIDTH, HASH_HEIGHT)
    bitmap.close()
    const pixels = h.context.getImageData(0, 0, HASH_WIDTH, HASH_HEIGHT).data
    return { thumb, hash: dHash(grayFromRgba(pixels)) }
  } catch {
    return { thumb: null, hash: null }
  }
}

/** Re-encodes an extracted WebP frame as JPG or PNG; WebP is returned as is. */
export async function convertImage(blob: Blob, format: ImageFormat): Promise<Blob> {
  if (format === 'webp') return blob
  const bitmap = await createImageBitmap(blob)
  const { canvas: c, context } = canvas(bitmap.width, bitmap.height)
  context.drawImage(bitmap, 0, 0)
  bitmap.close()
  return c.convertToBlob({ type: imageFormats[format].mime, quality: 0.92 })
}
