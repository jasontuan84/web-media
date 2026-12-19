import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { cn } from '@/lib/cn'
import { type Rgb, rgbToHex } from './background'
import { effectUniforms, newEffect } from './effects'
import type { FilterSettings } from './filters'
import { cssFont, useFontsVersion } from './fonts'
import { animate, animateAt, editAt } from './keyframes'
import { MaskOverlay } from './MaskOverlay'
import type { BlendMode } from './mask'
import type { MediaItem } from './media'
import { PenOverlay } from './PenOverlay'
import { sampleColor } from './pixels'
import { textClip, type VClip, type VProject } from './project'
import {
  Compositor,
  type InspectView,
  type MaskSample,
  type PictureSource,
} from './render/compositor'
import { TextPictures, textLayout, textSize } from './render/textRaster'
import { VideoPool } from './render/videoPool'
import { type ClipLayer, type Layer, layerClips, layersAt, pictureClips } from './scene'
import { computeScopes, publishScopes } from './scopes'
import type { ProjectSettings } from './settings'
import { placeOffset, type TextData, type TextPlace, textFrame } from './text'
import {
  boxOf,
  clampScale,
  type Guide,
  hitBox,
  normalizeAngle,
  type Size,
  snapAngle,
  snapMove,
  type Transform,
  uvAt,
} from './transform'

interface Props {
  project: VProject
  media: Map<string, MediaItem>
  settings: ProjectSettings
  frame: Size
  playing: boolean
  getTime: () => number
  time: number
  showGuides: boolean
  /** Live filter preview while hovering a filter tile. */
  filterOverride: { clipId: string; filter: FilterSettings } | null
  onSelect: (clipId: string | null) => void
  onPreview: (project: VProject) => void
  onCommit: (project: VProject, base: VProject) => void
  /** AI masks; `maskVersion` changes when new ones arrive. */
  maskOf: (clip: VClip, sourceTime: number) => MaskSample | null
  maskVersion: number
  /** Matte or original view of one clip, to judge its background removal. */
  inspect: { clipId: string; view: InspectView } | null
  /** Checkerboard where the frame is transparent. */
  checker: boolean
  /** Eyedropper on: picks the key color from this clip's own picture. */
  picking: string | null
  /** A color under the pointer: `live` while dragging, final on release. */
  onPicked: (hex: string, live: boolean) => void
  onPickEnd: () => void
  /** A short status shown over the picture (e.g. AI progress). */
  status: string | null
  /** An effect from the library tried on the whole frame while it is hovered. */
  effectPreview: string | null
  /** A text style from the library tried over the frame while it is hovered. */
  textPreview: { data: TextData; place: TextPlace } | null
  /** A text clip whose animation loops while its Animate tile is hovered. */
  animTry: { clipId: string; text: TextData } | null
  /** The text clip being typed into on the preview. */
  editing: string | null
  onEditText: (clipId: string | null) => void
  onTextInput: (content: string) => void
  /** A blend mode tried on a clip while it is hovered. */
  blendPreview: { clipId: string; blend: BlendMode } | null
  /** The Mask tab is open: the selected clip's shape mask gets its own handles. */
  maskEdit: boolean
  /** Before / After: left of `split` (0..1) shows the frame without Filter and Adjust. */
  compare: { split: number } | null
  onCompareSplit: (split: number) => void
  /** Measure the frame for the Adjust scopes (see scopes.ts). */
  scopes: boolean
  /** What the eyedropper is for, shown over the picture. */
  pickHint?: string
}

/** Length of the looping try-out of a hovered effect, in seconds. */
const TRY_LENGTH = 4
/** Length of the looping try-out of a hovered text style or animation. */
const TEXT_TRY = 2.6
const TRY_ID = '__text_try'

/** Loupe: this many source pixels across, drawn this big. */
const LOUPE_PIXELS = 11
const LOUPE_SIZE = 96

/** Snap distance in screen pixels. */
const SNAP_PX = 8
/** Ahead or behind by more than this while playing, a video is put back in step. */
const DRIFT = 0.2

function capture(
  event: ReactPointerEvent<HTMLElement>,
  onMove: (e: PointerEvent) => void,
  onEnd: () => void,
) {
  const target = event.currentTarget
  target.setPointerCapture(event.pointerId)
  const up = () => {
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', up)
    target.removeEventListener('pointercancel', up)
    onEnd()
  }
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', up)
  target.addEventListener('pointercancel', up)
}

