import { type KeyboardEvent, type PointerEvent, useEffect, useId, useMemo, useState } from 'react'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/format'
import { player } from '@/lib/player'

interface Props {
  /** 0..1 bar heights; undefined while loading, null when unavailable. */
  peaks: Float32Array | null | undefined
  duration?: number
  active: boolean
  playing: boolean
  /** Seek to a 0..1 position and play from there. */
  onSeek: (ratio: number) => void
  label: string
}

const BAR = 2
const GAP = 1.5
const HEIGHT = 40
const SKELETON = Array.from({ length: 80 }, (_, i) => 0.25 + 0.2 * Math.abs(Math.sin(i * 0.7)))

/** All bars as one path: far cheaper to render than a rect per bar. */
export function barsPath(bars: ArrayLike<number>, height = HEIGHT, bar = BAR, gap = GAP): string {
  let d = ''
  for (let i = 0; i < bars.length; i++) {
    const h = Math.max(2, bars[i] * height)
    d += `M${i * (bar + gap)} ${(height - h) / 2}h${bar}v${h}h-${bar}z`
  }
  return d
}

/**
 * Seekable waveform. Click anywhere to play from there, drag to scrub, hover
 * to preview the time, arrow keys to step. Bars left of the playhead glow.
 */
export function Waveform({ peaks, duration, active, playing, onSeek, label }: Props) {
  const id = useId()
  const [position, setPosition] = useState(0)
  const [hover, setHover] = useState<number | null>(null)

  useEffect(() => {
    if (!active) {
      setPosition(0)
      return
    }
    setPosition(player.time())
    if (!playing) return
    let frame = requestAnimationFrame(function tick() {
      setPosition(player.time())
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [active, playing])

  const ratio = duration ? Math.min(position / duration, 1) : 0
  const bars = peaks ?? SKELETON
  const width = bars.length * (BAR + GAP)
  const path = useMemo(() => barsPath(bars), [bars])
  const seekable = !!peaks && !!duration

  const ratioAt = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1)
  }

  function seek(next: number) {
    const clamped = Math.min(Math.max(next, 0), 1)
    if (duration) setPosition(clamped * duration)
    onSeek(clamped)
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    event.currentTarget.setPointerCapture(event.pointerId)
    seek(ratioAt(event))
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const at = ratioAt(event)
    setHover(at)
    // Dragging with the button held scrubs.
    if (event.buttons === 1) seek(at)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!duration) return
    const step = (event.shiftKey ? 10 : 2) / duration
    if (event.key === 'ArrowRight') seek(ratio + step)
    else if (event.key === 'ArrowLeft') seek(ratio - step)
    else if (event.key === 'Home') seek(0)
    else return
    event.preventDefault()
  }

  return (
    <div className="flex items-center gap-3">
      <div
        role="slider"
        tabIndex={seekable ? 0 : -1}
        aria-label={`Seek ${label}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration ?? 0)}
        aria-valuenow={Math.round(position)}
        aria-valuetext={formatDuration(position)}
        onPointerDown={seekable ? onPointerDown : undefined}
        onPointerMove={seekable ? onPointerMove : undefined}
        onPointerLeave={() => setHover(null)}
        onKeyDown={onKeyDown}
        className={cn(
          'group/wave relative h-10 min-w-0 flex-1 touch-none rounded-md select-none',
          seekable ? 'cursor-pointer' : 'animate-pulse',
        )}
      >
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          preserveAspectRatio="none"
          className="size-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={`${id}g`} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#8b5cf6" />
              <stop offset="0.5" stopColor="#a855f7" />
              <stop offset="1" stopColor="#d946ef" />
            </linearGradient>
            <clipPath id={`${id}c`}>
              <rect width={ratio * width} height={HEIGHT} />
            </clipPath>
            <clipPath id={`${id}h`}>
              <rect width={(hover ?? 0) * width} height={HEIGHT} />
            </clipPath>
          </defs>
          <path
            d={path}
            className="fill-purple-900/20 transition-colors group-hover/wave:fill-purple-900/30 dark:fill-purple-100/25 dark:group-hover/wave:fill-purple-100/35"
          />
          {/* Hover preview: lightly tint the bars up to the pointer. */}
          {seekable && hover !== null && hover > ratio && (
            <path d={path} fill={`url(#${id}g)`} opacity={0.3} clipPath={`url(#${id}h)`} />
          )}
          {seekable && ratio > 0 && (
            <path d={path} fill={`url(#${id}g)`} clipPath={`url(#${id}c)`} />
          )}
        </svg>

        {seekable && hover !== null && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-px bg-zinc-900/40 dark:bg-white/50"
            style={{ left: `${hover * 100}%` }}
          >
            <span className="absolute -top-6 left-1/2 -translate-x-1/2 rounded-md bg-zinc-900 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums shadow-lg dark:bg-white dark:text-zinc-900">
              {formatDuration(hover * (duration ?? 0))}
            </span>
          </span>
        )}

        {active && duration && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 rounded-full bg-fuchsia-500 shadow-[0_0_10px_2px] shadow-fuchsia-500/60"
            style={{ left: `${ratio * 100}%` }}
          >
            <span className="dark:ring-night-900 absolute -top-1 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-fuchsia-400 ring-2 ring-white" />
          </span>
        )}
      </div>
      <span className="w-24 shrink-0 text-right text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
        {active ? `${formatDuration(position)} / ` : ''}
        {duration ? formatDuration(duration) : '--:--'}
      </span>
    </div>
  )
}
