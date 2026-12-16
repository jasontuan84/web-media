import { ChevronDown, ChevronUp, Trash2, Volume2, VolumeX } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { type Track, toDb } from './project'

interface Props {
  track: Track
  index: number
  count: number
  active: boolean
  /** Silenced because another track is soloed. */
  silenced: boolean
  clipCount: number
  onActivate: () => void
  onChange: (patch: Partial<Omit<Track, 'id'>>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
}

export const formatDb = (gain: number) => {
  const db = toDb(gain)
  if (!Number.isFinite(db)) return '−∞ dB'
  const rounded = Math.round(db * 10) / 10
  return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${Math.abs(rounded).toFixed(1)} dB`
}

const formatPan = (pan: number) => {
  const p = Math.round(pan * 100)
  return p === 0 ? 'C' : p < 0 ? `L${-p}` : `R${p}`
}

/** Mixer strip at the left of a track row: name, mute, solo, volume and pan. */
export function TrackHeader({
  track,
  index,
  count,
  active,
  silenced,
  clipCount,
  onActivate,
  onChange,
  onMove,
  onRemove,
}: Props) {
  const [editing, setEditing] = useState(false)
  const dim = track.muted || silenced

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking the strip only focuses the track; every control inside is its own button
    // biome-ignore lint/a11y/useKeyWithClickEvents: as above
    <div
      onClick={onActivate}
      className={cn(
        'group/track relative flex h-full flex-col justify-center gap-1.5 border-r border-b border-zinc-200/70 py-2 pr-2.5 pl-4 transition-colors dark:border-white/10',
        active ? 'bg-purple-50/95 dark:bg-[#21143f]' : 'bg-white/95 dark:bg-[#170f2c]',
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 w-1.5 transition-opacity"
        style={{ background: track.color, opacity: dim ? 0.35 : 1 }}
      />
      <div className="flex items-center gap-1">
        {editing ? (
          <input
            // biome-ignore lint/a11y/noAutofocus: opened on purpose to type the name
            autoFocus
            defaultValue={track.name}
            aria-label="Track name"
            onBlur={(e) => {
              onChange({ name: e.target.value.trim() || track.name })
              setEditing(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setEditing(false)
            }}
            className="h-6 min-w-0 flex-1 rounded-md border border-purple-400 bg-white px-1.5 text-sm font-semibold outline-none dark:bg-white/10"
          />
        ) : (
          <button
            type="button"
            onDoubleClick={() => setEditing(true)}
            title="Double-click to rename"
            className={cn(
              'min-w-0 flex-1 truncate text-left text-sm font-semibold',
              dim && 'text-zinc-400 dark:text-zinc-500',
            )}
          >
            {track.name}
            <span className="ml-1.5 text-[10px] font-normal text-zinc-400">{clipCount}</span>
          </button>
        )}
        <span className="hidden items-center group-focus-within/track:flex group-hover/track:flex">
          <IconButton label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
            <ChevronUp className="size-3.5" />
          </IconButton>
          <IconButton label="Move down" disabled={index === count - 1} onClick={() => onMove(1)}>
            <ChevronDown className="size-3.5" />
          </IconButton>
          <IconButton label="Delete track and its clips" danger onClick={onRemove}>
            <Trash2 className="size-3.5" />
          </IconButton>
        </span>
        <Toggle
          label="Mute"
          letter="M"
          on={track.muted}
          tone="bg-rose-500 text-white"
          onClick={() => onChange({ muted: !track.muted })}
        />
        <Toggle
          label="Solo"
          letter="S"
          on={track.solo}
          tone="bg-amber-400 text-zinc-900"
          onClick={() => onChange({ solo: !track.solo })}
        />
      </div>

      <label className="flex items-center gap-1.5" title="Volume (double-click to reset)">
        {track.volume === 0 || track.muted ? (
          <VolumeX className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
        ) : (
          <Volume2
            className="size-3.5 shrink-0 text-zinc-500 dark:text-zinc-400"
            aria-hidden="true"
          />
        )}
        <span className="sr-only">Volume of {track.name}</span>
        <input
          type="range"
          min={0}
          max={1.5}
          step={0.01}
          value={track.volume}
          onChange={(e) => onChange({ volume: Number(e.target.value) })}
          onDoubleClick={() => onChange({ volume: 1 })}
          className="h-1 min-w-0 flex-1 cursor-pointer accent-purple-500"
        />
        <span className="w-12 text-right font-mono text-[10px] text-zinc-500 tabular-nums dark:text-zinc-400">
          {formatDb(track.volume)}
        </span>
      </label>

      <label className="flex items-center gap-1.5" title="Pan (double-click to center)">
        <span
          className="w-3.5 text-center text-[10px] font-semibold text-zinc-400"
          aria-hidden="true"
        >
          L
        </span>
        <span className="sr-only">Pan of {track.name}</span>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.01}
          value={track.pan}
          onChange={(e) => {
            const v = Number(e.target.value)
            // A small detent at the center makes it easy to land on.
            onChange({ pan: Math.abs(v) < 0.04 ? 0 : v })
          }}
          onDoubleClick={() => onChange({ pan: 0 })}
          className="h-1 min-w-0 flex-1 cursor-pointer accent-fuchsia-500"
        />
        <span className="w-12 text-right font-mono text-[10px] text-zinc-500 tabular-nums dark:text-zinc-400">
          {formatPan(track.pan)}
        </span>
      </label>
    </div>
  )
}

function Toggle({
  label,
  letter,
  on,
  tone,
  onClick,
}: {
  label: string
  letter: string
  on: boolean
  tone: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={label}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded-md text-[11px] font-bold transition',
        on
          ? `${tone} shadow-sm`
          : 'bg-zinc-200/70 text-zinc-500 hover:bg-zinc-300/70 dark:bg-white/10 dark:text-zinc-400 dark:hover:bg-white/15',
      )}
    >
      {letter}
      <span className="sr-only">{label}</span>
    </button>
  )
}

function IconButton({
  label,
  disabled,
  danger,
  onClick,
  children,
}: {
  label: string
  disabled?: boolean
  danger?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      className={cn(
        'grid size-6 place-items-center rounded-md text-zinc-500 transition disabled:opacity-30 dark:text-zinc-400',
        danger
          ? 'hover:bg-rose-500/15 hover:text-rose-600 dark:hover:text-rose-300'
          : 'hover:bg-purple-500/15 hover:text-purple-700 dark:hover:text-purple-200',
      )}
    >
      {children}
      <span className="sr-only">{label}</span>
    </button>
  )
}
