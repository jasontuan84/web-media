import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { cn } from '@/lib/cn'
import type { FilterSettings } from './filters'
import type { MediaItem } from './media'
import { updateClip, type VClip, type VProject } from './project'
import { Compositor } from './render/compositor'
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
}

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
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const compositor = useRef<Compositor | null>(null)
  const pool = useRef<VideoPool | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [display, setDisplay] = useState({ width: 0, height: 0 })
  const [guides, setGuides] = useState<Guide[]>([])

  // Everything the render loop reads, kept fresh without restarting it.
  const live = useRef({ project, media, settings, frame, filterOverride, playing, getTime, time })
  live.current = { project, media, settings, frame, filterOverride, playing, getTime, time }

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

  // While playing, draw every animation frame; otherwise whenever something changes.
  useEffect(() => {
    if (!playing) {
      pool.current?.pauseAll()
      draw.current()
      return
    }
    let frameId = requestAnimationFrame(function tick() {
      draw.current()
      frameId = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frameId)
  }, [playing])

  // biome-ignore lint/correctness/useExhaustiveDependencies: redraw when what is shown changes
  useEffect(() => {
    if (!playing) draw.current()
  }, [project, media, settings, time, filterOverride, playing])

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
      </div>
    </div>
  )
}

function withFilter(layer: Layer, clipId: string, filter: FilterSettings): Layer {
  const swap = <T extends { clip: VClip }>(side: T): T =>
    side.clip.id === clipId ? { ...side, clip: { ...side.clip, filter } } : side
  return layer.kind === 'clip'
    ? swap(layer)
    : { ...layer, from: swap(layer.from), to: swap(layer.to) }
}
