import { Check, Maximize2 } from 'lucide-react'
import { type KeyboardEvent, type MouseEvent, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { formatTime } from '../../audio/split/split'
import type { Frame } from './useFrames'

export type TileSize = 'S' | 'M' | 'L'

const columnsClass: Record<TileSize, string> = {
  // Phones get fixed counts: auto-fill would give one huge column.
  S: 'grid-cols-3 sm:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]',
  M: 'grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(11.5rem,1fr))]',
  L: 'grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(16rem,1fr))]',
}

interface Props {
  frames: Frame[]
  selected: Set<number>
  /** Frame on screen in the player. */
  currentId: number | null
  size: TileSize
  /** Placeholder tiles while more frames are coming. */
  skeletons: number
  onToggle: (id: number, range: boolean) => void
  onSeek: (frame: Frame) => void
  onOpen: (id: number) => void
}

/**
 * Multi-select grid of frames. Click toggles a frame and jumps the player to
 * it, Shift+click selects a range, Enter opens it large. Arrow keys move.
 */
export function FrameGrid({
  frames,
  selected,
  currentId,
  size,
  skeletons,
  onToggle,
  onSeek,
  onOpen,
}: Props) {
  const gridRef = useRef<HTMLDivElement>(null)
  const [focusIndex, setFocusIndex] = useState(0)
  const focusable = Math.min(focusIndex, Math.max(frames.length - 1, 0))

  const columns = () => {
    const template = gridRef.current ? getComputedStyle(gridRef.current).gridTemplateColumns : ''
    return Math.max(1, template.split(' ').filter(Boolean).length)
  }

  const focusTile = (index: number) => {
    const next = Math.min(Math.max(index, 0), frames.length - 1)
    setFocusIndex(next)
    gridRef.current?.querySelectorAll<HTMLElement>('[role="option"]')[next]?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>, index: number) => {
    const frame = frames[index]
    const moves: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: columns(),
      ArrowUp: -columns(),
    }
    if (event.key in moves) {
      event.preventDefault()
      return focusTile(index + moves[event.key])
    }
    if (event.key === 'Home') return focusTile(0)
    if (event.key === 'End') return focusTile(frames.length - 1)
    if (event.key === ' ') {
      event.preventDefault()
      onToggle(frame.id, event.shiftKey)
      onSeek(frame)
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      onOpen(frame.id)
    }
  }

  return (
    <div
      ref={gridRef}
      role="listbox"
      aria-multiselectable="true"
      aria-label="Extracted frames"
      className={cn('grid gap-2 sm:gap-3', columnsClass[size])}
    >
      {frames.map((frame, index) => {
        const isSelected = selected.has(frame.id)
        const isCurrent = frame.id === currentId
        return (
          <div
            key={frame.id}
            data-frame={frame.id}
            role="option"
            aria-selected={isSelected}
            aria-label={`Frame at ${formatTime(frame.time)}`}
            tabIndex={index === focusable ? 0 : -1}
            onFocus={() => setFocusIndex(index)}
            onKeyDown={(e) => onKeyDown(e, index)}
            onClick={(e: MouseEvent) => {
              onToggle(frame.id, e.shiftKey)
              onSeek(frame)
            }}
            onDoubleClick={() => onOpen(frame.id)}
            className={cn(
              'group relative aspect-video cursor-pointer overflow-hidden rounded-2xl bg-zinc-900 transition outline-none select-none',
              'focus-visible:ring-4 focus-visible:ring-fuchsia-400/70',
              isSelected
                ? 'shadow-lg ring-3 shadow-purple-500/30 ring-purple-500'
                : isCurrent
                  ? 'ring-2 ring-zinc-900/70 dark:ring-white/80'
                  : 'ring-1 ring-zinc-900/10 hover:-translate-y-0.5 dark:ring-white/10',
            )}
          >
            <img
              src={frame.thumbUrl}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              className={cn(
                'size-full object-cover transition',
                isSelected && 'scale-[0.97] rounded-xl',
              )}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/75 to-transparent"
            />
            <span
              aria-hidden="true"
              className={cn(
                'absolute top-2 left-2 grid size-6 place-items-center rounded-lg border-2 transition',
                isSelected
                  ? 'border-purple-500 bg-purple-500 text-white'
                  : 'border-white/90 bg-black/30 text-transparent group-hover:bg-black/50',
              )}
            >
              <Check className="size-4" strokeWidth={3} />
            </span>
            {isCurrent && (
              <span className="absolute top-2 right-2 rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-purple-900">
                NOW
              </span>
            )}
            <span className="absolute bottom-1.5 left-2 font-mono text-xs font-semibold text-white tabular-nums">
              {formatTime(frame.time)}
            </span>
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation()
                onOpen(frame.id)
              }}
              className="absolute right-1.5 bottom-1.5 grid size-8 place-items-center rounded-lg bg-black/40 text-white opacity-0 transition group-hover:opacity-100 hover:bg-black/60 focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
            >
              <Maximize2 className="size-3.5" aria-hidden="true" />
              <span className="sr-only">Open large</span>
            </button>
          </div>
        )
      })}
      {Array.from({ length: skeletons }, (_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders have no identity
          key={`s${i}`}
          aria-hidden="true"
          className="aspect-video animate-pulse rounded-2xl bg-zinc-200/80 motion-reduce:animate-none dark:bg-white/[0.06]"
        />
      ))}
    </div>
  )
}
