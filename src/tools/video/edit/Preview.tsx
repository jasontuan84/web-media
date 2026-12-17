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
import type { MediaItem } from './media'
import { sampleColor } from './pixels'
import { updateClip, type VClip, type VProject } from './project'
import {
  Compositor,
  type InspectView,
  type MaskSample,
  type PictureSource,
} from './render/compositor'
import { VideoPool } from './render/videoPool'
import { type Layer, layerClips, layersAt } from './scene'
import type { ProjectSettings } from './settings'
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
}

/** Length of the looping try-out of a hovered effect, in seconds. */
const TRY_LENGTH = 4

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
}: Props) {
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
    let queued = 0
    const render = () => {
      const c = compositor.current
      if (!c) return
      const s = live.current
      const t = s.playing ? s.getTime() : s.time
      const durationOf = (id: string) => s.media.get(id)?.duration
      let layers = layersAt(s.project, t, durationOf)
      const override = s.filterOverride
      if (override) layers = layers.map((l) => withFilter(l, override.clipId, override.filter))
      if (s.effectPreview) {
        const local = (performance.now() / 1000) % TRY_LENGTH
        const u = effectUniforms(newEffect(s.effectPreview), local, TRY_LENGTH)
        if (u) layers = [...layers, { kind: 'effect', effect: u }]
      }
      const active = new Set<string>()
      const elements = new Map<string, HTMLVideoElement>()
      for (const { clip, sourceTime } of layerClips(layers)) {
        const item = s.media.get(clip.sourceId)
        if (clip.kind !== 'video' || !item) continue
        const el = videos.get(clip.id, item.url)
        active.add(clip.id)
        elements.set(clip.id, el)
        const end = item.duration - 0.05
        if (s.playing && sourceTime < end) {
          if (el.paused) {
            el.currentTime = sourceTime
            void el.play().catch(() => {})
          } else if (Math.abs(el.currentTime - sourceTime) > DRIFT) {
            el.currentTime = sourceTime
          }
        } else {
          if (!el.paused) el.pause()
          if (Math.abs(el.currentTime - sourceTime) > 0.001 && !el.seeking)
            el.currentTime = sourceTime
        }
      }
      videos.settle(active)
      pictures.current.clear()
      for (const { clip } of layerClips(layers)) {
        const item = s.media.get(clip.sourceId)
        const picture = clip.kind === 'image' ? item?.bitmap : elements.get(clip.id)
        if (picture) pictures.current.set(clip.id, picture)
      }
      c.render({
        frame: s.frame,
        layers,
        background: s.settings.background,
        pictureOf: (clip: VClip) => {
          const item = s.media.get(clip.sourceId)
          if (!item) return null
          return clip.kind === 'image' ? item.bitmap : (elements.get(clip.id) ?? null)
        },
        sizeOf: (clip: VClip) => {
          const item = s.media.get(clip.sourceId)
          return item?.width ? { width: item.width, height: item.height } : undefined
        },
        maskOf: s.maskOf,
        inspect: s.inspect,
        checker: s.checker,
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

  // While playing or trying an effect, draw every animation frame; otherwise whenever something changes.
  useEffect(() => {
    if (!playing && !effectPreview) {
      pool.current?.pauseAll()
      draw.current()
      return
    }
    let frameId = requestAnimationFrame(function tick() {
      draw.current()
      frameId = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frameId)
  }, [playing, effectPreview])

  // biome-ignore lint/correctness/useExhaustiveDependencies: redraw when what is shown changes
  useEffect(() => {
    if (!playing) draw.current()
  }, [project, media, settings, time, filterOverride, playing, maskVersion, inspect, checker])

  /* Transform box. */

  const scale = display.width / frame.width
  const selected = useMemo(() => {
    if (project.selection.length !== 1) return null
    const clip = project.clips.find((c) => c.id === project.selection[0])
    const channel = clip && project.tracks.find((t) => t.id === clip.trackId)
    if (!clip || clip.kind === 'audio' || !channel?.visible) return null
    const item = media.get(clip.sourceId)
    if (!item?.width) return null
    return { clip, size: { width: item.width, height: item.height } }
  }, [project, media])
  const onScreen =
    selected &&
    !playing &&
    time >= selected.clip.start &&
    time < selected.clip.start + selected.clip.duration
  const box = selected ? boxOf(selected.clip.transform, selected.size, frame) : null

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
    const b0 = boxOf(t0, selected.size, frame)
    const d0 = Math.hypot(start.x - b0.cx, start.y - b0.cy) || 1
    let last = base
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
            const s = snapMove(boxOf(moved, selected.size, frame), frame, SNAP_PX / scale)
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
        last = updateClip(base, selected.clip.id, { transform: next })
        onPreview(last)
      },
      () => {
        setGuides([])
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
        {onScreen && box && (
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
              Click the screen color · Esc to cancel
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

function withFilter(layer: Layer, clipId: string, filter: FilterSettings): Layer {
  const swap = <T extends { clip: VClip }>(side: T): T =>
    side.clip.id === clipId ? { ...side, clip: { ...side.clip, filter } } : side
  if (layer.kind === 'effect') return layer
  return layer.kind === 'clip'
    ? swap(layer)
    : { ...layer, from: swap(layer.from), to: swap(layer.to) }
}
