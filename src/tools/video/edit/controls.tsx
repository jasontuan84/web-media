/** Small form controls shared by the Inspector's panels. */
import { type ReactNode, useId } from 'react'

export function Slider({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  format,
  reset,
  onChange,
  keyframe,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  format?: (v: number) => string
  reset?: number
  onChange: (value: number, live: boolean) => void
  /** A keyframe button shown by the value (see Diamond). */
  keyframe?: ReactNode
}) {
  const id = useId()
  return (
    <div className="block" title={reset !== undefined ? 'Double click to reset' : undefined}>
      <span className="mb-1 flex items-center justify-between gap-1 text-xs">
        <label htmlFor={id} className="text-zinc-600 dark:text-zinc-300">
          {label}
        </label>
        <span className="ml-auto font-mono text-zinc-500 tabular-nums dark:text-zinc-400">
          {format ? format(value) : `${Math.round(value * 100) / 100}${unit}`}
        </span>
        {keyframe}
      </span>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value), true)}
        onDoubleClick={() => reset !== undefined && onChange(reset, false)}
        className="h-1 w-full cursor-pointer accent-purple-500"
      />
    </div>
  )
}

export function NumberField({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  step?: number
}) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white/60 px-2 py-1.5 text-xs dark:border-white/10 dark:bg-white/[0.04]">
      <span className="w-4 font-semibold text-zinc-500">{label}</span>
      <input
        type="number"
        value={Math.round(value * 100) / 100}
        step={step}
        onChange={(e) =>
          Number.isFinite(e.target.valueAsNumber) && onChange(e.target.valueAsNumber)
        }
        className="w-full min-w-0 bg-transparent font-mono tabular-nums outline-none"
      />
    </label>
  )
}

export function Section({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          {title}
        </h4>
        {action}
      </div>
      {children}
    </section>
  )
}
