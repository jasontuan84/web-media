import { FilePlus2, Plus } from 'lucide-react'
import {
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { usePageFileDrag } from '@/components/tool/FileDropArea'
import { cn } from '@/lib/cn'
import { formatTime, tickStep } from '../split/split'
import { ClipBlock, type ClipGrip } from './ClipBlock'
import {
  audibleTracks,
  type Clip,
  clipEnd,
  moveClip,
  type Project,
  projectDuration,
  snapPoints,
  snapTo,
  type Track,
  trimClip,
  updateClip,
} from './project'
import type { Source } from './sources'
import { TrackHeader } from './TrackHeader'

export const HEADER_W = 220
const RULER_H = 32
export const ROW_H = 96
const FOOTER_H = 56
/** Snap distance in screen pixels, so it feels the same at every zoom. */
const SNAP_PX = 10
/** Movement before a press on a clip becomes a drag (a smaller one is a click). */
const DRAG_PX = 4
export const MIN_PPS = 2
export const MAX_PPS = 1000

type DropMode = 'at' | 'end' | 'new'

export interface TimelineHandle {
  /** Zooms around the playhead. */
  zoomBy: (factor: number) => void
  /** Fits the whole project in the view. */
  fit: () => void
}

interface Props {
  project: Project
  sources: Map<string, Source>
  pps: number
  onPps: (pps: number) => void
  playing: boolean
  /** Live playhead time, read every frame while playing. */
  getTime: () => number
  /** Playhead time while stopped. */
  time: number
  snap: boolean
  onSeek: (seconds: number) => void
  onSelect: (selection: string[], activeTrack?: string | null) => void
  /** Live state while dragging, without an undo step. */
  onPreview: (project: Project) => void
  /** End of a drag: one undo step back to `base`. */
  onCommit: (project: Project, base: Project) => void
  onTrackChange: (id: string, patch: Partial<Omit<Track, 'id'>>) => void
  onTrackMove: (id: string, direction: -1 | 1) => void
  onTrackRemove: (id: string) => void
  onAddTrack: () => void
  onBrowse: () => void
  /** Files dropped on a lane go to that track at that time; elsewhere, to new tracks. */
  onDropFiles: (files: File[], target: { trackId: string; at: number } | null) => void
  ref?: Ref<TimelineHandle>
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/** Pointer-capture drag on the pressed element. */
function capture(
  event: ReactPointerEvent<HTMLElement>,
  onMove: (e: PointerEvent) => void,
  onEnd: (e: PointerEvent) => void,
) {
  const target = event.currentTarget
  target.setPointerCapture(event.pointerId)
  const up = (e: PointerEvent) => {
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', up)
    target.removeEventListener('pointercancel', up)
    onEnd(e)
  }
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', up)
  target.addEventListener('pointercancel', up)
}

/**
 * Multitrack timeline: a ruler, one row per track (mixer strip on the left,
 * clips on the right), a playhead across all rows. Scrolls both ways; the
 * ruler and the strips stay pinned.
 */
export function Timeline({
  project,
  sources,
  pps,
  onPps,
  playing,
  getTime,
  time,
  snap,
  onSeek,
  onSelect,
  onPreview,
  onCommit,
  onTrackChange,
  onTrackMove,
  onTrackRemove,
  onAddTrack,
  onBrowse,
  onDropFiles,
  ref,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const hoverRef = useRef<HTMLDivElement>(null)
  const hoverLabelRef = useRef<HTMLSpanElement>(null)
  const [view, setView] = useState({ left: 0, width: 800 })
  const [snappedAt, setSnappedAt] = useState<number | null>(null)
  /** Where dropped files would land: a time on a track, the end of a track, or a new track. */
  const [dropTarget, setDropTarget] = useState<{
    trackId: string | null
    at: number
    mode: DropMode
  } | null>(null)
  const fileDrag = usePageFileDrag()
  useEffect(() => {
    if (!fileDrag) setDropTarget(null)
  }, [fileDrag])
  /** Time to keep under the same screen x after a zoom. */
  const anchor = useRef<{ time: number; x: number } | null>(null)

  const { tracks, clips, selection, activeTrack } = project
  const duration = projectDuration(project)
  const audible = useMemo(() => audibleTracks(tracks), [tracks])
  const laneWidth = Math.max((duration + Math.max(10, duration * 0.25)) * pps, view.width)
  const height = RULER_H + tracks.length * ROW_H + FOOTER_H

  /* View: scroll position and size, for drawing only what is visible. */

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() =>
        setView({ left: el.scrollLeft, width: Math.max(100, el.clientWidth - HEADER_W) }),
      )
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    update()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
      cancelAnimationFrame(frame)
    }
  }, [])

  // After a zoom, scroll so the anchored time stays where it was on screen.
  useLayoutEffect(() => {
    const el = scrollRef.current
    const a = anchor.current
    if (!el || !a) return
    el.scrollLeft = Math.max(0, a.time * pps - a.x)
    anchor.current = null
  }, [pps])

  const zoomAround = useCallback(
    (next: number, t: number, x: number) => {
      const value = clamp(next, MIN_PPS, MAX_PPS)
      if (value === pps) return
      anchor.current = { time: t, x }
      onPps(value)
    },
    [pps, onPps],
  )

  useImperativeHandle(
    ref,
    () => ({
      zoomBy(factor) {
        const el = scrollRef.current
        if (!el) return
        const t = playing ? getTime() : time
        const width = el.clientWidth - HEADER_W
        const x = t * pps - el.scrollLeft
        zoomAround(pps * factor, t, x >= 0 && x <= width ? x : width / 2)
      },
      fit() {
        const el = scrollRef.current
        if (!el) return
        const width = el.clientWidth - HEADER_W - 24
        anchor.current = { time: 0, x: 0 }
        onPps(clamp(width / Math.max(duration, 1), MIN_PPS, MAX_PPS))
      },
    }),
    [playing, getTime, time, pps, zoomAround, onPps, duration],
  )

  // Pinch or Ctrl/⌘ + wheel zooms around the pointer; a plain wheel scrolls.
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const x = e.clientX - el.getBoundingClientRect().left - HEADER_W
      const t = (el.scrollLeft + x) / pps
      zoomAround(pps * Math.exp(-e.deltaY * 0.0025), t, x)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [pps, zoomAround])

  /* Playhead: moved by direct style writes, so playback never re-renders the clips. */

  useEffect(() => {
    const place = (t: number) => {
      const x = `translateX(${HEADER_W + t * pps}px)`
      if (lineRef.current) lineRef.current.style.transform = x
      if (headRef.current) headRef.current.style.transform = x
    }
    if (!playing) {
      place(time)
      return
    }
    let frame = requestAnimationFrame(function tick() {
      const t = getTime()
      place(t)
      // Page along with the playhead, like a DAW.
      const el = scrollRef.current
      if (el) {
        const x = t * pps
        const width = el.clientWidth - HEADER_W
        if (x > el.scrollLeft + width - 16 || x < el.scrollLeft) el.scrollLeft = x - width * 0.1
      }
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, time, pps, getTime])

  /* Geometry. */

  const timeAt = (clientX: number) => {
    const el = scrollRef.current
    if (!el) return 0
    return Math.max(0, (clientX - el.getBoundingClientRect().left - HEADER_W + el.scrollLeft) / pps)
  }
  const trackAt = (clientY: number): Track | undefined => {
    const top = contentRef.current?.getBoundingClientRect().top ?? 0
    const row = Math.floor((clientY - top - RULER_H) / ROW_H)
    return tracks[clamp(row, 0, tracks.length - 1)]
  }
  const now = () => (playing ? getTime() : time)

  /** `t` snapped to `points` when close enough, unless snapping is off or Alt is held. */
  function snapped(t: number, points: number[], alt: boolean) {
    if (!snap || alt) return { t, at: null }
    const hit = snapTo(t, points, SNAP_PX / pps)
    return { t: hit ?? t, at: hit }
  }

  /* Seeking: ruler and empty lane space. */

  function scrub(event: ReactPointerEvent<HTMLElement>, trackId?: string) {
    if (event.button !== 0) return
    event.preventDefault()
    if (trackId) onSelect(event.shiftKey ? selection : [], trackId)
    const points = snapPoints(project, -1)
    const seek = (e: { clientX: number; altKey: boolean }) => {
      const s = snapped(timeAt(e.clientX), points, e.altKey)
      setSnappedAt(s.at)
      onSeek(s.t)
    }
    seek(event)
    capture(event, seek, () => setSnappedAt(null))
  }

  /* Clip gestures: move, trim, fades. */

  const onGrip = (event: ReactPointerEvent<HTMLElement>, clip: Clip, grip: ClipGrip) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()

    if (grip === 'body' && (event.shiftKey || event.metaKey || event.ctrlKey)) {
      const has = selection.includes(clip.id)
      onSelect(has ? selection.filter((s) => s !== clip.id) : [...selection, clip.id], clip.trackId)
      return
    }
    const keepGroup = grip === 'body' && selection.includes(clip.id)
    const base: Project = {
      ...project,
      selection: keepGroup ? selection : [clip.id],
      activeTrack: clip.trackId,
    }
    onSelect(base.selection, clip.trackId)

    const x0 = event.clientX
    const y0 = event.clientY
    const points = snapPoints(base, now(), [clip.id])
    const sourceDuration =
      sources.get(clip.sourceId)?.duration ?? clip.offset + clip.duration * (clip.speed ?? 1)
    let dragging = false
    let last = base

    capture(
      event,
      (e) => {
        if (!dragging && Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_PX) return
        dragging = true
        const dt = (e.clientX - x0) / pps
        if (grip === 'body') {
          let start = clip.start + dt
          let at: number | null = null
          if (snap && !e.altKey) {
            // Either edge of the clip may lock onto a point; the closer one wins.
            const threshold = SNAP_PX / pps
            const head = snapTo(start, points, threshold)
            const tail = snapTo(start + clip.duration, points, threshold)
            const dHead = head === null ? Infinity : Math.abs(head - start)
            const dTail = tail === null ? Infinity : Math.abs(tail - start - clip.duration)
            if (dHead <= dTail && head !== null) {
              start = head
              at = head
            } else if (tail !== null) {
              start = tail - clip.duration
              at = tail
            }
          }
          setSnappedAt(at)
          const track = trackAt(e.clientY) ?? tracks.find((t) => t.id === clip.trackId)
          last = moveClip(base, clip.id, track?.id ?? clip.trackId, start)
        } else if (grip === 'start' || grip === 'end') {
          const edge = grip === 'start' ? clip.start : clipEnd(clip)
          const s = snapped(edge + dt, points, e.altKey)
          setSnappedAt(s.at)
          last = trimClip(base, clip.id, grip, s.t, sourceDuration)
        } else {
          const t = timeAt(e.clientX)
          last = updateClip(
            base,
            clip.id,
            grip === 'fadeIn' ? { fadeIn: t - clip.start } : { fadeOut: clipEnd(clip) - t },
          )
        }
        onPreview(last)
      },
      () => {
        setSnappedAt(null)
        if (dragging) onCommit(last, base)
      },
    )
  }

  /* Dropping files. */

  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files')
  /** Where files dropped at `clientX` land: never inside a clip, after it instead. */
  const dropTime = (clientX: number, trackId: string, mode: DropMode) => {
    const own = clips.filter((c) => c.trackId === trackId)
    if (mode === 'end') return own.reduce((end, c) => Math.max(end, clipEnd(c)), 0)
    const t = timeAt(clientX)
    const under = own.find((c) => t >= c.start && t < clipEnd(c))
    return under ? clipEnd(under) : t
  }
  const dropProps = (trackId: string | null, mode: DropMode) => ({
    onDragOver: (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'copy'
      const at = trackId ? dropTime(e.clientX, trackId, mode) : 0
      setDropTarget((d) =>
        d?.trackId === trackId && d.mode === mode && Math.abs(d.at - at) < 0.5 / pps
          ? d
          : { trackId, at, mode },
      )
    },
    onDragLeave: (e: DragEvent) => {
      // Moving onto a clip inside the block is not leaving it.
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
      setDropTarget((d) => (d?.trackId === trackId && d.mode === mode ? null : d))
    },
    onDrop: (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      e.stopPropagation()
      setDropTarget(null)
      const files = [...e.dataTransfer.files]
      onDropFiles(files, trackId ? { trackId, at: dropTime(e.clientX, trackId, mode) } : null)
    },
  })

  /* Ruler. */

  const step = tickStep(1, pps, 84)
  const ticks = useMemo(() => {
    const first = Math.max(0, Math.floor((view.left - 100) / pps / step) * step)
    const last = (view.left + view.width + 100) / pps
    const list: number[] = []
    for (let t = first; t <= last; t += step) list.push(Math.round(t * 1000) / 1000)
    return list
  }, [view, pps, step])
  const gridPx = step * pps

  const moveHover = (e: ReactPointerEvent) => {
    const t = timeAt(e.clientX)
    if (hoverRef.current) {
      hoverRef.current.style.transform = `translateX(${HEADER_W + t * pps}px)`
      hoverRef.current.style.opacity = '1'
    }
    if (hoverLabelRef.current) hoverLabelRef.current.textContent = formatTime(t)
  }
  const hideHover = () => {
    if (hoverRef.current) hoverRef.current.style.opacity = '0'
  }

  return (
    <div
      ref={scrollRef}
      className="relative max-h-[min(70vh,640px)] overflow-auto overscroll-x-contain rounded-2xl border border-zinc-200/70 bg-zinc-50/70 dark:border-white/10 dark:bg-black/30"
    >
      <div
        ref={contentRef}
        className="relative select-none"
        style={{ width: HEADER_W + laneWidth, height }}
        onPointerMove={moveHover}
        onPointerLeave={hideHover}
      >
        {/* Ruler, pinned to the top. */}
        <div className="sticky top-0 z-30 flex" style={{ height: RULER_H }}>
          <div
            className="sticky left-0 z-10 flex shrink-0 items-center justify-between border-r border-b border-zinc-200/70 bg-white/95 px-3 dark:border-white/10 dark:bg-[#170f2c]"
            style={{ width: HEADER_W }}
          >
            <span className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
              {tracks.length} {tracks.length === 1 ? 'track' : 'tracks'}
            </span>
            <button
              type="button"
              onClick={onAddTrack}
              title="Add an empty track"
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium text-purple-700 hover:bg-purple-500/10 dark:text-purple-300"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              Track
            </button>
          </div>
          <div
            className="relative flex-1 cursor-ew-resize border-b border-zinc-200/70 bg-white/90 dark:border-white/10 dark:bg-[#140c27]/95"
            onPointerDown={(e) => scrub(e)}
          >
            {ticks.map((t) => (
              <span
                key={t}
                className="absolute bottom-0 h-2 w-px bg-zinc-400/70"
                style={{ left: t * pps }}
              >
                <span className="absolute bottom-2.5 left-1 font-mono text-[10px] whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400">
                  {formatTime(t, { ms: step < 1 })}
                </span>
                <span
                  className="absolute bottom-0 h-1 w-px bg-zinc-400/50"
                  style={{ left: gridPx / 2 }}
                />
              </span>
            ))}
          </div>
          {/* Playhead head, in the ruler so it stays above the pinned row. */}
          <div ref={headRef} className="pointer-events-none absolute top-0 left-0 z-[5] h-full w-0">
            <svg
              viewBox="0 0 20 28"
              className="absolute top-0 left-0 h-7 w-5 -translate-x-1/2 drop-shadow-[0_2px_6px_rgba(217,70,239,0.6)]"
              aria-hidden="true"
            >
              <path
                d="M2 2h16v14l-8 10-8-10z"
                className="fill-fuchsia-500"
                stroke="white"
                strokeWidth="2"
              />
            </svg>
          </div>
        </div>

        {/* Tracks. */}
        {tracks.map((track, index) => {
          const active = track.id === activeTrack
          const dimmed = !audible.has(track.id)
          const own = clips.filter((c) => c.trackId === track.id)
          const dropping = dropTarget?.trackId === track.id
          const onHeader = dropping && dropTarget?.mode === 'end'
          return (
            <div key={track.id} className="flex" style={{ height: ROW_H }}>
              <div
                {...dropProps(track.id, 'end')}
                className={cn(
                  'sticky left-0 z-20 shrink-0',
                  onHeader && 'outline-2 -outline-offset-2 outline-purple-500',
                )}
                style={{ width: HEADER_W }}
              >
                <TrackHeader
                  track={track}
                  index={index}
                  count={tracks.length}
                  active={active}
                  silenced={!track.muted && dimmed}
                  clipCount={own.length}
                  onActivate={() => onSelect(selection, track.id)}
                  onChange={(patch) => onTrackChange(track.id, patch)}
                  onMove={(d) => onTrackMove(track.id, d)}
                  onRemove={() => onTrackRemove(track.id)}
                />
              </div>
              <div
                className={cn(
                  'relative flex-1 border-b border-zinc-200/70 dark:border-white/10',
                  active ? 'bg-purple-500/[0.06]' : index % 2 ? 'bg-zinc-900/[0.015]' : '',
                  fileDrag &&
                    !dropping &&
                    'outline-1 -outline-offset-4 outline-purple-400/60 outline-dashed',
                  dropping && 'bg-purple-500/15 outline-2 -outline-offset-2 outline-purple-500',
                )}
                style={{
                  backgroundImage: `repeating-linear-gradient(to right, rgb(113 113 122 / 0.12) 0 1px, transparent 1px ${gridPx}px)`,
                }}
                onPointerDown={(e) => scrub(e, track.id)}
                {...dropProps(track.id, 'at')}
              >
                {own.map((clip) => (
                  <ClipBlock
                    key={clip.id}
                    clip={clip}
                    color={track.color}
                    selected={selection.includes(clip.id)}
                    dimmed={dimmed}
                    pps={pps}
                    viewLeft={view.left}
                    viewWidth={view.width}
                    height={ROW_H - 12}
                    peaks={sources.get(clip.sourceId)?.peaks}
                    onGrip={onGrip}
                  />
                ))}
                {dropping && dropTarget && (
                  <span
                    className="pointer-events-none absolute inset-y-1 z-20 w-0.5 rounded bg-purple-500 shadow-[0_0_10px_2px] shadow-purple-500/50"
                    style={{ left: dropTarget.at * pps }}
                  >
                    <span className="absolute top-0 left-1.5 rounded bg-purple-600 px-1 font-mono text-[10px] whitespace-nowrap text-white">
                      {dropTarget.mode === 'end'
                        ? `Add to the end of ${track.name}`
                        : `Drop at ${formatTime(dropTarget.at)}`}
                    </span>
                  </span>
                )}
              </div>
            </div>
          )
        })}

        {/* Footer: add audio as new tracks. Pinned to the bottom so it is always in reach. */}
        <div
          className="sticky bottom-0 z-30 flex border-t border-zinc-200/70 bg-zinc-50/90 backdrop-blur dark:border-white/10 dark:bg-[#120b24]/90"
          style={{ height: FOOTER_H }}
        >
          <div
            className="sticky left-0 z-20 shrink-0 p-2"
            style={{ width: HEADER_W + Math.min(view.width, laneWidth) }}
          >
            <button
              type="button"
              onClick={onBrowse}
              {...dropProps(null, 'new')}
              className={cn(
                'flex size-full items-center justify-center gap-2 rounded-xl border-2 border-dashed text-sm font-medium transition',
                dropTarget?.mode === 'new'
                  ? 'scale-[1.01] border-purple-500 bg-purple-500/15 text-purple-700 shadow-lg shadow-purple-500/20 dark:text-purple-200'
                  : fileDrag
                    ? 'border-purple-400/80 bg-purple-500/5 text-purple-700 dark:text-purple-200'
                    : 'border-zinc-300/80 text-zinc-500 hover:border-purple-400 hover:text-purple-700 dark:border-white/15 dark:text-zinc-400 dark:hover:text-purple-200',
              )}
            >
              <FilePlus2 className="size-4" aria-hidden="true" />
              {dropTarget?.mode === 'new'
                ? 'Release to create a new track for each file'
                : fileDrag
                  ? 'Drop here for a new track, or on a track to add it there'
                  : 'Drop audio or video here, or click, to add it on a new track'}
            </button>
          </div>
        </div>

        {/* Pointer guide over the lanes. */}
        <div
          ref={hoverRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 z-10 w-px bg-zinc-900/25 opacity-0 dark:bg-white/30"
          style={{ top: RULER_H, height: tracks.length * ROW_H }}
        >
          <span
            ref={hoverLabelRef}
            className="absolute bottom-1 left-1.5 rounded bg-zinc-900 px-1 font-mono text-[10px] whitespace-nowrap text-white tabular-nums dark:bg-white dark:text-zinc-900"
          />
        </div>

        {/* Snap guide while a drag is locked onto a point. */}
        {snappedAt !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 z-30 w-0"
            style={{ left: HEADER_W + snappedAt * pps, height: RULER_H + tracks.length * ROW_H }}
          >
            <span className="absolute inset-y-0 left-0 w-px -translate-x-1/2 bg-amber-300 shadow-[0_0_10px_2px] shadow-amber-300/60" />
            <span className="absolute top-8 left-1.5 rounded bg-amber-300 px-1 font-mono text-[10px] font-semibold whitespace-nowrap text-zinc-900 tabular-nums">
              {formatTime(snappedAt)}
            </span>
          </div>
        )}

        {/* Playhead line across all tracks; the pinned strips cover it when scrolled. */}
        <div
          ref={lineRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-10 w-0"
          style={{ height: RULER_H + tracks.length * ROW_H }}
        >
          <span className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_12px_2px] shadow-fuchsia-500/70" />
        </div>
      </div>
    </div>
  )
}
