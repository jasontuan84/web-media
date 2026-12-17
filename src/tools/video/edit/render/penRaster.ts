/**
 * Pen masks drawn into a canvas: the closed outline filled white, grown or
 * shrunk by its expand, softened by its feather. The compositor uses the
 * canvas like the picture of a media mask (by alpha).
 */
import type { PathPoint, ShapeMask } from '../mask'

/** Longest side of the mask canvas, in pixels. */
const MAX_SIDE = 1024

export interface PenRaster {
  canvas: HTMLCanvasElement
  /** Part of the canvas the clip's box covers, per axis (the rest is margin). */
  scale: [number, number]
}

function trace(
  ctx: CanvasRenderingContext2D,
  path: PathPoint[],
  at: (x: number, y: number) => [number, number],
) {
  ctx.beginPath()
  const [x0, y0] = at(path[0].x, path[0].y)
  ctx.moveTo(x0, y0)
  for (let i = 0; i < path.length; i++) {
    const a = path[i]
    const b = path[(i + 1) % path.length]
    const [c1x, c1y] = at(a.x + a.outX, a.y + a.outY)
    const [c2x, c2y] = at(b.x + b.inX, b.y + b.inY)
    const [bx, by] = at(b.x, b.y)
    ctx.bezierCurveTo(c1x, c1y, c2x, c2y, bx, by)
  }
  ctx.closePath()
}

const makeCanvas = () => document.createElement('canvas')

/** Keeps one canvas per clip, redrawn only when its outline or size changes. */
export class PenMasks {
  private items = new Map<string, { key: string; raster: PenRaster; sharp: HTMLCanvasElement }>()

  /** The mask of a clip whose box is `box` frame pixels, and whether it changed. */
  get(
    id: string,
    shape: ShapeMask,
    box: { width: number; height: number },
  ): { raster: PenRaster; changed: boolean } | null {
    const path = shape.path ?? []
    if (path.length < 3 || !(box.width > 0) || !(box.height > 0)) return null
    const k = Math.min(1, MAX_SIDE / Math.max(box.width, box.height))
    const w = Math.max(2, Math.round(box.width * k))
    const h = Math.max(2, Math.round(box.height * k))
    // Feather and expand are shares of the outline's smaller half, as for shapes.
    const xs = path.map((p) => p.x * w)
    const ys = path.map((p) => p.y * h)
    const r = Math.max(
      1,
      Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / 2,
    )
    const blur = shape.feather * r * 0.47
    const grow = shape.expand * r
    const margin = Math.ceil(blur * 3 + Math.max(0, grow) + 2)
    const key = JSON.stringify([path, w, h, shape.feather, shape.expand])
    const old = this.items.get(id)
    if (old?.key === key) return { raster: old.raster, changed: false }

    const W = w + margin * 2
    const H = h + margin * 2
    const sharp = old?.sharp ?? makeCanvas()
    const canvas = old?.raster.canvas ?? makeCanvas()
    for (const c of [sharp, canvas]) {
      if (c.width !== W) c.width = W
      if (c.height !== H) c.height = H
    }
    const at = (x: number, y: number): [number, number] => [
      margin + (x + 0.5) * w,
      margin + (y + 0.5) * h,
    ]

    const s = sharp.getContext('2d')
    const out = canvas.getContext('2d')
    if (!s || !out) return null
    s.clearRect(0, 0, W, H)
    s.fillStyle = '#fff'
    s.strokeStyle = '#fff'
    s.lineJoin = 'round'
    trace(s, path, at)
    s.fill()
    if (grow > 0) {
      s.lineWidth = grow * 2
      s.stroke()
    } else if (grow < 0) {
      s.globalCompositeOperation = 'destination-out'
      s.lineWidth = -grow * 2
      s.stroke()
      s.globalCompositeOperation = 'source-over'
    }

    out.clearRect(0, 0, W, H)
    if (blur >= 0.5) {
      // A blurred copy through the shadow, which every browser draws (canvas filters are not everywhere).
      const off = W + 16
      out.save()
      out.shadowColor = '#fff'
      out.shadowBlur = blur * 2
      out.shadowOffsetX = off
      out.drawImage(sharp, -off, 0)
      out.restore()
    } else {
      out.drawImage(sharp, 0, 0)
    }
    const raster: PenRaster = { canvas, scale: [w / W, h / H] }
    this.items.set(id, { key, raster, sharp })
    return { raster, changed: true }
  }

  /** Forgets the masks of clips not in `ids`, calling `drop` on their canvases. */
  keep(ids: Set<string>, drop: (canvas: HTMLCanvasElement) => void) {
    for (const [id, item] of this.items) {
      if (ids.has(id)) continue
      drop(item.raster.canvas)
      this.items.delete(id)
    }
  }

  clear(drop: (canvas: HTMLCanvasElement) => void) {
    for (const item of this.items.values()) drop(item.raster.canvas)
    this.items.clear()
  }
}
