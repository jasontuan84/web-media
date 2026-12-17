/**
 * Draws text clips with Canvas 2D into pictures the compositor uses like
 * any image, so transform, effects, transitions and export need nothing
 * new. Layout is in frame pixels at scale 1; pictures are drawn at the
 * size they will be shown (scale × screen density), so text stays sharp.
 */
import { cssFont, fontReady, fontsVersion } from '../fonts'
import {
  displayText,
  pointScale,
  restingFrame,
  type TextData,
  type TextFrame,
  type TextStyle,
} from '../text'
import type { Size } from '../transform'

/** One word as placed on its line. */
interface Piece {
  text: string
  /** From the line's left edge. */
  x: number
  /** Index among all words. */
  word: number
  /** Letters (not spaces) before this word. */
  chars: number
}

interface Line {
  /** Left edge in content coordinates, after alignment. */
  x: number
  width: number
  pieces: Piece[]
}

export interface TextLayout {
  /** Frame pixels at scale 1, margins included: the clip's picture size. */
  width: number
  height: number
  /** Room left around the content for shadow, glow and stroke. */
  margin: number
  /** Box padding around the text block. */
  pad: number
  fontPx: number
  lineHeight: number
  blockWidth: number
  blockHeight: number
  ascent: number
  descent: number
  lines: Line[]
  words: number
  chars: number
  font: string
  letterSpacing: number
}

const MAX_PICTURE = 4096
const LAYOUT_CACHE = 300

let measureCtx: CanvasRenderingContext2D | null = null
function measurer(): CanvasRenderingContext2D {
  if (!measureCtx) {
    const ctx = document.createElement('canvas').getContext('2d')
    if (!ctx) throw new Error('Canvas 2D is not available.')
    measureCtx = ctx
  }
  return measureCtx
}

function setFont(ctx: CanvasRenderingContext2D, font: string, spacing: number) {
  ctx.font = font
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${spacing}px`
}

const layouts = new Map<string, TextLayout>()

function layoutKey(data: TextData, frame: Size) {
  return JSON.stringify([data.content, data.style, frame.width, frame.height, fontsVersion()])
}

/** Where every word of a text goes, and how big its picture is. Cached. */
export function textLayout(data: TextData, frame: Size): TextLayout {
  const key = layoutKey(data, frame)
  const cached = layouts.get(key)
  if (cached) return cached
  const layout = computeLayout(data.content, data.style, frame)
  layouts.set(key, layout)
  if (layouts.size > LAYOUT_CACHE) layouts.delete(layouts.keys().next().value as string)
  return layout
}

function computeLayout(content: string, s: TextStyle, frame: Size): TextLayout {
  const ctx = measurer()
  const fontPx = s.size * pointScale(frame)
  const font = cssFont(s.font, s.weight, s.italic, fontPx)
  const spacing = s.letterSpacing * fontPx
  fontReady(s.font, s.weight, s.italic)
  setFont(ctx, font, spacing)
  const measure = (t: string) => ctx.measureText(t).width
  const metrics = ctx.measureText('ÁÊỸgjpqy')
  const ascent = metrics.fontBoundingBoxAscent || fontPx * 0.92
  const descent = metrics.fontBoundingBoxDescent || fontPx * 0.24
  const lineHeight = fontPx * s.lineHeight
  // Auto width still wraps inside the title-safe 90% of the frame.
  const wrap = s.width ? s.width * pointScale(frame) : frame.width * 0.9

  // Lines of words, wrapped at the fixed width.
  const rows: string[][] = []
  for (const paragraph of displayText(content, s.textCase).split('\n')) {
    const words = paragraph.split(/\s+/u).filter(Boolean)
    let row: string[] = []
    for (const word of words) {
      if (row.length && measure([...row, word].join(' ')) > wrap) {
        rows.push(row)
        row = []
      }
      row.push(word)
    }
    rows.push(row)
  }

  let word = 0
  let chars = 0
  const lines: Line[] = rows.map((row) => {
    const text = row.join(' ')
    let at = 0
    const pieces = row.map((w) => {
      const piece = { text: w, x: measure(text.slice(0, at)), word: word++, chars }
      chars += [...w].length
      at += w.length + 1
      return piece
    })
    // letterSpacing adds a gap after the last letter too; leave it out of the width.
    return { x: 0, width: Math.max(0, measure(text) - (text ? spacing : 0)), pieces }
  })
  const widest = Math.max(fontPx * 0.4, ...lines.map((l) => l.width))
  const blockWidth = s.width ? Math.max(wrap, widest) : widest
  for (const line of lines) {
    line.x =
      s.align === 'left'
        ? 0
        : s.align === 'right'
          ? blockWidth - line.width
          : (blockWidth - line.width) / 2
  }
  const blockHeight = Math.max(1, lines.length) * lineHeight
  const pad = s.box.on ? s.box.padding * fontPx : 0
  const margin = Math.ceil(
    Math.max(
      fontPx * 0.45,
      s.stroke.on ? s.stroke.width * fontPx * 1.2 : 0,
      s.shadow.on ? (s.shadow.distance + s.shadow.blur * 1.5) * fontPx : 0,
      s.glow.on ? s.glow.radius * fontPx * 1.6 : 0,
    ),
  )
  return {
    width: Math.ceil(blockWidth + 2 * (pad + margin)),
    height: Math.ceil(blockHeight + 2 * (pad + margin)),
    margin,
    pad,
    fontPx,
    lineHeight,
    blockWidth,
    blockHeight,
    ascent,
    descent,
    lines,
    words: word,
    chars,
    font,
    letterSpacing: spacing,
  }
}

/** Size of a text's picture in frame pixels at scale 1. */
export function textSize(data: TextData, frame: Size): Size {
  const l = textLayout(data, frame)
  return { width: l.width, height: l.height }
}

const rgba = (hex: string, alpha: number) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  const n = m ? Number.parseInt(m[1], 16) : 0
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`
}

