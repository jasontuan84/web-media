import {
  ChevronDown,
  ChevronUp,
  CopyPlus,
  Eye,
  EyeOff,
  GripVertical,
  Image as ImageIcon,
  Music,
  SquareDashed,
  Trash2,
  Type,
  Video,
  Volume2,
  VolumeX,
  WandSparkles,
} from 'lucide-react'
import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { CHANNEL_COLORS, type Channel } from './project'

interface Props {
  channel: Channel
  /** "Video", "Image", "Audio"... */
  label: string
  index: number
  count: number
  active: boolean
  onActivate: () => void
  onChange: (patch: Partial<Omit<Channel, 'id' | 'kind'>>) => void
  onMove: (direction: -1 | 1) => void
  onRemove: () => void
  /** Copies the channel with its clips, right above it. */
  onDuplicate: () => void
  /** Starts a drag of the grip to reorder. */
  onGrip: (event: PointerEvent<HTMLElement>) => void
  /** Used as a stencil by the channel below: hidden, shown only through it. */
  matte?: boolean
}

/**
 * Left end of a channel row: drag grip, color, name, up/down arrows, show
 * and mute. Double click the name to rename.
 */
export function ChannelLabel({
  channel,
  label,
  index,
  count,
  active,
  onActivate,
  onChange,
  onMove,
  onRemove,
  onDuplicate,
  onGrip,
  matte = false,
}: Props) {
  const [palette, setPalette] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const paletteRef = useRef<HTMLDivElement>(null)
  const KindIcon =
    channel.kind === 'audio'
      ? Music
      : channel.kind === 'effect'
        ? WandSparkles
        : label === 'Image'
          ? ImageIcon
          : label === 'Text'
            ? Type
            : Video
  const state = [label, !channel.visible && 'hidden', channel.muted && 'muted']
    .filter(Boolean)
    .join(' · ')

  useEffect(() => {
    if (!palette) return
    const close = (e: globalThis.PointerEvent) => {
      if (!paletteRef.current?.contains(e.target as Node)) setPalette(false)
    }
    const onEscape = (e: KeyboardEvent) => e.key === 'Escape' && setPalette(false)
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onEscape)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onEscape)
    }
  }, [palette])

  const iconButton =
    'grid size-[22px] shrink-0 place-items-center rounded-md transition hover:bg-zinc-900/5 disabled:opacity-25 dark:hover:bg-white/10'

  return (
    <div
      onPointerDown={onActivate}
      className={cn(
        'group relative flex h-full items-center gap-1 border-b border-l-[3px] border-zinc-200/70 pr-1.5 pl-0.5 dark:border-b-white/10',
        // Always opaque: clips scroll underneath. The active tint is layered on top of the solid color.
        'bg-white dark:bg-[#150d2a]',
        active &&
          'bg-[linear-gradient(rgb(168_85_247/0.12),rgb(168_85_247/0.12))] dark:bg-[linear-gradient(rgb(168_85_247/0.16),rgb(168_85_247/0.16))]',
      )}
      style={{ borderLeftColor: channel.color }}
    >
      <span
        title="Drag to reorder"
        aria-hidden="true"
        onPointerDown={onGrip}
        className="cursor-grab touch-none px-0.5 text-zinc-400 hover:text-zinc-600 active:cursor-grabbing dark:text-zinc-500 dark:hover:text-zinc-300"
      >
        <GripVertical className="size-3.5" />
      </span>
      <div ref={paletteRef} className="relative">
        <button
          type="button"
          aria-label={`Channel color, ${channel.name}`}
          aria-expanded={palette}
          onClick={() => setPalette((v) => !v)}
          className="block size-4 rounded-[4px] border-2 border-white/40 shadow-sm"
          style={{ background: channel.color }}
        />
        {palette && (
          <div className="absolute top-6 left-0 z-50 grid grid-cols-5 gap-1.5 rounded-xl border border-zinc-200 bg-white p-2.5 shadow-xl dark:border-white/10 dark:bg-[#1c1236]">
            {CHANNEL_COLORS.map((color) => (
              <button
                key={color}
                type="button"
                aria-label={`Use color ${color}`}
                aria-pressed={color === channel.color}
                onClick={() => {
                  onChange({ color })
                  setPalette(false)
                }}
                className={cn(
                  'size-6 rounded-md border-2',
                  color === channel.color
                    ? 'border-white ring-2 ring-purple-500'
                    : 'border-transparent',
                )}
                style={{ background: color }}
              />
            ))}
          </div>
        )}
      </div>
      <div className="relative min-w-0 flex-1 pl-1">
        {renaming ? (
          <input
            // biome-ignore lint/a11y/noAutofocus: rename was asked for by a double click
            autoFocus
            defaultValue={channel.name}
            aria-label="Channel name"
            onBlur={(e) => {
              onChange({ name: e.target.value.trim() || channel.name })
              setRenaming(false)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
              if (e.key === 'Escape') setRenaming(false)
            }}
            className="w-full rounded border border-purple-400 bg-transparent px-1 text-xs font-semibold outline-none"
          />
        ) : (
          <button
            type="button"
            onDoubleClick={() => setRenaming(true)}
            title="Double click to rename"
            className="block w-full truncate text-left text-xs font-semibold"
          >
            {channel.name}
          </button>
        )}
        {/* Shown on hover over the name's end, so the row keeps room for the name. */}
        {!renaming && (
          <button
            type="button"
            aria-label={`Duplicate ${channel.name}`}
            title="Duplicate channel and its clips (Ctrl Shift D)"
            onClick={onDuplicate}
            className="absolute top-1/2 right-0 grid size-[22px] -translate-y-1/2 place-items-center rounded-md bg-zinc-100 text-zinc-600 opacity-0 shadow-sm transition group-hover:opacity-100 hover:text-purple-600 focus-visible:opacity-100 dark:bg-[#2a1d4a] dark:text-zinc-300 dark:hover:text-purple-300 pointer-coarse:opacity-100"
          >
            <CopyPlus className="size-3" aria-hidden="true" />
          </button>
        )}
        <span className="flex min-w-0 items-center gap-1 text-[10px] text-zinc-500 dark:text-zinc-400">
          <KindIcon className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">{state}</span>
          {matte && (
            <span
              title="Stencil for the channel below: not drawn itself, the clip below shows through it"
              className="ml-0.5 flex shrink-0 items-center gap-0.5 rounded bg-fuchsia-500/20 px-1 font-semibold text-fuchsia-700 dark:text-fuchsia-300"
            >
              <SquareDashed className="size-2.5" aria-hidden="true" />
              Matte
            </span>
          )}
        </span>
      </div>
      <div className="flex flex-col">
        <button
          type="button"
          aria-label="Move channel up"
          disabled={index === 0}
          onClick={() => onMove(-1)}
          className="grid h-3.5 w-5 place-items-center rounded text-zinc-500 hover:text-purple-600 disabled:opacity-25 dark:text-zinc-300"
        >
          <ChevronUp className="size-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Move channel down"
          disabled={index === count - 1}
          onClick={() => onMove(1)}
          className="grid h-3.5 w-5 place-items-center rounded text-zinc-500 hover:text-purple-600 disabled:opacity-25 dark:text-zinc-300"
        >
          <ChevronDown className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      {channel.kind !== 'audio' && (
        <button
          type="button"
          aria-label={channel.visible ? 'Hide channel' : 'Show channel'}
          aria-pressed={!channel.visible}
          title={channel.visible ? 'Hide (H)' : 'Show (H)'}
          onClick={() => onChange({ visible: !channel.visible })}
          className={cn(iconButton, !channel.visible && 'bg-pink-500/15 text-pink-500')}
        >
          {channel.visible ? (
            <Eye className="size-3.5" aria-hidden="true" />
          ) : (
            <EyeOff className="size-3.5" aria-hidden="true" />
          )}
        </button>
      )}
      {/* Audio channels have no eye: keep its slot so icons line up across rows. */}
      {channel.kind === 'audio' && <span aria-hidden="true" className="size-[22px] shrink-0" />}
      {/* Effect channels make no sound: an empty slot keeps the icons in line. */}
      {channel.kind === 'effect' && <span aria-hidden="true" className="size-[22px] shrink-0" />}
      {channel.kind !== 'effect' && (
        <button
          type="button"
          aria-label={channel.muted ? 'Unmute channel' : 'Mute channel'}
          aria-pressed={channel.muted}
          title={channel.muted ? 'Unmute (M)' : 'Mute (M)'}
          onClick={() => onChange({ muted: !channel.muted })}
          className={cn(iconButton, channel.muted && 'bg-pink-500/15 text-pink-500')}
        >
          {channel.muted ? (
            <VolumeX className="size-3.5" aria-hidden="true" />
          ) : (
            <Volume2 className="size-3.5" aria-hidden="true" />
          )}
        </button>
      )}
      {/* Always shown, set apart from the toggles: nothing moves on hover, and it is hard to hit by mistake. */}
      <span aria-hidden="true" className="h-4 w-px shrink-0 bg-zinc-200 dark:bg-white/10" />
      <button
        type="button"
        aria-label={`Remove ${channel.name}`}
        title="Remove channel and its clips"
        onClick={onRemove}
        className={cn(
          iconButton,
          'text-zinc-400 hover:bg-red-500/10 hover:text-red-500 dark:text-zinc-500 dark:hover:text-red-400',
        )}
      >
        <Trash2 className="size-3" aria-hidden="true" />
      </button>
    </div>
  )
}