/**
 * The composed frame, drawn by WebGL, with the selected picture's transform
 * box on top: drag to move, corners to scale, the knob to rotate. Pink
 * guides show when the picture snaps to the frame's center or edges.
 */
export function Preview({
  project,
  media,
  settings,
  frame,
  playing,
  getTime,
  time,
  showGuides,
  filterOverride,
  onSelect,
  onPreview,
  onCommit,
  maskOf,
  maskVersion,
  inspect,
  checker,
  picking,
  onPicked,
  onPickEnd,
  status,
  effectPreview,
  textPreview,
  animTry,
  editing,
  onEditText,
  onTextInput,
  blendPreview,
  maskEdit,
  compare,
  onCompareSplit,
  scopes,
  pickHint = 'Click the screen color',
}: Props) {
  const fontsVersion = useFontsVersion()
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const compositor = useRef<Compositor | null>(null)
  const pool = useRef<VideoPool | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [display, setDisplay] = useState({ width: 0, height: 0 })
  const [guides, setGuides] = useState<Guide[]>([])

  // Everything the render loop reads, kept fresh without restarting it.
  const live = useRef({
    project,
    media,
    settings,
    frame,
    filterOverride,
    playing,
    getTime,
    time,
    maskOf,
    inspect,
    checker,
    effectPreview,
    textPreview,
    animTry,
    editing,
    blendPreview,
    compare,
    scopes,
  })
  live.current = {
    project,
    media,
    settings,
    frame,
    filterOverride,
    playing,
    getTime,
    time,
    maskOf,
    inspect,
    checker,
    effectPreview,
    textPreview,
    animTry,
    editing,
    blendPreview,
    compare,
    scopes,
  }
  /** The picture each clip on screen shows now, for the eyedropper. */
  const pictures = useRef(new Map<string, PictureSource>())

  /* Size: the largest box of the frame's shape that fits the panel. */
  useLayoutEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const update = () => {
      const w = el.clientWidth
      const h = el.clientHeight
      const k = Math.min(w / frame.width, h / frame.height)
      setDisplay({ width: Math.floor(frame.width * k), height: Math.floor(frame.height * k) })
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    update()
    return () => observer.disconnect()
  }, [frame.width, frame.height])

  /* Renderer. */
  const draw = useRef<() => void>(() => {})
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    try {
      compositor.current = new Compositor(canvas)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'WebGL is not available.')
      return
    }
    const videos = new VideoPool()
    pool.current = videos
    videos.onDrop = (el) => compositor.current?.forget(el)
    const texts = new TextPictures()
    let queued = 0
    // Scopes cost a read back from the GPU: a few times a second while playing.
    let lastScopes = 0
    const render = () => {
      const c = compositor.current
      if (!c) return
      const s = live.current
      const t = s.playing ? s.getTime() : s.time
      const durationOf = (id: string) => s.media.get(id)?.duration
      const shown = s.blendPreview
        ? {
            ...s.project,
            clips: s.project.clips.map((c) =>
              c.id === s.blendPreview?.clipId ? { ...c, blend: s.blendPreview.blend } : c,
            ),
          }
        : s.project
      let layers = layersAt(shown, t, durationOf)
      const override = s.filterOverride
      if (override) layers = layers.map((l) => withFilter(l, override.clipId, override.filter))
      if (s.effectPreview) {
        const local = (performance.now() / 1000) % TRY_LENGTH
        const u = effectUniforms(newEffect(s.effectPreview), local, TRY_LENGTH)
        if (u) layers = [...layers, { kind: 'effect', effect: u }]
      }
      const loop = ((performance.now() / 1000) % (TEXT_TRY + 0.6)) + 0.05
      // The text being typed shows whole and still; a hovered animation loops on its clip.
      layers = layers.map((l) => {
        if (l.kind !== 'clip' || l.clip.kind !== 'text' || !l.clip.text) return l
        if (l.clip.id === s.editing) return { ...l, text: undefined }
        if (s.animTry?.clipId === l.clip.id) {
          const clip = { ...l.clip, text: s.animTry.text }
          const length = Math.min(l.clip.duration, TEXT_TRY)
          return { ...l, clip, text: textFrame(s.animTry.text, Math.min(loop, length), length) }
        }
        return l
      })
      if (s.textPreview) {
        const { data, place } = s.textPreview
        const at = placeOffset(place, s.frame, textSize(data, s.frame))
        const base = textClip('', data, 0, TEXT_TRY)
        const clip = { ...base, id: TRY_ID, transform: { ...base.transform, ...at } }
        const layer: ClipLayer = {
          clip,
          sourceTime: 0,
          effects: [],
          text: textFrame(data, Math.min(loop, TEXT_TRY), TEXT_TRY),
        }
        layers = [...layers, { kind: 'clip', ...layer }]
      }
      const active = new Set<string>()
      const elements = new Map<string, HTMLVideoElement>()
      for (const { clip, sourceTime } of pictureClips(layers)) {
        const item = s.media.get(clip.sourceId)
        if (clip.kind !== 'video' || !item) continue
        const el = videos.get(clip.id, item.url)
        active.add(clip.id)
        elements.set(clip.id, el)
        const end = item.duration - 0.05
        // The picture runs at the clip's speed; the sound comes from the audio engine.
        const rate = clip.speed ?? 1
        if (el.playbackRate !== rate) el.playbackRate = rate
        if (s.playing && sourceTime < end) {
          if (el.paused) {
            el.currentTime = sourceTime
            void el.play().catch(() => {})
          } else if (Math.abs(el.currentTime - sourceTime) > DRIFT * Math.max(1, rate)) {
            el.currentTime = sourceTime
          }
        } else {
          if (!el.paused) el.pause()
          if (Math.abs(el.currentTime - sourceTime) > 0.001 && !el.seeking)
            el.currentTime = sourceTime
        }
      }
      videos.settle(active)
      texts.keep(new Set(pictureClips(layers).map((l) => l.clip.id)), (canvas) => c.forget(canvas))
      const density = c.canvas.width / s.frame.width
      pictures.current.clear()
      for (const { clip } of pictureClips(layers)) {
        const item = s.media.get(clip.sourceId)
        const picture = clip.kind === 'image' ? item?.bitmap : elements.get(clip.id)
        if (picture) pictures.current.set(clip.id, picture)
      }
      const now = performance.now()
      const measure = s.scopes && (!s.playing || now - lastScopes > 200)
      if (measure) lastScopes = now
      c.render({
        frame: s.frame,
        layers,
        background: s.settings.background,
        pictureOf: (clip: VClip, layer) => {
          if (clip.kind === 'text' && clip.text) {
            const k = clip.transform.scale * density
            return texts.picture(clip.id, clip.text, s.frame, k, layer.text)
          }
          const item = s.media.get(clip.sourceId)
          if (!item) return null
          return clip.kind === 'image' ? item.bitmap : (elements.get(clip.id) ?? null)
        },
        sizeOf: (clip: VClip) => {
          if (clip.kind === 'text' && clip.text) return textSize(clip.text, s.frame)
          const item = s.media.get(clip.sourceId)
          return item?.width ? { width: item.width, height: item.height } : undefined
        },
        maskOf: s.maskOf,
        inspect: s.inspect,
        checker: s.checker,
        time: t,
        compare: s.compare,
        onScopes: measure
          ? (pixels, w, h) => publishScopes(computeScopes(pixels, w, h))
          : undefined,
      })
    }
    draw.current = () => {
      cancelAnimationFrame(queued)
      queued = requestAnimationFrame(render)
    }
    videos.onFrame = () => {
      if (!live.current.playing) draw.current()
    }
    // The browser may drop the GPU context (driver reset, too many contexts):
    // ask for it back, then rebuild the renderer on the restored context.
    const onLost = (e: Event) => {
      e.preventDefault()
      cancelAnimationFrame(queued)
      compositor.current = null
    }
    const onRestored = () => {
      try {
        compositor.current = new Compositor(canvas)
        setError(null)
        draw.current()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'WebGL is not available.')
      }
    }
    canvas.addEventListener('webglcontextlost', onLost)
    canvas.addEventListener('webglcontextrestored', onRestored)
    return () => {
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      cancelAnimationFrame(queued)
      videos.dispose()
      texts.clear()
      compositor.current?.dispose()
      compositor.current = null
      pool.current = null
    }
  }, [])

  // Buffer size: the shown size in device pixels, never more than the frame.
  useEffect(() => {
    const dpr = window.devicePixelRatio || 1
    const k = Math.min(1, (display.width * dpr) / frame.width)
    compositor.current?.resize(frame.width * k, frame.height * k)
    draw.current()
  }, [display, frame])

  // While playing or trying an effect or text, draw every animation frame; otherwise whenever something changes.
  const trying = !!effectPreview || !!textPreview || !!animTry
  useEffect(() => {
    if (!playing && !trying) {
      pool.current?.pauseAll()
      draw.current()
      return
    }
    let frameId = requestAnimationFrame(function tick() {
      draw.current()
      frameId = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frameId)
  }, [playing, trying])

  // biome-ignore lint/correctness/useExhaustiveDependencies: redraw when what is shown changes
  useEffect(() => {
    if (!playing) draw.current()
  }, [
    project,
    media,
    settings,
    time,
    filterOverride,
    playing,
    maskVersion,
    inspect,
    checker,
    editing,
    fontsVersion,
    blendPreview,
    compare,
    scopes,
  ])

  /* Transform box. */

  const scale = display.width / frame.width
  // fontsVersion: a font that finishes loading changes the text's size.
  // biome-ignore lint/correctness/useExhaustiveDependencies: fontsVersion is a trigger
  const selected = useMemo(() => {
    if (project.selection.length !== 1) return null
    const raw = project.clips.find((c) => c.id === project.selection[0])
    // The clip as it is at the playhead: keyframed values move the box.
    const clip = raw && animateAt(raw, time)
    const channel = clip && project.tracks.find((t) => t.id === clip.trackId)
    if (!clip || clip.kind === 'audio' || clip.kind === 'effect' || !channel?.visible) return null
    if (clip.kind === 'text' && clip.text) {
      return { clip, size: textSize(clip.text, frame), natural: true }
    }
    const item = media.get(clip.sourceId)
    if (!item?.width) return null
    return { clip, size: { width: item.width, height: item.height }, natural: false }
  }, [project, media, frame, fontsVersion, time])
  const onScreen =
    selected &&
    !playing &&
    time >= selected.clip.start &&
    time < selected.clip.start + selected.clip.duration
  const box = selected
    ? boxOf(selected.clip.transform, selected.size, frame, selected.natural)
    : null
  const [dragging, setDragging] = useState(false)
  /** The path the clip's center follows when its position is keyframed. */
  const motion = useMemo(() => {
    if (!selected) return null
    const raw = project.clips.find((c) => c.id === selected.clip.id)
    const keys = raw?.keys?.position
    if (!raw || !keys || keys.length < 2) return null
    const at = (ct: number) => {
      const t = animate(raw, ct).transform
      return { x: (frame.width / 2 + t.x) * scale, y: (frame.height / 2 + t.y) * scale }
    }
    const a = keys[0].t
    const b = keys[keys.length - 1].t
    const steps = 96
    const line = Array.from({ length: steps + 1 }, (_, i) => at(a + ((b - a) * i) / steps))
      .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ')
    return { line, keys: keys.map((k) => at(k.t)) }
  }, [selected, project.clips, frame, scale])
  /** The project before a mask drag, for its single undo step. */
  const maskBase = useRef<VProject | null>(null)
  const editingClip =
    editing && selected?.clip.id === editing && selected.clip.kind === 'text' ? selected.clip : null

  const framePoint = (e: { clientX: number; clientY: number }) => {
    const rect = wrapRef.current?.querySelector('[data-stage]')?.getBoundingClientRect()
    if (!rect) return { x: 0, y: 0 }
    return { x: (e.clientX - rect.left) / scale, y: (e.clientY - rect.top) / scale }
  }

  function gesture(event: ReactPointerEvent<HTMLElement>, kind: 'move' | 'scale' | 'rotate') {
    if (!selected || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const base = project
    const start = framePoint(event)
    const t0 = selected.clip.transform
    const b0 = boxOf(t0, selected.size, frame, selected.natural)
    const d0 = Math.hypot(start.x - b0.cx, start.y - b0.cy) || 1
    let last = base
    if (kind === 'move') setDragging(true)
    capture(
      event,
      (e) => {
        const at = framePoint(e)
        let next: Transform = t0
        if (kind === 'move') {
          const moved = { ...t0, x: t0.x + at.x - start.x, y: t0.y + at.y - start.y }
          if (e.altKey) {
            setGuides([])
            next = moved
          } else {
            const s = snapMove(
              boxOf(moved, selected.size, frame, selected.natural),
              frame,
              SNAP_PX / scale,
            )
            setGuides(s.guides)
            next = { ...moved, x: moved.x + s.dx, y: moved.y + s.dy }
          }
        } else if (kind === 'scale') {
          const d = Math.hypot(at.x - b0.cx, at.y - b0.cy)
          next = { ...t0, scale: clampScale((t0.scale * d) / d0) }
        } else {
          const deg = (Math.atan2(at.y - b0.cy, at.x - b0.cx) * 180) / Math.PI + 90
          next = { ...t0, rotation: normalizeAngle(e.shiftKey ? snapAngle(deg) : deg) }
        }
        last = editAt(base, selected.clip.id, { transform: next }, time)
        onPreview(last)
      },
      () => {
        setGuides([])
        setDragging(false)
        if (last !== base) onCommit(last, base)
      },
    )
  }

  /** A click on the picture selects the topmost clip under the pointer. */
  function pick(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    const at = framePoint(event)
    const layers = layersAt(project, time, (id) => media.get(id)?.duration)
    const hits = layerClips(layers)
      .reverse()
      .filter(({ clip }) => {
        if (clip.kind === 'text' && clip.text) {
          const size = textSize(clip.text, frame)
          return hitBox(boxOf(clip.transform, size, frame, true), at.x, at.y)
        }
        const item = media.get(clip.sourceId)
        return item?.width && hitBox(boxOf(clip.transform, item, frame), at.x, at.y)
      })
    const hit = hits[0]?.clip
    onSelect(hit?.id ?? null)
    if (hit && hit.id === selected?.clip.id) gesture(event, 'move')
  }

  /* Eyedropper. */

  const [loupe, setLoupe] = useState<{ x: number; y: number; rgb: Rgb } | null>(null)
  const loupeRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!picking) {
      setLoupe(null)
      return
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onPickEnd()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [picking, onPickEnd])

  /** The color under the pointer on the picking clip, and the loupe around it. */
  function probe(e: { clientX: number; clientY: number }): Rgb | null {
    const clip = project.clips.find((c) => c.id === picking)
    const item = clip && media.get(clip.sourceId)
    const source = clip && pictures.current.get(clip.id)
    if (!clip || !item?.width || !source) {
      setLoupe(null)
      return null
    }
    const at = framePoint(e)
    const uv = uvAt(boxOf(clip.transform, item, frame), at.x, at.y, clip.transform)
    if (!uv) {
      setLoupe(null)
      return null
    }
    const rgb = sampleColor(source, item, uv.u, uv.v)
    const rect = wrapRef.current?.querySelector('[data-stage]')?.getBoundingClientRect()
    if (rgb && rect) {
      setLoupe({ x: e.clientX - rect.left, y: e.clientY - rect.top, rgb })
      const ctx = loupeRef.current?.getContext('2d')
      if (ctx) {
        ctx.imageSmoothingEnabled = false
        const half = LOUPE_PIXELS / 2
        ctx.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE)
        ctx.drawImage(
          source,
          uv.u * item.width - half,
          uv.v * item.height - half,
          LOUPE_PIXELS,
          LOUPE_PIXELS,
          0,
          0,
          LOUPE_SIZE,
          LOUPE_SIZE,
        )
      }
    }
    return rgb
  }

  function startPick(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    event.preventDefault()
    const first = probe(event)
    if (first) onPicked(rgbToHex(first), true)
    let last = first
    capture(
      event,
      (e) => {
        const rgb = probe(e)
        if (rgb) {
          last = rgb
          onPicked(rgbToHex(rgb), true)
        }
      },
      () => {
        if (last) onPicked(rgbToHex(last), false)
        onPickEnd()
      },
    )
  }

  return (
    <div ref={wrapRef} className="relative grid size-full min-h-0 place-items-center">
      <div
        data-stage
        className="relative overflow-hidden rounded-md shadow-2xl shadow-black/60"
        style={{ width: display.width, height: display.height }}
      >
        <canvas
          ref={canvasRef}
          className="block size-full bg-black"
          aria-label="Video preview"
          role="img"
        />
        {error && (
          <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-red-200">
            {error}
          </p>
        )}
        <div className="absolute inset-0" onPointerDown={pick} />
        {showGuides && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            <span className="absolute inset-y-0 left-1/2 border-l border-dashed border-white/30" />
            <span className="absolute inset-x-0 top-1/2 border-t border-dashed border-white/30" />
            {settings.ratio === '9:16' && (
              <span className="absolute top-[8%] right-[14%] bottom-[20%] left-[4%] rounded border border-dashed border-white/50">
                <span className="absolute top-1 left-1 text-[9px] text-white/80">Safe area</span>
              </span>
            )}
          </div>
        )}
        {guides.map((g) => (
          <span
            key={`${g.axis}${g.at}`}
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute bg-pink-400 shadow-[0_0_6px] shadow-pink-400',
              g.axis === 'x' ? 'inset-y-0 w-px' : 'inset-x-0 h-px',
            )}
            style={g.axis === 'x' ? { left: g.at * scale } : { top: g.at * scale }}
          />
        ))}
        {dragging && (
          <div aria-hidden="true" className="pointer-events-none absolute inset-0">
            {/* Title safe: 5% in from every edge. */}
            <span className="absolute inset-[5%] rounded-sm border border-dashed border-sky-300/70">
              <span className="absolute top-1 left-1 text-[9px] text-sky-200">Title safe</span>
            </span>
            {settings.ratio === '9:16' && (
              <>
                <span className="absolute inset-x-0 bottom-0 h-[20%] bg-amber-400/15">
                  <span className="absolute top-1 left-1 text-[9px] text-amber-200">
                    Covered by app captions
                  </span>
                </span>
                <span className="absolute top-[30%] right-0 bottom-[20%] w-[14%] bg-amber-400/15" />
              </>
            )}
          </div>
        )}
        {onScreen && box && editingClip?.text && (
          <TextEditor
            clip={editingClip}
            data={editingClip.text}
            box={box}
            scale={scale}
            frame={frame}
            onInput={onTextInput}
            onDone={() => onEditText(null)}
          />
        )}
        {onScreen && motion && !maskEdit && (
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-visible"
            width={display.width}
            height={display.height}
          >
            <polyline
              points={motion.line}
              fill="none"
              stroke="rgb(255 255 255 / 0.9)"
              strokeWidth="1.5"
              strokeDasharray="4 4"
              style={{ filter: 'drop-shadow(0 0 1.5px rgb(0 0 0 / 0.8))' }}
            />
            {motion.keys.map((k) => (
              <rect
                key={`${k.x},${k.y}`}
                x={k.x - 4}
                y={k.y - 4}
                width={8}
                height={8}
                transform={`rotate(45 ${k.x} ${k.y})`}
                fill="rgb(168 85 247)"
                stroke="white"
                strokeWidth="1.5"
              />
            ))}
          </svg>
        )}
        {onScreen &&
          box &&
          maskEdit &&
          selected?.clip.mask?.kind === 'shape' &&
          selected.clip.mask.shape.shape === 'pen' && (
            <PenOverlay
              box={box}
              scale={scale}
              width={display.width}
              height={display.height}
              path={selected.clip.mask.shape.path ?? []}
              invert={selected.clip.mask.invert}
              framePoint={framePoint}
              onChange={(path, done) => {
                const clip = selected.clip
                const mask = clip.mask
                if (!mask) return
                maskBase.current ??= project
                const next = editAt(
                  maskBase.current,
                  clip.id,
                  { mask: { ...mask, shape: { ...mask.shape, path } } },
                  time,
                )
                if (done) {
                  const base = maskBase.current
                  maskBase.current = null
                  onCommit(next, base)
                } else onPreview(next)
              }}
            />
          )}
        {onScreen &&
          box &&
          maskEdit &&
          selected?.clip.mask?.kind === 'shape' &&
          selected.clip.mask.shape.shape !== 'pen' && (
            <MaskOverlay
              box={box}
              scale={scale}
              shape={selected.clip.mask.shape}
              invert={selected.clip.mask.invert}
              framePoint={framePoint}
              onChange={(shape, done) => {
                const clip = selected.clip
                const mask = clip.mask
                if (!mask) return
                maskBase.current ??= project
                const next = editAt(maskBase.current, clip.id, { mask: { ...mask, shape } }, time)
                if (done) {
                  const base = maskBase.current
                  maskBase.current = null
                  onCommit(next, base)
                } else onPreview(next)
              }}
              onInvert={() => {
                const mask = selected.clip.mask
                if (!mask) return
                onCommit(
                  editAt(
                    project,
                    selected.clip.id,
                    { mask: { ...mask, invert: !mask.invert } },
                    time,
                  ),
                  project,
                )
              }}
            />
          )}
        {onScreen &&
          box &&
          !editingClip &&
          !(maskEdit && selected?.clip.mask?.kind === 'shape') && (
            // biome-ignore lint/a11y/noStaticElementInteractions: double click types into a text; Enter does the same from the keyboard
            <div
              className="absolute cursor-move touch-none"
              style={{
                left: (box.cx - box.width / 2) * scale,
                top: (box.cy - box.height / 2) * scale,
                width: box.width * scale,
                height: box.height * scale,
                transform: `rotate(${box.angle}rad)`,
              }}
              onPointerDown={(e) => gesture(e, 'move')}
              onDoubleClick={() => {
                if (selected?.clip.kind === 'text') onEditText(selected.clip.id)
              }}
              title={selected?.clip.kind === 'text' ? 'Double click to edit the text' : undefined}
            >
              <span className="pointer-events-none absolute -inset-px border-[1.5px] border-purple-400" />
              {(
                [
                  '-left-1.5 -top-1.5 cursor-nwse-resize',
                  '-right-1.5 -top-1.5 cursor-nesw-resize',
                  '-right-1.5 -bottom-1.5 cursor-nwse-resize',
                  '-left-1.5 -bottom-1.5 cursor-nesw-resize',
                ] as const
              ).map((pos) => (
                <span
                  key={pos}
                  className={cn(
                    'absolute size-3 rounded-sm border-[1.5px] border-purple-600 bg-white',
                    pos,
                  )}
                  onPointerDown={(e) => gesture(e, 'scale')}
                />
              ))}
              <span className="pointer-events-none absolute -top-6 left-1/2 h-5 w-px bg-purple-400" />
              <span
                title="Rotate (Shift snaps to 15°)"
                className="absolute -top-8 left-1/2 size-3.5 -translate-x-1/2 cursor-grab rounded-full border-[1.5px] border-purple-600 bg-white"
                onPointerDown={(e) => gesture(e, 'rotate')}
              />
            </div>
          )}
        {picking && (
          <div
            role="application"
            aria-label="Pick the screen color: click or drag on the picture, Escape cancels"
            className="absolute inset-0 cursor-crosshair touch-none"
            onPointerDown={startPick}
            onPointerMove={(e) => {
              if (e.buttons === 0) probe(e)
            }}
            onPointerLeave={() => setLoupe(null)}
          >
            <p className="pointer-events-none absolute inset-x-0 top-2 mx-auto w-fit max-w-[calc(100%-16px)] truncate rounded-full bg-black/70 px-3 py-1 text-[11px] font-medium whitespace-nowrap text-white shadow-lg backdrop-blur">
              {pickHint} · Esc to cancel
            </p>
          </div>
        )}
        {picking && (
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+14px)] flex-col items-center gap-1',
              loupe ? 'flex' : 'hidden',
            )}
            style={loupe ? { left: loupe.x, top: loupe.y } : undefined}
          >
            <div className="relative overflow-hidden rounded-full border-2 border-white shadow-xl ring-1 shadow-black/50 ring-black/40">
              <canvas
                ref={loupeRef}
                width={LOUPE_SIZE}
                height={LOUPE_SIZE}
                className="block size-24 [image-rendering:pixelated]"
              />
              <span className="absolute top-1/2 left-1/2 size-[9px] -translate-1/2 border border-white outline outline-1 outline-black/60" />
            </div>
            {loupe && (
              <span className="flex items-center gap-1.5 rounded-full bg-black/75 px-2 py-0.5 font-mono text-[10px] text-white">
                <span
                  className="size-2.5 rounded-full ring-1 ring-white/60"
                  style={{ background: rgbToHex(loupe.rgb) }}
                />
                {rgbToHex(loupe.rgb).toUpperCase()}
              </span>
            )}
          </div>
        )}
        {compare && <CompareSplit split={compare.split} onSplit={onCompareSplit} />}
        {status && (
          <p className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5 rounded-full bg-black/70 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg backdrop-blur">
            <span className="size-1.5 animate-pulse rounded-full bg-fuchsia-400" />
            {status}
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * Compare: a line over the frame, Before (no Filter, no Adjust) on its
 * left. Drag the knob, or focus it and use the arrow keys.
 */
function CompareSplit({ split, onSplit }: { split: number; onSplit: (split: number) => void }) {
  const at = `${split * 100}%`
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      <span
        className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.35)]"
        style={{ left: at }}
      />
      {split > 0.08 && (
        <span className="absolute top-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-[11px] font-semibold text-white">
          Before
        </span>
      )}
      {split < 0.92 && (
        <span className="absolute top-2 right-2 rounded-md bg-purple-600/90 px-2 py-0.5 text-[11px] font-semibold text-white">
          After
        </span>
      )}
      <button
        type="button"
        role="slider"
        aria-label="Before and after split"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(split * 100)}
        title="Drag to compare · \ shows Before while held"
        className="pointer-events-auto absolute top-1/2 grid size-8 -translate-1/2 cursor-ew-resize touch-none place-items-center rounded-full border-2 border-white bg-zinc-900/85 text-white shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
        style={{ left: at }}
        onPointerDown={(e) => {
          e.preventDefault()
          const box = e.currentTarget.parentElement?.getBoundingClientRect()
          if (!box) return
          capture(
            e,
            (m) => onSplit(Math.min(1, Math.max(0, (m.clientX - box.left) / box.width))),
            () => {},
          )
        }}
        onKeyDown={(e) => {
          const step = e.shiftKey ? 0.1 : 0.02
          if (e.key === 'ArrowLeft') onSplit(Math.max(0, split - step))
          else if (e.key === 'ArrowRight') onSplit(Math.min(1, split + step))
          else if (e.key === 'Home') onSplit(0)
          else if (e.key === 'End') onSplit(1)
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-4"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          aria-hidden="true"
        >
          <path d="m9 6-6 6 6 6M15 6l6 6-6 6" />
        </svg>
      </button>
    </div>
  )
}