/** Draws a text into `canvas` at `k` canvas pixels per frame pixel. */
export function drawText(
  canvas: HTMLCanvasElement,
  data: TextData,
  frame: Size,
  k: number,
  state: TextFrame = restingFrame,
) {
  const L = textLayout(data, frame)
  const s = data.style
  const scale = Math.min(k, MAX_PICTURE / L.width, MAX_PICTURE / L.height)
  const w = Math.max(1, Math.ceil(L.width * scale))
  const h = Math.max(1, Math.ceil(L.height * scale))
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  ctx.save()
  ctx.scale(scale, scale)
  const ox = L.margin + L.pad
  const oy = L.margin + L.pad
  const dev = (em: number) => em * L.fontPx * scale

  if (state.reveal?.mode === 'wipe') {
    ctx.beginPath()
    ctx.rect(0, 0, L.width * state.reveal.amount, L.height)
    ctx.clip()
  }

  // Box behind the text: one, or one per line merged into a single shape.
  if (s.box.on) {
    ctx.fillStyle = rgba(s.box.color, s.box.opacity)
    const r = s.box.radius * L.fontPx
    ctx.beginPath()
    if (s.box.mode === 'block') {
      ctx.roundRect(L.margin, L.margin, L.blockWidth + 2 * L.pad, L.blockHeight + 2 * L.pad, r)
    } else {
      L.lines.forEach((line, i) => {
        if (!line.pieces.length) return
        const top = oy + i * L.lineHeight - L.pad * 0.55
        ctx.roundRect(
          ox + line.x - L.pad,
          top,
          line.width + 2 * L.pad,
          L.lineHeight + L.pad * 1.1,
          r,
        )
      })
    }
    ctx.fill()
  }

  setFont(ctx, L.font, L.letterSpacing)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  const baseline = (i: number) =>
    oy + i * L.lineHeight + (L.lineHeight - (L.ascent + L.descent)) / 2 + L.ascent

  // What of each word shows, and how strongly.
  const visible = L.lines.flatMap((line, i) =>
    line.pieces.flatMap((p) => {
      let text = p.text
      let alpha = 1
      if (state.reveal?.mode === 'chars') {
        const shown = Math.floor(state.reveal.amount * L.chars + 1e-6) - p.chars
        if (shown <= 0) return []
        text = [...p.text].slice(0, shown).join('')
      } else if (state.reveal?.mode === 'words') {
        alpha = Math.min(1, Math.max(0, state.reveal.amount * L.words - p.word))
        if (alpha <= 0) return []
      }
      return [{ text, alpha, x: ox + line.x + p.x, y: baseline(i), word: p.word }]
    }),
  )
  const each = (paint: (v: (typeof visible)[number]) => void) => {
    for (const v of visible) {
      ctx.globalAlpha = v.alpha
      paint(v)
    }
    ctx.globalAlpha = 1
  }
  const noShadow = () => {
    ctx.shadowColor = 'transparent'
    ctx.shadowBlur = 0
    ctx.shadowOffsetX = 0
    ctx.shadowOffsetY = 0
  }
  const strokeWidth = s.stroke.width * L.fontPx * 2
  ctx.lineJoin = 'round'
  ctx.miterLimit = 2

  if (s.glow.on) {
    ctx.shadowColor = s.glow.color
    ctx.shadowBlur = dev(s.glow.radius)
    ctx.fillStyle = s.glow.color
    const passes = s.glow.strength > 0.66 ? 3 : s.glow.strength > 0.33 ? 2 : 1
    for (let i = 0; i < passes; i++) each((v) => ctx.fillText(v.text, v.x, v.y))
    noShadow()
  }
  if (s.shadow.on) {
    const angle = (s.shadow.angle * Math.PI) / 180
    ctx.shadowColor = rgba(s.shadow.color, s.shadow.opacity)
    ctx.shadowBlur = dev(s.shadow.blur)
    ctx.shadowOffsetX = Math.cos(angle) * dev(s.shadow.distance)
    ctx.shadowOffsetY = Math.sin(angle) * dev(s.shadow.distance)
    if (s.stroke.on) {
      ctx.strokeStyle = s.stroke.color
      ctx.lineWidth = strokeWidth
      each((v) => ctx.strokeText(v.text, v.x, v.y))
    }
    ctx.fillStyle = s.fill.color
    each((v) => ctx.fillText(v.text, v.x, v.y))
    noShadow()
  }
  if (s.stroke.on) {
    ctx.strokeStyle = s.stroke.color
    ctx.lineWidth = strokeWidth
    each((v) => ctx.strokeText(v.text, v.x, v.y))
  }
  let fill: string | CanvasGradient = s.fill.color
  if (s.fill.kind === 'gradient') {
    const a = (s.fill.angle * Math.PI) / 180
    const cx = ox + L.blockWidth / 2
    const cy = oy + L.blockHeight / 2
    const half = (Math.abs(Math.cos(a)) * L.blockWidth + Math.abs(Math.sin(a)) * L.blockHeight) / 2
    const g = ctx.createLinearGradient(
      cx - Math.cos(a) * half,
      cy - Math.sin(a) * half,
      cx + Math.cos(a) * half,
      cy + Math.sin(a) * half,
    )
    g.addColorStop(0, s.fill.color)
    g.addColorStop(1, s.fill.color2)
    fill = g
  }
  each((v) => {
    ctx.fillStyle = v.word === state.highlight ? s.highlight : fill
    ctx.fillText(v.text, v.x, v.y)
  })
  ctx.restore()

  // Blur last, in canvas pixels, over everything drawn.
  if (state.blur > 0.001 && 'filter' in ctx) {
    const copy = document.createElement('canvas')
    copy.width = w
    copy.height = h
    copy.getContext('2d')?.drawImage(canvas, 0, 0)
    ctx.clearRect(0, 0, w, h)
    ctx.filter = `blur(${dev(state.blur).toFixed(2)}px)`
    ctx.drawImage(copy, 0, 0)
    ctx.filter = 'none'
  }
}

