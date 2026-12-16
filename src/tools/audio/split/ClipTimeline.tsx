import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { barsPath } from '@/components/media/Waveform'
import { cn } from '@/lib/cn'
import { type Clip, snapPoints, snapTo } from './clips'
import { formatTime, tickStep } from './split'

interface Props {
  peaks: Float32Array | null
  duration: number
  /** Playhead position in seconds. */
  time: number
  playing: boolean
  onSeek: (seconds: number) => void
  clips: Clip[]
  colors: string[]
  selected: number | null
  onSelect: (index: number) => void
  /** Dragging the cut after clip `index`. `done` is true on release. */
  onCutDrag: (index: number, seconds: number, done: boolean) => void
  zoom: number
  /** Magnet: the playhead snaps to cuts, and trim handles snap to the playhead. Alt bypasses it. */
  snap: boolean
  /** Range being typed in "Cut a range", shown on the ruler. */
  preview?: { start: number; end: number } | null
}

const TRACK = 112
const BAR = 2
const GAP = 1
const PAD = 12
/** Snap distance in screen pixels, so it feels the same at every zoom. */
const SNAP_PX = 10

export const clipLabel = (index: number) => String(index + 1).padStart(2, '0')

/**
 * CapCut-style timeline: a ruler, one track of clips with their own waveform,
 * a draggable playhead, and trim handles on the selected clip.
 */
