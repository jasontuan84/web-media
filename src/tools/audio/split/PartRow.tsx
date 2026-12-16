import { CircleAlert, Download, LoaderCircle, Pause, Play, RotateCcw, Trash2 } from 'lucide-react'
import { AddToEditorButton } from '@/components/tool/AddToEditorButton'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { formatTime, type Part } from './split'

interface Props {
  part: Part
  label: string
  color: string
  /** Name of the exported file. */
  fileName?: string
  removed: boolean
  selected: boolean
  playing: boolean
  exportProgress?: number
  failed: boolean
  exported?: Blob
  onSelect: () => void
  onToggleRemoved: () => void
  onPlay: () => void
  onDownload: () => void
}

/** One clip in the list under the timeline. Clicking it selects the clip there too. */
export function PartRow({
  part,
  label,
  color,
  fileName,
  removed,
  selected,
  playing,
  exportProgress,
  failed,
  exported,
  onSelect,
  onToggleRemoved,
  onPlay,
  onDownload,
}: Props) {
  const exporting = exportProgress !== undefined
  return (
    <li
      className={cn(
        'glass relative flex items-center gap-3 overflow-hidden rounded-2xl p-3 transition',
        selected && 'ring-2 ring-purple-500/70',
      )}
    >
      <span
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white shadow-md',
          removed && 'line-through',
        )}
        style={{
          background: removed ? 'rgb(113 113 122)' : color,
          boxShadow: removed ? undefined : `0 6px 18px -6px ${color}`,
        }}
      >
        {label}
      </span>
      <button
        type="button"
        onClick={onPlay}
        disabled={removed}
        className="grid size-9 shrink-0 place-items-center rounded-full border border-purple-500/30 text-purple-600 transition hover:bg-purple-500/10 disabled:opacity-40 dark:text-purple-300"
      >
        {playing ? (
          <Pause className="size-4 fill-current" aria-hidden="true" />
        ) : (
          <Play className="size-4 translate-x-px fill-current" aria-hidden="true" />
        )}
        <span className="sr-only">
          {playing ? 'Pause' : 'Play'} clip {label}
        </span>
      </button>

      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className={cn(
          'min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-purple-400',
          removed && 'opacity-55',
        )}
      >
        <span className="sr-only">Select clip {label}: </span>
        <span className="block truncate font-mono text-sm tabular-nums">
          {formatTime(part.start)} <span className="text-zinc-400">→</span> {formatTime(part.end)}
        </span>
        <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
          {removed ? (
            'Deleted, not exported'
          ) : (
            <>
              {formatTime(part.end - part.start)} long
              {fileName && <> · {fileName}</>}
              {exported && <> · {formatBytes(exported.size)}</>}
            </>
          )}
        </span>
        {failed && (
          <span className="mt-0.5 flex items-center gap-1 text-xs text-red-600 dark:text-red-400">
            <CircleAlert className="size-3" aria-hidden="true" /> Export failed. Try again or pick
            another format.
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={onToggleRemoved}
        title={removed ? 'Restore clip' : 'Delete clip (Del)'}
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-full transition',
          removed
            ? 'text-purple-600 hover:bg-purple-500/10 dark:text-purple-300'
            : 'text-zinc-400 hover:bg-red-500/10 hover:text-red-600',
        )}
      >
        {removed ? (
          <RotateCcw className="size-4" aria-hidden="true" />
        ) : (
          <Trash2 className="size-4" aria-hidden="true" />
        )}
        <span className="sr-only">
          {removed ? 'Restore' : 'Delete'} clip {label}
        </span>
      </button>

      <AddToEditorButton
        disabled={!exported || !fileName}
        items={() => (exported && fileName ? [{ blob: exported, name: fileName }] : [])}
      />
      <button
        type="button"
        onClick={onDownload}
        disabled={!exported}
        title={exported ? `Download ${fileName}` : 'Available after export'}
        className={cn(
          'grid size-10 shrink-0 place-items-center rounded-full transition-all',
          exported
            ? 'btn-glow'
            : 'cursor-not-allowed border border-zinc-300/70 text-zinc-400 dark:border-white/10 dark:text-zinc-600',
        )}
      >
        {exporting ? (
          <LoaderCircle className="size-4 animate-spin text-purple-500" aria-hidden="true" />
        ) : (
          <Download className="size-4" aria-hidden="true" />
        )}
        <span className="sr-only">
          {exported ? `Download ${fileName}` : 'Download, available after export'}
        </span>
      </button>

      {exporting && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-purple-500/10">
          <span
            className="block h-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 transition-[width]"
            style={{ width: `${Math.max(exportProgress, 0.05) * 100}%` }}
          />
        </span>
      )}
    </li>
  )
}
