import { Upload } from 'lucide-react'
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'

interface Props {
  onFiles: (files: File[]) => void
  accept: string
  multiple?: boolean
  disabled?: boolean
  title: string
  subtitle?: ReactNode
}

/** Big glowing drop target, also clickable and keyboard-operable. */
export function FileDropArea({
  onFiles,
  accept,
  multiple = true,
  disabled,
  title,
  subtitle,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)

  function onDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    if (!disabled) onFiles([...event.dataTransfer.files])
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: drag and drop is an extra; the button inside is the accessible path
    <div
      onDragOver={(event) => {
        event.preventDefault()
        if (!disabled) setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={cn(
        'group relative rounded-3xl border-2 p-1 transition-transform',
        dragging ? 'border-glow scale-[1.01]' : 'border-transparent',
      )}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
        className={cn(
          'glass flex w-full flex-col items-center gap-4 rounded-[1.25rem] border-dashed px-6 py-14 text-center transition-colors',
          'hover:bg-white/80 dark:hover:bg-white/[0.06]',
          'disabled:cursor-not-allowed disabled:opacity-60',
          dragging && 'bg-purple-50/80 dark:bg-purple-500/10',
        )}
      >
        <span className="relative grid size-16 place-items-center">
          <span className="absolute inset-0 animate-pulse rounded-full bg-gradient-to-br from-purple-500 to-fuchsia-500 opacity-40 blur-xl" />
          <span className="relative grid size-16 place-items-center rounded-full bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-500 text-white shadow-lg shadow-purple-500/40 transition-transform group-hover:-translate-y-1">
            <Upload className="size-7" aria-hidden="true" />
          </span>
        </span>
        <span className="text-lg font-semibold">{dragging ? 'Release to add' : title}</span>
        {subtitle && <span className="text-sm text-zinc-500 dark:text-zinc-400">{subtitle}</span>}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
    </div>
  )
}

/**
 * Accepts files dropped anywhere on the page and shows a full-screen overlay
 * while dragging, so users never miss the drop target.
 */
export function useWindowFileDrop(onFiles: (files: File[]) => void, enabled = true) {
  const [active, setActive] = useState(false)
  const callback = useRef(onFiles)
  callback.current = onFiles

  useEffect(() => {
    if (!enabled) return
    let depth = 0
    const hasFiles = (e: globalThis.DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: globalThis.DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setActive(true)
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setActive(false)
    }
    const over = (e: globalThis.DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const drop = (e: globalThis.DragEvent) => {
      depth = 0
      setActive(false)
      // Drops on an inner drop area are already handled there.
      if (!hasFiles(e) || e.defaultPrevented) return
      e.preventDefault()
      callback.current([...(e.dataTransfer?.files ?? [])])
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  }, [enabled])

  return active
}

export function DropOverlay({ visible, label }: { visible: boolean; label: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed inset-0 z-50 grid place-items-center bg-purple-950/40 backdrop-blur-sm transition-opacity',
        visible ? 'opacity-100' : 'opacity-0',
      )}
    >
      <div className="border-glow rounded-3xl border-2 px-10 py-8 text-center shadow-2xl shadow-purple-500/40">
        <Upload className="mx-auto size-10 text-purple-500" />
        <p className="mt-3 text-xl font-semibold">{label}</p>
      </div>
    </div>
  )
}
