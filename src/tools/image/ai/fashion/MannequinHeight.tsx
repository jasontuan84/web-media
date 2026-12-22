import { Minus, Plus, RotateCcw } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { cn } from '@/lib/cn'
import { Mannequin } from '../character/Mannequin'
import {
  DEFAULT_HEIGHTS,
  type Gender,
  MAX_MANNEQUIN_CM,
  MIN_MANNEQUIN_CM,
  mannequinProportions,
} from './recipe'

interface Props {
  gender: Gender
  value: number
  onChange: (cm: number) => void
  disabled?: boolean
}

const clamp = (cm: number) => Math.min(MAX_MANNEQUIN_CM, Math.max(MIN_MANNEQUIN_CM, cm))

const stepClass =
  'grid size-10 shrink-0 place-items-center rounded-xl border border-zinc-200 bg-white/70 text-zinc-600 transition hover:border-purple-300 hover:text-purple-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-300'

/**
 * The mannequin's height: a live figure drawn at its proportions beside a
 * number field with steppers and a slider. Typing keeps what is typed until
 * it is a height in range; leaving the field puts the last good one back.
 */
export function MannequinHeight({ gender, value, onChange, disabled }: Props) {
  const id = useId()
  const [text, setText] = useState(String(value))
  // A new gender, Reuse or Reset: show the height given.
  useEffect(() => setText(String(value)), [value])

  const p = mannequinProportions(value, gender)
  const fallback = DEFAULT_HEIGHTS[gender]
  const set = (cm: number) => onChange(clamp(Math.round(cm)))

  function type(next: string) {
    const clean = next.replace(/\D/g, '').slice(0, 3)
    setText(clean)
    const cm = Number(clean)
    if (clean.length === 3 && cm >= MIN_MANNEQUIN_CM && cm <= MAX_MANNEQUIN_CM) onChange(cm)
  }

  return (
    <div className="rounded-2xl bg-zinc-900/[0.03] p-3 dark:bg-white/[0.03]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
        >
          Height
        </label>
        {value !== fallback && (
          <button
            type="button"
            onClick={() => onChange(fallback)}
            disabled={disabled}
            className="inline-flex items-center gap-1 text-xs text-zinc-500 hover:text-purple-600 dark:text-zinc-400"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            Reset to {fallback} cm
          </button>
        )}
      </div>

      <div className="flex gap-3">
        <Mannequin
          proportions={p}
          gender={gender}
          age={25}
          width={76}
          height={124}
          headLines
          className="shrink-0 rounded-xl"
          label={`${gender} mannequin at ${value} cm: ${p.heads} head lengths, legs ${Math.round(p.legShare * 100)}% of the height`}
        />

        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={stepClass}
              onClick={() => set(value - 1)}
              disabled={disabled || value <= MIN_MANNEQUIN_CM}
              aria-label="1 cm shorter"
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>
            <span className="relative block min-w-0 flex-1">
              <input
                id={id}
                inputMode="numeric"
                value={text}
                disabled={disabled}
                aria-describedby={`${id}-hint`}
                onChange={(event) => type(event.target.value)}
                onBlur={() => setText(String(value))}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                    event.preventDefault()
                    const step = (event.shiftKey ? 5 : 1) * (event.key === 'ArrowUp' ? 1 : -1)
                    set(value + step)
                  }
                }}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white/70 pr-10 pl-3 text-center text-lg font-semibold tabular-nums transition outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:opacity-60 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60"
              />
              <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-zinc-500 dark:text-zinc-400">
                cm
              </span>
            </span>
            <button
              type="button"
              className={stepClass}
              onClick={() => set(value + 1)}
              disabled={disabled || value >= MAX_MANNEQUIN_CM}
              aria-label="1 cm taller"
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </div>

          <input
            type="range"
            min={MIN_MANNEQUIN_CM}
            max={MAX_MANNEQUIN_CM}
            step={1}
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(Number(event.target.value))}
            aria-label="Height"
            aria-valuetext={`${value} cm`}
            className={cn('h-1 w-full cursor-pointer accent-purple-500', disabled && 'opacity-50')}
          />

          <p id={`${id}-hint`} className="text-xs leading-snug text-zinc-500 dark:text-zinc-400">
            <span className="font-medium text-zinc-700 tabular-nums dark:text-zinc-200">
              {p.heads} heads · legs {Math.round(p.legShare * 100)}%
            </span>
            <br />
            Shown as the build, not the size: the picture is full body.
          </p>
        </div>
      </div>
    </div>
  )
}
