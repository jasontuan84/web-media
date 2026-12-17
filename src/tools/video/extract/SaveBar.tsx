import { Download, LoaderCircle } from 'lucide-react'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { type ImageFormat, imageFormatOrder, imageFormats } from './images'

interface Props {
  count: number
  bytes: number
  format: ImageFormat
  onFormat: (format: ImageFormat) => void
  onClear: () => void
  onSave: () => void
  saving: boolean
}

/** Sticks to the bottom of the screen, so saving never needs a scroll back up. */
export function SaveBar({ count, bytes, format, onFormat, onClear, onSave, saving }: Props) {
  const label =
    count === 0 ? 'Select frames to save' : count === 1 ? 'Save 1 image' : `Save ${count} images`
  return (
    <div className="pointer-events-none sticky bottom-4 z-30 flex justify-center pt-2">
      <div
        className={cn(
          'glass pointer-events-auto flex w-full max-w-3xl flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl p-2 pl-4 shadow-2xl transition',
          count > 0 ? 'ring-1 ring-purple-500/40' : 'opacity-90',
        )}
      >
        <p className="text-sm" role="status">
          <strong>{count} selected</strong>
          {count > 0 && (
            <span className="text-zinc-500 dark:text-zinc-400"> · about {formatBytes(bytes)}</span>
          )}
        </p>
        {count > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="h-9 rounded-lg px-2 text-sm font-medium text-purple-700 hover:bg-purple-500/10 dark:text-purple-300"
          >
            Clear
          </button>
        )}
        <fieldset className="flex gap-1 rounded-xl bg-zinc-900/5 p-1 sm:ml-auto dark:bg-black/25">
          <legend className="sr-only">Image format</legend>
          {imageFormatOrder.map((f) => (
            <label
              key={f}
              className={cn(
                'grid h-8 cursor-pointer place-items-center rounded-lg px-2.5 text-xs font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                format === f
                  ? 'bg-purple-600 text-white'
                  : 'text-zinc-600 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200',
              )}
            >
              <input
                type="radio"
                name="image-format"
                value={f}
                checked={format === f}
                onChange={() => onFormat(f)}
                className="sr-only"
              />
              {imageFormats[f].label}
            </label>
          ))}
        </fieldset>
        <button
          type="button"
          onClick={onSave}
          disabled={count === 0 || saving}
          className="btn-glow inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
        >
          {saving ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="size-4" aria-hidden="true" />
          )}
          {label}
          {count > 1 && <span className="hidden sm:inline">(.zip)</span>}
        </button>
      </div>
    </div>
  )
}
