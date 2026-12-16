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
  onSeek: (ratio: number) => void
  label: string
}

const BAR = 2
const GAP = 1.5
const HEIGHT = 40
const SKELETON = Array.from({ length: 80 }, (_, i) => 0.25 + 0.2 * Math.abs(Math.sin(i * 0.7)))

/**
 * Clickable waveform: bars left of the playhead glow in the brand gradient.
 * Position is read from the shared player once per frame while playing.
 */
export function Waveform({ peaks, duration, active, playing, onSeek, label }: Props) {
  const id = useId()
  const [position, setPosition] = useState(0)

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

  function seekFromPointer(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    onSeek((event.clientX - rect.left) / rect.width)
  }

  function onKeyDown(event: KeyboardEvent) {
    if (!duration) return
    const step = 5 / duration
    if (event.key === 'ArrowRight') onSeek(ratio + step)
    else if (event.key === 'ArrowLeft') onSeek(Math.max(0, ratio - step))
    else return
    event.preventDefault()
  }

  return (
    <div className="flex items-center gap-3">
      <div
        role="slider"
        tabIndex={peaks ? 0 : -1}
        aria-label={`Seek ${label}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration ?? 0)}
        aria-valuenow={Math.round(position)}
        aria-valuetext={formatDuration(position)}
        onPointerDown={peaks ? seekFromPointer : undefined}
        onKeyDown={onKeyDown}
        className={cn(
          'relative h-10 min-w-0 flex-1 rounded-md',
          peaks ? 'cursor-pointer' : 'animate-pulse',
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
          </defs>
          <path d={path} className="fill-purple-900/20 dark:fill-purple-100/25" />
          {peaks && ratio > 0 && <path d={path} fill={`url(#${id}g)`} clipPath={`url(#${id}c)`} />}
        </svg>
        {active && duration && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 w-px bg-fuchsia-500 shadow-[0_0_8px_2px] shadow-fuchsia-500/60"
            style={{ left: `${ratio * 100}%` }}
          />
        )}
      </div>
      <span className="w-20 shrink-0 text-right text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
        {active ? `${formatDuration(position)} / ` : ''}
        {duration ? formatDuration(duration) : '--:--'}
      </span>
    </div>
  )
}

/** All bars as one path: far cheaper to render than a rect per bar. */
function barsPath(bars: ArrayLike<number>): string {
  let d = ''
  for (let i = 0; i < bars.length; i++) {
    const h = Math.max(2, bars[i] * HEIGHT)
    d += `M${i * (BAR + GAP)} ${(HEIGHT - h) / 2}h${BAR}v${h}h-${BAR}z`
  }
  return d
}
