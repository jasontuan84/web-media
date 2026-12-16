import { useEffect, useId, useState } from 'react'
import { cn } from '@/lib/cn'
import { formatTime, parseTime } from './split'

interface Props {
  label: string
  value: number
  onChange: (seconds: number) => void
  disabled?: boolean
}

/** Time input that accepts "1:15.5", "75" or "1m15s" and shows m:ss.mmm. */
export function TimeField({ label, value, onChange, disabled }: Props) {
  const id = useId()
  const [text, setText] = useState(formatTime(value))
  const [invalid, setInvalid] = useState(false)

  useEffect(() => {
    setText(formatTime(value))
    setInvalid(false)
  }, [value])

  function commit() {
    const parsed = parseTime(text)
    if (parsed === undefined) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    onChange(parsed)
    setText(formatTime(parsed))
  }

  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label
        htmlFor={id}
        className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
      >
        {label}
      </label>
      <input
        id={id}
        value={text}
        disabled={disabled}
        inputMode="decimal"
        spellCheck={false}
        aria-invalid={invalid}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
          if (event.key === 'Escape') {
            setText(formatTime(value))
            setInvalid(false)
          }
        }}
        className={cn(
          'h-10 w-32 rounded-xl border bg-white/60 px-3 font-mono text-sm tabular-nums transition outline-none dark:bg-white/[0.04]',
          'focus:ring-4 focus:ring-purple-500/20',
          invalid
            ? 'border-red-500 text-red-600 dark:text-red-400'
            : 'border-zinc-200 focus:border-purple-400 dark:border-white/10',
        )}
      />
    </div>
  )
}