function withFilter(layer: Layer, clipId: string, filter: FilterSettings): Layer {
  const swap = <T extends { clip: VClip }>(side: T): T =>
    side.clip.id === clipId ? { ...side, clip: { ...side.clip, filter } } : side
  if (layer.kind === 'effect' || layer.kind === 'adjust') return layer
  return layer.kind === 'clip'
    ? swap(layer)
    : { ...layer, from: swap(layer.from), to: swap(layer.to) }
}

/**
 * Typing on the preview: a textarea laid exactly over the text, its own
 * letters transparent, so the caret and selection sit on the drawn text
 * while the canvas shows the real look as it changes.
 */
function TextEditor({
  clip,
  data,
  box,
  scale,
  frame,
  onInput,
  onDone,
}: {
  clip: VClip
  data: TextData
  box: { cx: number; cy: number; width: number; height: number; angle: number }
  scale: number
  frame: Size
  onInput: (content: string) => void
  onDone: () => void
}) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const layout = textLayout(data, frame)
  const k = clip.transform.scale * scale
  const s = data.style
  // biome-ignore lint/correctness/useExhaustiveDependencies: select everything once, when editing starts
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.focus()
    el.select()
  }, [clip.id])
  return (
    <textarea
      ref={ref}
      aria-label="Text"
      value={data.content}
      spellCheck={false}
      onChange={(e) => onInput(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) {
          e.preventDefault()
          onDone()
        }
      }}
      className="absolute resize-none overflow-hidden rounded-sm bg-transparent outline-2 outline-offset-0 outline-fuchsia-400 outline-dashed selection:bg-fuchsia-500/40"
      style={{
        left: (box.cx - box.width / 2) * scale,
        top: (box.cy - box.height / 2) * scale,
        width: box.width * scale,
        height: box.height * scale,
        transform: `rotate(${box.angle}rad)`,
        padding: (layout.margin + layout.pad) * k,
        font: cssFont(s.font, s.weight, s.italic, layout.fontPx * k),
        lineHeight: `${layout.lineHeight * k}px`,
        letterSpacing: `${layout.letterSpacing * k}px`,
        textAlign: s.align,
        textTransform:
          s.textCase === 'upper'
            ? 'uppercase'
            : s.textCase === 'lower'
              ? 'lowercase'
              : s.textCase === 'title'
                ? 'capitalize'
                : 'none',
        whiteSpace: s.width ? 'pre-wrap' : 'pre',
        color: 'transparent',
        caretColor: '#f0abfc',
      }}
    />
  )
}
