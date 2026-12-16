import { Copy, MousePointerClick, Play, RotateCcw, Scissors, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'
import { ToolButton } from '@/components/ui/ToolButton'
import { formatTime } from '../split/split'
import { type Clip, fromDb, type Track, toDb } from './project'
import { formatDb } from './TrackHeader'

interface Props {
  clips: Clip[]
  track: Track | undefined
  sourceName: (clip: Clip) => string | undefined
  onChange: (id: string, patch: Partial<Pick<Clip, 'name' | 'gain' | 'fadeIn' | 'fadeOut'>>) => void
  onPlay: (clip: Clip) => void
  onSplit: () => void
  onDuplicate: () => void
  onDelete: () => void
}

const MIN_DB = -36
const MAX_DB = 12

/** Settings of the selected clip: name, gain and fades, plus its actions. */
export function Inspector({
  clips,
  track,
  sourceName,
  onChange,
  onPlay,
  onSplit,
  onDuplicate,
  onDelete,
}: Props) {
  const actions = (
    <div className="flex gap-1">
      <ToolButton label="Split at playhead" shortcut="S" onClick={onSplit}>
        <Scissors className="size-4" />
      </ToolButton>
      <ToolButton label="Duplicate" shortcut="⌘D" onClick={onDuplicate}>
        <Copy className="size-4" />
      </ToolButton>
      <ToolButton label="Delete" shortcut="Del" onClick={onDelete}>
        <Trash2 className="size-4" />
      </ToolButton>
    </div>
  )

  if (clips.length === 0) {
    return (
      <Panel title="Clip">
        <p className="flex items-start gap-2 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
          <MousePointerClick
            className="mt-0.5 size-4 shrink-0 text-purple-500"
            aria-hidden="true"
          />
          <span>
            Click a clip to edit its gain and fades. Drag a clip to move it (also to another track),
            drag its edges to trim, and its top corners to fade. Shift-click selects several.
          </span>
        </p>
      </Panel>
    )
  }

  if (clips.length > 1) {
    const total = clips.reduce((sum, c) => sum + c.duration, 0)
    return (
      <Panel title="Selection">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{clips.length} clips selected</p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{formatTime(total)} in total</p>
          </div>
          {actions}
        </div>
      </Panel>
    )
  }

  const clip = clips[0]
  const db = toDb(clip.gain)
  const maxFade = Math.max(0.01, Math.min(clip.duration, 30))
  const from = sourceName(clip)

  return (
    <Panel title="Clip">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className="size-10 shrink-0 rounded-xl shadow-inner"
            style={{ background: track?.color ?? '#a855f7' }}
            aria-hidden="true"
          />
          <div className="min-w-0 flex-1">
            <input
              key={clip.id}
              defaultValue={clip.name}
              aria-label="Clip name"
              onBlur={(e) => {
                const name = e.target.value.trim()
                if (name && name !== clip.name) onChange(clip.id, { name })
              }}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
              className="w-full truncate rounded-md bg-transparent font-semibold outline-none hover:bg-zinc-900/5 focus:bg-white focus:ring-2 focus:ring-purple-500/30 dark:hover:bg-white/5 dark:focus:bg-white/10"
            />
            <p className="truncate font-mono text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
              {formatTime(clip.start)} → {formatTime(clip.start + clip.duration)} ·{' '}
              {formatTime(clip.duration)}
              {from && from !== clip.name ? ` · from ${from}` : ''}
            </p>
          </div>
          <div className="flex gap-1">
            <ToolButton label="Play from clip start" onClick={() => onPlay(clip)}>
              <Play className="size-4" />
            </ToolButton>
            {actions}
          </div>
        </div>

        <Slider
          label="Gain"
          value={Number.isFinite(db) ? Math.max(MIN_DB, db) : MIN_DB}
          min={MIN_DB}
          max={MAX_DB}
          step={0.1}
          display={formatDb(clip.gain)}
          onChange={(v) => onChange(clip.id, { gain: v <= MIN_DB ? 0 : fromDb(v) })}
          onReset={clip.gain !== 1 ? () => onChange(clip.id, { gain: 1 }) : undefined}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Slider
            label="Fade in"
            value={clip.fadeIn}
            min={0}
            max={maxFade}
            step={0.01}
            display={`${clip.fadeIn.toFixed(2)} s`}
            onChange={(v) => onChange(clip.id, { fadeIn: v })}
            onReset={clip.fadeIn ? () => onChange(clip.id, { fadeIn: 0 }) : undefined}
          />
          <Slider
            label="Fade out"
            value={clip.fadeOut}
            min={0}
            max={maxFade}
            step={0.01}
            display={`${clip.fadeOut.toFixed(2)} s`}
            onChange={(v) => onChange(clip.id, { fadeOut: v })}
            onReset={clip.fadeOut ? () => onChange(clip.id, { fadeOut: 0 }) : undefined}
          />
        </div>
      </div>
    </Panel>
  )
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-zinc-200/70 bg-white/40 p-4 dark:border-white/10 dark:bg-white/[0.03]">
      <h3 className="mb-3 text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
        {title}
      </h3>
      {children}
    </section>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
  onReset,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: string
  onChange: (value: number) => void
  onReset?: () => void
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between text-sm">
        <label className="font-medium" htmlFor={`slider-${label}`}>
          {label}
        </label>
        <span className="flex items-center gap-1">
          <span className="font-mono text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
            {display}
          </span>
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              title={`Reset ${label.toLowerCase()}`}
              className="grid size-5 place-items-center rounded text-zinc-400 hover:text-purple-600"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              <span className="sr-only">Reset {label}</span>
            </button>
          )}
        </span>
      </div>
      <input
        id={`slider-${label}`}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full cursor-pointer accent-purple-500"
      />
    </div>
  )
}