/**
 * The pictures of the text clips on screen, one canvas per clip, redrawn
 * only when what it shows changes.
 */
export class TextPictures {
  private pictures = new Map<string, { key: string; canvas: HTMLCanvasElement }>()

  picture(
    id: string,
    data: TextData,
    frame: Size,
    k: number,
    state: TextFrame | undefined,
  ): HTMLCanvasElement {
    const st = state ?? restingFrame
    const key = JSON.stringify([
      data.content,
      data.style,
      frame.width,
      frame.height,
      Math.round(k * 100),
      st.reveal,
      Math.round(st.blur * 1000),
      st.highlight,
      fontsVersion(),
    ])
    let entry = this.pictures.get(id)
    if (!entry) {
      entry = { key: '', canvas: document.createElement('canvas') }
      this.pictures.set(id, entry)
    }
    if (entry.key !== key) {
      drawText(entry.canvas, data, frame, k, st)
      entry.key = key
    }
    return entry.canvas
  }

  /** Drops pictures of clips that are no longer drawn. */
  keep(ids: Set<string>, onDrop?: (canvas: HTMLCanvasElement) => void) {
    for (const [id, entry] of this.pictures) {
      if (ids.has(id)) continue
      onDrop?.(entry.canvas)
      this.pictures.delete(id)
    }
  }

  clear(onDrop?: (canvas: HTMLCanvasElement) => void) {
    this.keep(new Set(), onDrop)
  }
}
