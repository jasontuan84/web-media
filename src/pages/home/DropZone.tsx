import { FileAudio, FileImage, FileVideo, Upload, X } from 'lucide-react'
import { type DragEvent, useId, useState } from 'react'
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
    const Icon = { audio: FileAudio, video: FileVideo, image: FileImage, personal: FileImage }[
      category
    ]
    return (
      <div className="animate-fade-up border-glow flex items-center gap-4 rounded-3xl border-2 p-4 text-left shadow-xl shadow-purple-500/20">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-purple-500/30">
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{file.name}</p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {formatBytes(file.size)} · Pick an {categories[category].name.toLowerCase()} tool below
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPendingFile(null)}
          className="grid size-9 place-items-center rounded-full text-zinc-500 hover:bg-purple-500/10 hover:text-purple-700 dark:hover:text-purple-200"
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
        'group border-glow relative flex cursor-pointer flex-col items-center gap-4 rounded-3xl border-2 px-6 py-12 shadow-2xl shadow-purple-500/20 transition-transform has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-purple-500/40',
        dragging && 'scale-[1.02]',
      )}
    >
      <span className="relative grid size-16 place-items-center">
        <span className="absolute inset-0 animate-pulse rounded-full bg-gradient-to-br from-purple-500 to-fuchsia-500 opacity-50 blur-xl" />
        <span className="relative grid size-16 place-items-center rounded-full bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-500 text-white shadow-lg shadow-purple-500/40 transition-transform group-hover:-translate-y-1">
          <Upload className="size-7" aria-hidden="true" />
        </span>
      </span>
      <span className="text-lg font-semibold">
        {dragging ? 'Release to add your file' : 'Drop an audio, video or image file'}
      </span>
      <span className="text-sm text-zinc-500 dark:text-zinc-400">
        or{' '}
        <span className="font-semibold text-purple-600 underline-offset-4 group-hover:underline dark:text-purple-300">
          browse
        </span>
        . We will show the tools that fit.
      </span>
      {rejected && (
        <span role="alert" className="text-sm text-red-600 dark:text-red-400">
          That file is not audio, video or an image. Try another one.
        </span>
      )}
      <input
        id={inputId}
        type="file"
        accept="audio/*,video/*,image/*,.heic,.heif,.avif"
        className="sr-only"
        onChange={(event) => {
          accept(event.target.files?.[0])
          event.target.value = ''
        }}
      />
    </label>
  )
}
