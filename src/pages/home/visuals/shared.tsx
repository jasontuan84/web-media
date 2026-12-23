import { type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'

/** The size every slide's picture is drawn at; the stage scales it to the room there is. */
const STAGE_W = 600
const STAGE_H = 500
/** Below this the picture is too small to read and is left out. */
const MIN_SCALE = 0.3
const MAX_SCALE = 1.3

/**
 * Takes the room it is given and shows its children, drawn at 600 × 500,
 * scaled to fit it. The picture never adds to the page's height.
 */
export function Stage({ children, className }: { children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () =>
      setScale(Math.min(el.clientWidth / STAGE_W, el.clientHeight / STAGE_H, MAX_SCALE))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return (
    <div ref={box} aria-hidden="true" className={cn('relative min-h-0 min-w-0', className)}>
      <div
        className="absolute top-1/2 left-1/2 select-none"
        style={{
          width: STAGE_W,
          height: STAGE_H,
          transform: `translate(-50%, -50%) scale(${scale})`,
          visibility: scale < MIN_SCALE ? 'hidden' : undefined,
        }}
      >
        {children}
      </div>
    </div>
  )
}

const tones = {
  day: {
    sky: ['#4f46e5', '#38bdf8', '#e0f2fe'],
    sun: '#fffbeb',
    hills: ['#6366f1', '#4338ca', '#1e1b4b'],
  },
  sunset: {
    sky: ['#86198f', '#f472b6', '#fdba74'],
    sun: '#fff7d6',
    hills: ['#a21caf', '#701a75', '#3b0764'],
  },
  dream: {
    sky: ['#4c1d95', '#d946ef', '#fbbf24'],
    sun: '#fffbeb',
    hills: ['#7e22ce', '#581c87', '#2e1065'],
  },
} as const

/** A drawn landscape that stands in for a photo or a video frame. */
export function Scene({ tone, className }: { tone: keyof typeof tones; className?: string }) {
  const id = useId()
  const { sky, sun, hills } = tones[tone]
  return (
    <svg
      viewBox="0 0 400 300"
      preserveAspectRatio="xMidYMid slice"
      className={cn('block size-full', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={sky[0]} />
          <stop offset="0.55" stopColor={sky[1]} />
          <stop offset="1" stopColor={sky[2]} />
        </linearGradient>
      </defs>
      <rect width="400" height="300" fill={`url(#${id})`} />
      <circle cx="270" cy="112" r="64" fill={sun} opacity="0.22" />
      <circle cx="270" cy="112" r="36" fill={sun} />
      <path d="M0 215 60 150l50 42 70-74 70 66 60-44 90 62v98H0Z" fill={hills[0]} opacity="0.75" />
      <path d="M0 245 80 192l70 40 80-56 90 60 80-30v94H0Z" fill={hills[1]} opacity="0.9" />
      <path d="M0 272q100-36 200-9t200-13v50H0Z" fill={hills[2]} />
    </svg>
  )
}

/** Waveform bar heights, in percent: the same shape on every render. */
export function bars(count: number, seed = 0): number[] {
  return Array.from({ length: count }, (_, i) => {
    const x = i + seed * 13
    return Math.round(22 + 78 * Math.abs(Math.sin(x * 1.7) * Math.cos(x * 0.53 + 1)))
  })
}

export function Wave({
  count,
  seed,
  className,
  barClassName,
  live,
}: {
  count: number
  seed?: number
  className?: string
  barClassName?: string
  /** Bars move like a level meter. */
  live?: boolean
}) {
  return (
    <div className={cn('flex items-center gap-[2px]', className)}>
      {bars(count, seed).map((height, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a fixed row of bars
          key={i}
          className={cn('min-w-0 flex-1 rounded-full', live && 'animate-eq', barClassName)}
          style={{ height: `${height}%`, animationDelay: live ? `${-(i % 7) * 0.2}s` : undefined }}
        />
      ))}
    </div>
  )
}

/** A small floating label. */
export function Chip({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'glass inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold whitespace-nowrap text-zinc-700 dark:text-zinc-100',
        className,
      )}
    >
      {children}
    </span>
  )
}
