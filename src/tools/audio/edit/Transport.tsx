import { useEffect, useRef } from 'react'
import { formatTime } from '../split/split'

/** Runs `paint` every frame while `active`, once otherwise. Writes the DOM directly. */
function usePaint(active: boolean, paint: () => void) {
  const ref = useRef(paint)
  ref.current = paint
  useEffect(() => {
    ref.current()
    if (!active) return
    let frame = requestAnimationFrame(function tick() {
      ref.current()
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [active])
}

/** Big playhead time, updated per frame without re-rendering the editor. */
export function TimeReadout({
  playing,
  getTime,
  time,
  duration,
  compact = false,
}: {
  playing: boolean
  getTime: () => number
  time: number
  duration: number
  /** Smaller type, for the video editor's denser transport bar. */
  compact?: boolean
}) {
  const ref = useRef<HTMLSpanElement>(null)
  usePaint(playing, () => {
    if (ref.current) ref.current.textContent = formatTime(playing ? getTime() : time)
  })
  return (
    <p className={compact ? 'font-mono text-xs tabular-nums' : 'font-mono tabular-nums'}>
      <span ref={ref} className={compact ? 'text-sm font-semibold' : 'text-xl font-semibold'}>
        {formatTime(time)}
      </span>
      <span className="text-zinc-500 dark:text-zinc-400"> / {formatTime(duration)}</span>
    </p>
  )
}

const toMeter = (peak: number) => {
  // -48 dB .. 0 dB mapped to 0..1.
  const db = peak > 0 ? 20 * Math.log10(peak) : -100
  return Math.min(1, Math.max(0, (db + 48) / 48))
}

/** Stereo peak meter of the master output. Red when the mix clips. */
export function LevelMeter({
  playing,
  levels,
}: {
  playing: boolean
  levels: () => [number, number]
}) {
  const bars = [useRef<HTMLSpanElement>(null), useRef<HTMLSpanElement>(null)]
  const clipRef = useRef<HTMLSpanElement>(null)
  const held = useRef([0, 0])
  usePaint(playing, () => {
    const current = levels()
    let clipped = false
    current.forEach((peak, i) => {
      // Fast attack, slow release, like a hardware meter.
      held.current[i] = Math.max(toMeter(peak), held.current[i] * 0.92)
      if (peak >= 1) clipped = true
      const el = bars[i].current
      if (el) el.style.transform = `scaleX(${1 - (playing ? held.current[i] : 0)})`
    })
    if (clipRef.current && clipped) {
      clipRef.current.style.opacity = '1'
      clipRef.current.dataset.until = String(performance.now() + 1500)
    } else if (clipRef.current && performance.now() > Number(clipRef.current.dataset.until ?? 0)) {
      clipRef.current.style.opacity = '0.15'
    }
  })
  return (
    <div className="flex items-center gap-1.5" title="Output level">
      <div className="flex w-28 flex-col gap-1">
        {bars.map((ref, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed left and right channels
            key={i}
            className="relative h-1.5 overflow-hidden rounded-full bg-zinc-300/60 dark:bg-white/10"
          >
            <span className="absolute inset-0 bg-gradient-to-r from-emerald-400 via-amber-300 to-rose-500" />
            {/* Covers the unlit part, so the colors stay fixed in place. */}
            <span
              ref={ref}
              className="absolute inset-0 origin-right bg-zinc-300 dark:bg-[#2a1f45]"
            />
          </span>
        ))}
      </div>
      <span
        ref={clipRef}
        className="size-2 rounded-full bg-rose-500 opacity-15 transition-opacity"
        aria-hidden="true"
      />
    </div>
  )
}
