import { cn } from '@/lib/cn'
import { type Framing, type FramingChoice, framingOrder, framings } from './recipe'

/** How far down each framing shows the figure, in the drawing's 64 units. */
const CUT: Record<Framing, number> = { head: 27, bust: 41, half: 58 }
/** Where the hair of each framing's longest length ends. */
const HAIR: Record<Framing, number> = { head: 21, bust: 34, half: 50 }

/** A figure from behind with hair to the framing's length, and the part of it a view shows. */
function Figure({ framing }: { framing: Framing }) {
  const cut = CUT[framing]
  const hair = HAIR[framing]
  return (
    <svg viewBox="0 0 40 64" className="h-16 w-10" aria-hidden="true">
      {/* The whole figure, faint: what the framing leaves out is still there to compare. */}
      <g className="fill-zinc-300 dark:fill-white/15">
        <ellipse cx="20" cy="11" rx="6.5" ry="8" />
        <path d="M17 18h6v4l8 3c2 1 3 3 3 5v34H6V30c0-2 1-4 3-5l8-3z" />
      </g>
      <path
        d={`M12.5 11c0-6 3.5-9.5 7.5-9.5s7.5 3.5 7.5 9.5V${hair}c0 1.5-1 2.5-2.5 2.5h-10c-1.5 0-2.5-1-2.5-2.5z`}
        className="fill-purple-500/70"
      />
      <rect
        x="1.5"
        y="1"
        width="37"
        height={cut - 1}
        rx="3"
        className="fill-none stroke-purple-500"
        strokeWidth="1.5"
      />
    </svg>
  )
}

/** Auto: the three framings at once, one of them to be picked from the photo. */
function AutoFigure() {
  return (
    <svg viewBox="0 0 40 64" className="h-16 w-10" aria-hidden="true">
      <g className="fill-zinc-300 dark:fill-white/15">
        <ellipse cx="20" cy="11" rx="6.5" ry="8" />
        <path d="M17 18h6v4l8 3c2 1 3 3 3 5v34H6V30c0-2 1-4 3-5l8-3z" />
      </g>
      <path
        d="M12.5 11c0-6 3.5-9.5 7.5-9.5s7.5 3.5 7.5 9.5v23c0 1.5-1 2.5-2.5 2.5h-10c-1.5 0-2.5-1-2.5-2.5z"
        className="fill-purple-500/70"
      />
      {framingOrder.map((framing) => (
        <line
          key={framing}
          x1="2"
          x2="38"
          y1={CUT[framing]}
          y2={CUT[framing]}
          className="stroke-purple-500"
          strokeWidth="1.5"
          strokeDasharray="3 2.5"
        />
      ))}
    </svg>
  )
}

/** Auto or one of the three framings, each drawn as the part of the mannequin a view shows. */
export function FramingPicker({
  value,
  onChange,
  picked,
}: {
  value: FramingChoice
  onChange: (choice: FramingChoice) => void
  /** What Auto picked on the last run, named on its card. */
  picked?: Framing
}) {
  const choices: FramingChoice[] = ['auto', ...framingOrder]
  return (
    <div
      role="radiogroup"
      aria-label="Framing"
      className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
      onKeyDown={(event) => {
        const step =
          event.key === 'ArrowRight' || event.key === 'ArrowDown'
            ? 1
            : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
              ? -1
              : 0
        if (!step) return
        event.preventDefault()
        const next = choices[(choices.indexOf(value) + step + choices.length) % choices.length]
        onChange(next)
        event.currentTarget.querySelector<HTMLElement>(`[data-choice="${next}"]`)?.focus()
      }}
    >
      {choices.map((choice) => {
        const on = choice === value
        const auto = choice === 'auto'
        return (
          // biome-ignore lint/a11y/useSemanticElements: a picture card, not a radio input.
          <button
            key={choice}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            data-choice={choice}
            onClick={() => onChange(choice)}
            className={cn(
              'flex flex-col items-center gap-1.5 rounded-2xl border-2 px-2 py-3 text-center transition focus-visible:ring-4 focus-visible:ring-purple-500/30 focus-visible:outline-none disabled:cursor-not-allowed',
              on
                ? 'border-purple-500 bg-purple-500/10 ring-4 ring-purple-500/15'
                : 'border-zinc-200/80 bg-white/50 hover:border-purple-300 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-purple-400/50',
            )}
          >
            {auto ? <AutoFigure /> : <Figure framing={choice} />}
            <span className="text-sm font-semibold">{auto ? 'Auto' : framings[choice].label}</span>
            <span className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
              {auto
                ? picked
                  ? `Last picked: ${framings[picked].label.toLowerCase()}`
                  : 'Fits the hair’s length'
                : framings[choice].hint}
            </span>
          </button>
        )
      })}
    </div>
  )
}
