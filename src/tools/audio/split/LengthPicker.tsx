import { Check, Pencil } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { formatTime, parseTime } from './split'

export const LENGTH_PRESETS = [15, 20, 30, 40, 50, 60]

interface Props {
  /** The length that End follows, or null when End was set by hand. */
  value: number | null
  onPick: (seconds: number) => void
}

const short = (s: number) => (s < 60 || s % 60 ? formatTime(s, { ms: s % 1 !== 0 }) : `${s / 60}m`)
const chip = (active: boolean) =>
  cn(
    'h-8 rounded-lg px-2.5 text-sm font-medium tabular-nums transition',
    active
      ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-md shadow-purple-500/30'
      : 'border border-zinc-200 bg-white/60 text-zinc-700 hover:border-purple-400 hover:text-purple-700 dark:border-white/10 dark:bg-white/[0.04] dark:text-zinc-200 dark:hover:text-purple-200',
  )

/** Quick lengths for "Cut a range": End becomes Start + the picked length. */
export function LengthPicker({ value, onPick }: Props) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const custom = value !== null && !LENGTH_PRESETS.includes(value)

  useEffect(() => {
    if (editing) input.current?.focus()
  }, [editing])

  function commit() {
    const seconds = parseTime(text)
    if (seconds === undefined || seconds < 0.1) return setInvalid(true)
    onPick(seconds)
    setEditing(false)
  }

  return (
    <fieldset className="flex flex-wrap items-center gap-1.5">
      <legend className="sr-only">Range length</legend>
      <span
        aria-hidden="true"
        className="mr-1 text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
      >
        Length
      </span>
      {LENGTH_PRESETS.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={value === s}
          onClick={() => onPick(s)}
          className={chip(value === s)}
        >
          {s}s
        </button>
      ))}
      {editing ? (
        <span className="flex items-center gap-1">
          <input
            ref={input}
            value={text}
            placeholder="1:30"
            inputMode="decimal"
            spellCheck={false}
            aria-label="Custom length, for example 90, 1:30 or 1m30s"
            aria-invalid={invalid}
            onChange={(e) => {
              setText(e.target.value)
              setInvalid(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commit()
              if (e.key === 'Escape') setEditing(false)
            }}
            className={cn(
              'h-8 w-20 rounded-lg border bg-white/60 px-2 font-mono text-sm tabular-nums outline-none focus:ring-4 focus:ring-purple-500/20 dark:bg-white/[0.04]',
              invalid
                ? 'border-red-500 text-red-600 dark:text-red-400'
                : 'border-purple-400 dark:border-purple-400/60',
            )}
          />
          <button type="button" onClick={commit} className={chip(false)}>
            <Check className="size-4" aria-hidden="true" />
            <span className="sr-only">Use this length</span>
          </button>
        </span>
      ) : (
        <button
          type="button"
          aria-pressed={custom}
          onClick={() => {
            setText(custom && value !== null ? formatTime(value, { ms: value % 1 !== 0 }) : '')
            setInvalid(false)
            setEditing(true)
          }}
          className={cn(chip(custom), 'inline-flex items-center gap-1.5')}
        >
          <Pencil className="size-3.5" aria-hidden="true" />
          {custom && value !== null ? short(value) : 'Custom'}
        </button>
      )}
    </fieldset>
  )
}
