import { Check, ChevronLeft, ChevronRight, Download, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { formatTime } from '../../audio/split/split'
import type { Frame } from './useFrames'

interface Props {
  frames: Frame[]
  /** Index into frames, or null when closed. */
  index: number | null
  selected: Set<number>
  onIndex: (index: number | null) => void
  onToggle: (id: number) => void
  onSave: (frame: Frame) => void
}

/** A frame shown large. Arrows move, Space selects, Escape closes. */
export function FrameLightbox({ frames, index, selected, onIndex, onToggle, onSave }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [size, setSize] = useState<string | null>(null)
  const frame = index !== null ? frames[index] : undefined

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (frame && !dialog.open) dialog.showModal()
    if (!frame && dialog.open) dialog.close()
  }, [frame])

  if (!frame || index === null) return <dialog ref={dialogRef} onClose={() => onIndex(null)} />

  const isSelected = selected.has(frame.id)
  const go = (step: number) => onIndex(Math.min(Math.max(index + step, 0), frames.length - 1))

  return (
    <dialog
      ref={dialogRef}
      aria-label={`Frame at ${formatTime(frame.time)}`}
      onClose={() => onIndex(null)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(-1)
        else if (e.key === 'ArrowRight') go(1)
        else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
          e.preventDefault()
          onToggle(frame.id)
        } else return
        e.preventDefault()
      }}
      onClick={(e) => e.target === e.currentTarget && onIndex(null)}
      className="m-auto max-h-none max-w-none bg-transparent p-0 text-white backdrop:bg-black/85 backdrop:backdrop-blur-sm"
    >
      <div className="flex h-dvh w-screen flex-col gap-3 p-3 sm:p-6">
        <header className="flex flex-wrap items-center gap-3">
          <p className="font-mono text-lg font-semibold tabular-nums">{formatTime(frame.time)}</p>
          <p className="text-sm text-zinc-400">
            {index + 1} of {frames.length}
            {size && ` · ${size}`}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant={isSelected ? 'primary' : 'secondary'}
              onClick={() => onToggle(frame.id)}
              className={cn(!isSelected && 'text-zinc-900')}
            >
              <Check className="size-4" aria-hidden="true" />
              {isSelected ? 'Selected' : 'Select'}
            </Button>
            <Button onClick={() => onSave(frame)} className="text-zinc-900">
              <Download className="size-4" aria-hidden="true" />
              Save this image
            </Button>
            <button
              type="button"
              onClick={() => onIndex(null)}
              className="grid size-10 place-items-center rounded-xl bg-white/10 hover:bg-white/20"
            >
              <X className="size-5" aria-hidden="true" />
              <span className="sr-only">Close (Esc)</span>
            </button>
          </div>
        </header>
        <div className="relative flex min-h-0 flex-1 items-center justify-center">
          <img
            src={frame.url}
            alt={`Frame at ${formatTime(frame.time)}`}
            onLoad={(e) =>
              setSize(`${e.currentTarget.naturalWidth}×${e.currentTarget.naturalHeight}`)
            }
            className={cn(
              'max-h-full max-w-full rounded-xl object-contain shadow-2xl',
              isSelected && 'ring-4 ring-purple-500',
            )}
          />
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={index === 0}
            className="absolute left-0 grid size-12 place-items-center rounded-full bg-black/50 hover:bg-black/70 disabled:opacity-30"
          >
            <ChevronLeft className="size-6" aria-hidden="true" />
            <span className="sr-only">Previous frame</span>
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            disabled={index === frames.length - 1}
            className="absolute right-0 grid size-12 place-items-center rounded-full bg-black/50 hover:bg-black/70 disabled:opacity-30"
          >
            <ChevronRight className="size-6" aria-hidden="true" />
            <span className="sr-only">Next frame</span>
          </button>
        </div>
        <p className="text-center text-xs text-zinc-400">
          ← → to browse · Space to select · Esc to close
        </p>
      </div>
    </dialog>
  )
}
