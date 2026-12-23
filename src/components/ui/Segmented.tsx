import { useId } from 'react'
import { cn } from '@/lib/cn'

export interface SegmentOption<T extends string | number> {
  value: T
  label: string
  /** Small line under the label. */
  hint?: string
}

interface Props<T extends string | number> {
  label: string
  /** Nothing is checked while undefined, for a choice the user must make. */
  value: T | undefined
  options: SegmentOption<T>[]
  onChange: (value: T) => void
  disabled?: boolean
  /** Big cards with hints, or a compact pill row. */
  size?: 'card' | 'pill'
  columns?: 2 | 3 | 4 | 5
  /** Keeps the label for screen readers only, when a heading above says it. */
  hideLabel?: boolean
}

const columnClass = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
}

/** Radio group styled as segments; the arrow keys move between options. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  disabled,
  size = 'pill',
  columns = 4,
  hideLabel,
}: Props<T>) {
  const name = useId()

  return (
    <fieldset disabled={disabled} className="min-w-0">
      <legend
        className={cn(
          'mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400',
          hideLabel && 'sr-only',
        )}
      >
        {label}
      </legend>
      <div className={cn('grid gap-2', columnClass[columns])}>
        {options.map((option) => {
          const checked = option.value === value
          return (
            <label
              key={option.value}
              className={cn(
                'relative flex cursor-pointer flex-col items-center justify-center rounded-xl border text-center transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                size === 'card' ? 'gap-0.5 px-2 py-3' : 'px-2 py-2',
                checked
                  ? 'border-glow border-2 shadow-lg shadow-purple-500/20'
                  : 'border-zinc-200/80 bg-white/50 hover:border-purple-300 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-purple-400/40 dark:hover:bg-white/[0.06]',
                disabled && 'cursor-not-allowed opacity-60',
              )}
            >
              <input
                type="radio"
                name={name}
                value={String(option.value)}
                checked={checked}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              <span
                className={cn(
                  'font-semibold',
                  size === 'card' ? 'text-base' : 'text-sm',
                  checked && 'text-gradient',
                )}
              >
                {option.label}
              </span>
              {option.hint && (
                <span className="text-[11px] leading-tight text-zinc-500 dark:text-zinc-400">
                  {option.hint}
                </span>
              )}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
