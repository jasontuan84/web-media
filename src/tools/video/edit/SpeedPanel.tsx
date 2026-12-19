/**
 * Speed tab: plays a video or audio clip faster or slower. The clip keeps
 * the same part of its media, so its length on the timeline changes, and
 * the clips after it on its channel move with its end.
 */
import { RotateCcw } from 'lucide-react'
import { useId } from 'react'
import { cn } from '@/lib/cn'
import { MAX_SPEED, MIN_SPEED, speedOf } from '../../audio/edit/project'
import { formatTime } from '../../audio/split/split'
import { Section } from './controls'
import { speedPresets, type VClip } from './project'

interface Props {
  clip: VClip
  /** The clip makes sound (an audio clip, or a video that keeps its own). */
  sounding: boolean
  onSpeed: (speed: number, live: boolean) => void
  onKeepPitch: (keep: boolean) => void
}

/** The slider is logarithmic: 0.25× at the left, 1× in the middle, 4× at the right. */
const SPAN = Math.log(MAX_SPEED / MIN_SPEED)
const toSlider = (speed: number) => Math.log(speed / MIN_SPEED) / SPAN
const fromSlider = (v: number) => MIN_SPEED * Math.exp(v * SPAN)

const label = (s: number) => `${Number(s.toFixed(2))}×`

export function SpeedPanel({ clip, sounding, onSpeed, onKeepPitch }: Props) {
  const speed = speedOf(clip)
  const id = useId()
  const span = clip.duration * speed
  return (
    <div className="space-y-4">
      <Section
        title="Speed"
        action={
          <button
            type="button"
            disabled={speed === 1}
            onClick={() => onSpeed(1, false)}
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-500/10 disabled:opacity-40 dark:text-purple-300"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            Normal
          </button>
        }
      >
        <div className="flex items-end gap-3">
          <p className="font-mono text-3xl font-bold tabular-nums">{label(speed)}</p>
          <p className="pb-1 text-xs text-zinc-500 dark:text-zinc-400">
            {speed > 1 ? 'Faster' : speed < 1 ? 'Slower' : 'Normal speed'}
          </p>
        </div>
        <div className="space-y-1">
          <label htmlFor={id} className="sr-only">
            Speed
          </label>
          <input
            id={id}
            type="range"
            min={0}
            max={1}
            step={0.001}
            value={toSlider(speed)}
            onChange={(e) => onSpeed(fromSlider(Number(e.target.value)), true)}
            onDoubleClick={() => onSpeed(1, false)}
            title="Double click for normal speed"
            className="h-1 w-full cursor-pointer accent-purple-500"
          />
          <div className="flex justify-between font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
            <span>0.25×</span>
            <span>1×</span>
            <span>4×</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {speedPresets.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={speed === s}
              onClick={() => onSpeed(s, false)}
              className={cn(
                'h-7 min-w-11 rounded-md border px-2 font-mono text-xs font-semibold transition pointer-coarse:h-9',
                speed === s
                  ? 'border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-200'
                  : 'border-zinc-200 hover:border-purple-300 dark:border-white/10 dark:hover:border-purple-400/40',
              )}
            >
              {label(s)}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs">
          <span className="text-zinc-600 dark:text-zinc-300">Exact</span>
          <input
            type="number"
            min={MIN_SPEED}
            max={MAX_SPEED}
            step={0.05}
            value={speed}
            onChange={(e) =>
              Number.isFinite(e.target.valueAsNumber) && onSpeed(e.target.valueAsNumber, false)
            }
            className="h-7 w-20 rounded-md border border-zinc-200 bg-white/60 px-2 font-mono tabular-nums outline-none dark:border-white/10 dark:bg-white/[0.04]"
          />
          <span className="text-zinc-500">×</span>
        </label>
      </Section>

      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-zinc-900/5 p-2 dark:bg-white/5">
          <dt className="text-zinc-500 dark:text-zinc-400">On the timeline</dt>
          <dd className="font-mono font-semibold">{formatTime(clip.duration, { ms: true })}</dd>
        </div>
        <div className="rounded-lg bg-zinc-900/5 p-2 dark:bg-white/5">
          <dt className="text-zinc-500 dark:text-zinc-400">Of the media</dt>
          <dd className="font-mono font-semibold">{formatTime(span, { ms: true })}</dd>
        </div>
      </dl>

      {sounding && (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            checked={clip.keepPitch !== false}
            onChange={(e) => onKeepPitch(e.target.checked)}
            className="mt-0.5 accent-purple-500"
          />
          <span>
            <span className="font-semibold">Keep voice pitch</span>
            <span className="block text-zinc-500 dark:text-zinc-400">
              Off: faster sounds higher and slower sounds lower, like a tape.
            </span>
          </span>
        </label>
      )}

      <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        The clip plays the same part of its media, so it gets shorter or longer. Clips after it on
        this channel move with its end. Keyframes stay on their frames.
      </p>
    </div>
  )
}