export function ClipTimeline({
  peaks,
  duration,
  time,
  playing,
  onSeek,
  clips,
  colors,
  selected,
  onSelect,
  onCutDrag,
  zoom,
  preview,
  snap,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [viewWidth, setViewWidth] = useState(800)
  const [hover, setHover] = useState<{ t: number; snapped: boolean } | null>(null)
  /** Where a drag is snapped right now, for the snap guide. */
  const [snappedAt, setSnappedAt] = useState<number | null>(null)
  const cuts = useMemo(() => snapPoints(clips), [clips])

  const bars = peaks ?? new Float32Array(400).fill(0.04)
  const svgWidth = bars.length * (BAR + GAP)
  const path = useMemo(() => barsPath(bars, 100, BAR, GAP), [bars])
  const frac = (t: number) => Math.min(Math.max(t, 0), duration) / duration
  const pct = (t: number) => `${frac(t) * 100}%`

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const observer = new ResizeObserver(() => setViewWidth(el.clientWidth))
    observer.observe(el)
    setViewWidth(el.clientWidth)
    return () => observer.disconnect()
  }, [])

  // Keep the playhead in view when zooming, and follow it while playing.
  const timeRef = useRef(time)
  timeRef.current = time
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-center only when zoom changes
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = frac(timeRef.current) * (el.scrollWidth - 2 * PAD) - el.clientWidth / 2
  }, [zoom])
  useEffect(() => {
    const el = scrollRef.current
    if (!el || !playing || zoom === 1) return
    const x = (time / duration) * (el.scrollWidth - 2 * PAD) + PAD
    if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 2 * PAD) {
      el.scrollLeft = x - el.clientWidth * 0.15
    }
  }, [time, playing, zoom, duration])

  const timeAt = (clientX: number) => {
    const rect = contentRef.current?.getBoundingClientRect()
    if (!rect) return 0
    return Math.min(Math.max(((clientX - rect.left) / rect.width) * duration, 0), duration)
  }

  /** Time under the pointer, snapped to one of `points` when close enough (unless Alt is held). */
  function resolve(clientX: number, altKey: boolean, points: number[]) {
    const t = timeAt(clientX)
    const width = contentRef.current?.getBoundingClientRect().width ?? 0
    if (!snap || altKey || !width) return { t, snapped: null }
    const snapped = snapTo(t, points, (SNAP_PX / width) * duration)
    return { t: snapped ?? t, snapped }
  }

  /** Pointer-capture drag: calls `onMove` with the (snapped) time under the pointer. */
  function drag(
    event: ReactPointerEvent<HTMLElement>,
    points: number[],
    onMove: (t: number) => void,
    onEnd?: (t: number) => void,
  ) {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    const at = (e: { clientX: number; altKey: boolean }) => {
      const { t, snapped } = resolve(e.clientX, e.altKey, points)
      setSnappedAt(snapped)
      return t
    }
    onMove(at(event))
    const move = (e: PointerEvent) => onMove(at(e))
    const up = (e: PointerEvent) => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      onEnd?.(at(e))
      setSnappedAt(null)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  const step = tickStep(duration, viewWidth * zoom, 90)
  const ticks = useMemo(() => {
    const list: number[] = []
    for (let t = 0; t <= duration + 1e-6; t += step) list.push(t)
    return list
  }, [duration, step])

  const current = selected !== null ? clips[selected] : undefined

  return (
    <div
      ref={scrollRef}
      className="relative [scrollbar-width:thin] overflow-x-auto overflow-y-hidden rounded-2xl border border-zinc-200/70 bg-zinc-100/60 px-3 dark:border-white/10 dark:bg-black/30"
    >
      <div ref={contentRef} className="relative select-none" style={{ width: `${zoom * 100}%` }}>
        {/* Ruler: click or drag to move the playhead. */}
        <div
          className="relative h-8 cursor-ew-resize border-b border-zinc-200/70 dark:border-white/10"
          onPointerDown={(e) => drag(e, cuts, onSeek)}
        >
          {preview && (
            <span
              aria-hidden="true"
              className="absolute inset-y-1 rounded-md border border-dashed border-fuchsia-400 bg-fuchsia-500/15"
              style={{
                left: pct(preview.start),
                width: `calc(${pct(preview.end)} - ${pct(preview.start)})`,
              }}
            />
          )}
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute bottom-0 h-2 w-px bg-zinc-400/60"
              style={{ left: pct(t) }}
            >
              {/* No label where it would be cut off at the right edge. */}
              {(duration - t) / step > 0.6 && (
                <span className="absolute bottom-2.5 left-1 font-mono text-[10px] whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400">
                  {formatTime(t, { ms: step < 1 })}
                </span>
              )}
            </span>
          ))}
        </div>

        {/* Track. */}
        <div
          className="relative"
          style={{ height: TRACK + 20 }}
          onPointerMove={(e) => {
            const { t, snapped } = resolve(e.clientX, e.altKey, cuts)
            setHover({ t, snapped: snapped !== null })
          }}
          onPointerLeave={() => setHover(null)}
        >
          {clips.map((clip, i) => {
            const color = colors[i % colors.length]
            const length = clip.end - clip.start
            const isSelected = i === selected
            return (
              <button
                key={`${clip.start}-${clip.end}`}
                type="button"
                aria-pressed={isSelected}
                aria-label={`Clip ${clipLabel(i)}, ${formatTime(clip.start)} to ${formatTime(clip.end)}${clip.removed ? ', deleted' : ''}`}
                onPointerDown={(e) => {
                  onSelect(i)
                  drag(e, cuts, onSeek)
                }}
                onClick={() => onSelect(i)}
                className={cn(
                  'absolute top-2.5 cursor-pointer overflow-hidden rounded-lg text-left transition-shadow outline-none',
                  'focus-visible:ring-2 focus-visible:ring-purple-400',
                  isSelected && 'z-10',
                )}
                style={{
                  height: TRACK,
                  left: `calc(${pct(clip.start)} + 1px)`,
                  width: `calc(${pct(clip.end)} - ${pct(clip.start)} - 2px)`,
                  background: clip.removed
                    ? 'repeating-linear-gradient(135deg, rgb(113 113 122 / 0.16) 0 6px, transparent 6px 12px)'
                    : `linear-gradient(to bottom, ${color}55, ${color}22)`,
                  boxShadow: isSelected
                    ? `inset 0 0 0 2px white, 0 0 0 1px ${color}, 0 8px 28px -6px ${color}`
                    : `inset 0 0 0 1px ${clip.removed ? 'rgb(113 113 122 / 0.35)' : `${color}88`}`,
                }}
              >
                <svg
                  viewBox={`0 0 ${svgWidth} 100`}
                  preserveAspectRatio="none"
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-2"
                  style={{
                    height: TRACK - 30,
                    left: `${(-clip.start / length) * 100}%`,
                    width: `${(duration / length) * 100}%`,
                  }}
                >
                  <path
                    d={path}
                    fill={clip.removed ? 'rgb(113 113 122)' : color}
                    opacity={clip.removed ? 0.35 : 1}
                  />
                </svg>
                <span className="pointer-events-none absolute inset-x-1.5 top-1.5 flex items-center gap-1.5 whitespace-nowrap">
                  <span
                    className={cn(
                      'rounded-md px-1.5 py-0.5 text-[10px] font-bold text-white shadow-sm',
                      clip.removed && 'line-through',
                    )}
                    style={{ background: clip.removed ? 'rgb(113 113 122)' : color }}
                  >
                    {clipLabel(i)}
                  </span>
                  <span className="truncate font-mono text-[10px] text-zinc-700 tabular-nums dark:text-white/80">
                    {clip.removed ? 'Deleted' : formatTime(length, { ms: length < 10 })}
                  </span>
                </span>
              </button>
            )
          })}

          {/* Trim handles on the selected clip: each drags the cut it shares with a neighbour. */}
          {current &&
            selected !== null &&
            (['start', 'end'] as const).map((edge) => {
              const cut = edge === 'start' ? selected - 1 : selected
              if (cut < 0 || cut >= clips.length - 1) return null
              const at = edge === 'start' ? current.start : current.end
              return (
                <button
                  key={edge}
                  type="button"
                  aria-label={`Drag to move the clip ${edge}, now ${formatTime(at)}`}
                  onPointerDown={(e) =>
                    drag(
                      e,
                      [time],
                      (t) => onCutDrag(cut, t, false),
                      (t) => onCutDrag(cut, t, true),
                    )
                  }
                  className="group/handle absolute top-2.5 z-20 w-4 -translate-x-1/2 cursor-ew-resize"
                  style={{ left: pct(at), height: TRACK }}
                >
                  <span className="absolute inset-y-0 left-1/2 grid w-2.5 -translate-x-1/2 place-items-center rounded-md bg-white shadow-lg transition-transform group-hover/handle:scale-x-125">
                    <span className="h-6 w-0.5 rounded-full bg-zinc-400" />
                  </span>
                </button>
              )
            })}

          {hover !== null && snappedAt === null && (
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-y-0 z-30 w-px',
                hover.snapped ? 'bg-amber-300' : 'bg-zinc-900/30 dark:bg-white/40',
              )}
              style={{ left: pct(hover.t) }}
            >
              <span
                className={cn(
                  'absolute bottom-0.5 left-1.5 rounded px-1 font-mono text-[10px] whitespace-nowrap tabular-nums',
                  hover.snapped
                    ? 'bg-amber-300 text-zinc-900'
                    : 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900',
                )}
              >
                {formatTime(hover.t)}
              </span>
            </span>
          )}
        </div>

        {/* Snap guide: shows that a drag is locked onto a cut or the playhead. */}
        {snappedAt !== null && (
          <span
            aria-hidden="true"
            data-snap-guide
            className="pointer-events-none absolute inset-y-0 z-50 w-0"
            style={{ left: pct(snappedAt) }}
          >
            <span className="absolute inset-y-0 left-0 w-px -translate-x-1/2 bg-amber-300 shadow-[0_0_10px_2px] shadow-amber-300/60" />
            <span className="absolute top-8 left-1.5 rounded bg-amber-300 px-1 font-mono text-[10px] font-semibold whitespace-nowrap text-zinc-900 tabular-nums">
              {formatTime(snappedAt)}
            </span>
          </span>
        )}

        {/* Playhead over ruler and track; its head is draggable. */}
        <div
          className="pointer-events-none absolute inset-y-0 z-40 w-0"
          style={{ left: pct(time) }}
        >
          <span className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_12px_2px] shadow-fuchsia-500/70" />
          <button
            type="button"
            aria-label="Drag playhead"
            onPointerDown={(e) => drag(e, cuts, onSeek)}
            className="pointer-events-auto absolute top-0 left-0 h-7 w-5 -translate-x-1/2 cursor-ew-resize"
          >
            <svg
              viewBox="0 0 20 28"
              className="size-full drop-shadow-[0_2px_6px_rgba(217,70,239,0.6)]"
              aria-hidden="true"
            >
              <path
                d="M2 2h16v14l-8 10-8-10z"
                className="fill-fuchsia-500"
                stroke="white"
                strokeWidth="2"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  )
}
