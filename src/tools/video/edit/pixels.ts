/**
 * Reads colors from a clip's own picture (before any removal or filter):
 * the eyedropper's average under the pointer, and the border pixels used
 * to find a green or blue screen.
 */
import type { Rgb } from './background'
import { seekVideo } from './media'
import type { PictureSource } from './render/compositor'
import type { Size } from './transform'

let scratch: HTMLCanvasElement | null = null

function draw(source: PictureSource, size: Size, scale: number) {
  scratch ??= document.createElement('canvas')
  const w = Math.max(1, Math.round(size.width * scale))
  const h = Math.max(1, Math.round(size.height * scale))
  scratch.width = w
  scratch.height = h
  const ctx = scratch.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(source, 0, 0, w, h)
  return { ctx, w, h }
}

/** Average color of a 5×5 patch around (u, v), 0..1 across the picture. */
export function sampleColor(source: PictureSource, size: Size, u: number, v: number): Rgb | null {
  // Small enough to read fast, big enough to keep detail.
  const scale = Math.min(1, 640 / Math.max(size.width, size.height))
  const drawn = draw(source, size, scale)
  if (!drawn) return null
  const { ctx, w, h } = drawn
  const x = Math.min(w - 1, Math.max(0, Math.round(u * w)))
  const y = Math.min(h - 1, Math.max(0, Math.round(v * h)))
  const x0 = Math.max(0, x - 2)
  const y0 = Math.max(0, y - 2)
  const pw = Math.min(w, x + 3) - x0
  const ph = Math.min(h, y + 3) - y0
  const { data } = ctx.getImageData(x0, y0, pw, ph)
  const sum: Rgb = [0, 0, 0]
  const count = pw * ph
  for (let i = 0; i < count; i++) {
    sum[0] += data[i * 4]
    sum[1] += data[i * 4 + 1]
    sum[2] += data[i * 4 + 2]
  }
  return sum.map((s) => s / count) as Rgb
}

/** Pixels along the four edges of a picture, a few pixels deep. */
export function borderPixels(source: PictureSource, size: Size, depth = 4): Rgb[] {
  const scale = Math.min(1, 160 / Math.max(size.width, size.height))
  const drawn = draw(source, size, scale)
  if (!drawn) return []
  const { ctx, w, h } = drawn
  const { data } = ctx.getImageData(0, 0, w, h)
  const out: Rgb[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= depth && x < w - depth && y >= depth && y < h - depth) continue
      const i = (y * w + x) * 4
      out.push([data[i], data[i + 1], data[i + 2]])
    }
  }
  return out
}

/**
 * One frame of a media at `time` (seconds into it), for reading colors when
 * the clip is not on screen. Videos use a throwaway element.
 */
export async function grabFrame(
  item: { kind: string; url: string; bitmap: ImageBitmap | null; duration: number },
  time: number,
): Promise<PictureSource | null> {
  if (item.kind === 'image') return item.bitmap
  const el = document.createElement('video')
  el.muted = true
  el.playsInline = true
  el.preload = 'auto'
  el.src = item.url
  try {
    await seekVideo(el, Math.min(Math.max(0, time), Math.max(0, item.duration - 0.05)))
    return el
  } catch {
    return null
  }
}
