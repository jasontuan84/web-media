import { FileAudio, FileVideo, Upload, X } from 'lucide-react'
import { type DragEvent, useId, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { setPendingFile, usePendingFile } from '@/lib/pendingFile'
import { categories } from '@/tools/categories'
import { categoryForFile } from '@/tools/registry'

/**
 * Drop a file first, pick a tool second: the file is held in memory and the
 * matching category is scrolled into view and highlighted.
 */
export function DropZone() {
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [rejected, setRejected] = useState(false)
  const file = usePendingFile()
  const category = file ? categoryForFile(file) : undefined

  function accept(next: File | undefined) {
    if (!next) return
    const match = categoryForFile(next)
    setRejected(!match)
    if (!match) return
    setPendingFile(next)
    requestAnimationFrame(() =>
      document.getElementById(match)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
    )
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    accept(event.dataTransfer.files[0])
  }

  if (file && category) {
    const Icon = category === 'audio' ? FileAudio : FileVideo
    return (
      <div className="animate-fade-up flex items-center gap-4 rounded-2xl border border-zinc-200 bg-white/80 p-4 text-left shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/80">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-zinc-100 dark:bg-zinc-800">
          <Icon className="size-5 text-zinc-600 dark:text-zinc-300" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{file.name}</p>
          <p className="text-sm text-zinc-500">
            {formatBytes(file.size)} · Choose an {categories[category].name.toLowerCase()} tool
            below
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPendingFile(null)}
          className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <X className="size-4" aria-hidden="true" />
          <span className="sr-only">Remove file</span>
        </button>
      </div>
    )
  }

  return (
    <label
      htmlFor={inputId}
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'group relative flex cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 transition-all',
        'border-zinc-300 bg-white/60 hover:border-zinc-400 hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/40 dark:hover:border-zinc-600 dark:hover:bg-zinc-900/70',
        dragging &&
          'scale-[1.01] border-violet-500 bg-violet-50/80 dark:border-violet-400 dark:bg-violet-500/10',
      )}
    >
      <span
        className={cn(
          'grid size-12 place-items-center rounded-full bg-zinc-900 text-white shadow-lg transition-transform group-hover:-translate-y-0.5 dark:bg-white dark:text-zinc-900',
          dragging && '-translate-y-1',
        )}
      >
        <Upload className="size-5" aria-hidden="true" />
      </span>
      <span className="font-medium">
        {dragging ? 'Release to add your file' : 'Drop an audio or video file'}
      </span>
      <span className="text-sm text-zinc-500">
        or{' '}
        <span className="font-medium text-zinc-900 underline-offset-4 group-hover:underline dark:text-zinc-100">
          browse
        </span>
        . We will show the tools that fit.
      </span>
      {rejected && (
        <span role="alert" className="text-sm text-red-600 dark:text-red-400">
          That file is not audio or video. Try another one.
        </span>
      )}
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        accept="audio/*,video/*"
        className="sr-only"
        onChange={(event) => {
          accept(event.target.files?.[0])
          event.target.value = ''
        }}
      />
    </label>
  )
}
