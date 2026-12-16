import { Upload } from 'lucide-react'
import {
  type DragEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { cn } from '@/lib/cn'

/*
 * Drag and drop works on the blocks of the page: a block that takes files
 * lights up while files are dragged over the page, and the drop lands on the
 * block under the pointer. Anywhere else the drop is refused (no overlay, and
 * the browser never opens the file in the tab).
 */

const hasFiles = (e: { dataTransfer: DataTransfer | null }) =>
  !!e.dataTransfer?.types.includes('Files')

/* Page-wide state: are files being dragged over the page right now? */

let dragging = false
let depth = 0
const listeners = new Set<() => void>()
let installed = false

function setDragging(next: boolean) {
  if (dragging === next) return
  dragging = next
  for (const listener of listeners) listener()
}

function install() {
  if (installed || typeof window === 'undefined') return
  installed = true
  window.addEventListener('dragenter', (e) => {
    if (!hasFiles(e)) return
    depth++
    setDragging(true)
  })
  window.addEventListener('dragleave', (e) => {
    if (!hasFiles(e)) return
    depth = Math.max(0, depth - 1)
    if (depth === 0) setDragging(false)
  })
  window.addEventListener('dragover', (e) => {
    if (!hasFiles(e) || e.defaultPrevented) return
    // Not over a drop block: refuse, so the cursor says so and the tab stays.
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'none'
  })
  const end = () => {
    depth = 0
    setDragging(false)
  }
  window.addEventListener('drop', (e) => {
    if (hasFiles(e)) e.preventDefault()
    end()
  })
  window.addEventListener('dragend', end)
}

/** True while files are dragged anywhere over the page: drop blocks use it to light up. */
export function usePageFileDrag(): boolean {
  install()
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
    () => dragging,
    () => false,
  )
}

/**
 * Makes any element a drop block. Spread `props` on it; `over` is true while
 * files hover it. Child elements do not make it flicker.
 */
export function useDropZone(onFiles: (files: File[]) => void, { disabled = false } = {}) {
  const [over, setOver] = useState(false)
  const inside = useRef(0)
  const callback = useRef(onFiles)
  callback.current = onFiles
  const pageDrag = usePageFileDrag()

  // A drag cancelled with Escape never sends dragleave to the block.
  useEffect(() => {
    if (pageDrag) return
    inside.current = 0
    setOver(false)
  }, [pageDrag])

  const props = {
    onDragEnter: (e: DragEvent) => {
      if (disabled || !hasFiles(e)) return
      e.preventDefault()
      inside.current++
      setOver(true)
    },
    onDragOver: (e: DragEvent) => {
      if (disabled || !hasFiles(e)) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
    },
    onDragLeave: (e: DragEvent) => {
      if (disabled || !hasFiles(e)) return
      inside.current = Math.max(0, inside.current - 1)
      if (inside.current === 0) setOver(false)
    },
    onDrop: (e: DragEvent) => {
      if (disabled || !hasFiles(e)) return
      e.preventDefault()
      inside.current = 0
      setOver(false)
      callback.current([...e.dataTransfer.files])
    },
  }
  return { over, armed: pageDrag && !disabled, props }
}

interface Props {
  onFiles: (files: File[]) => void
  accept: string
  multiple?: boolean
  disabled?: boolean
  title: string
  subtitle?: ReactNode
}

/** Big glowing drop block, also clickable and keyboard-operable. */
export function FileDropArea({
  onFiles,
  accept,
  multiple = true,
  disabled,
  title,
  subtitle,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { over, armed, props } = useDropZone(onFiles, { disabled })

  return (
    <div
      {...props}
      className={cn(
        'group relative rounded-3xl border-2 p-1 transition-all',
        over
          ? 'border-glow scale-[1.01]'
          : armed
            ? 'border-dashed border-purple-400/80 dark:border-purple-400/60'
            : 'border-transparent',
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
          (over || armed) && 'bg-purple-50/80 dark:bg-purple-500/10',
        )}
      >
        <span className="relative grid size-16 place-items-center">
          <span className="absolute inset-0 animate-pulse rounded-full bg-gradient-to-br from-purple-500 to-fuchsia-500 opacity-40 blur-xl" />
          <span
            className={cn(
              'relative grid size-16 place-items-center rounded-full bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-500 text-white shadow-lg shadow-purple-500/40 transition-transform group-hover:-translate-y-1',
              (over || armed) && '-translate-y-1',
            )}
          >
            <Upload className="size-7" aria-hidden="true" />
          </span>
        </span>
        <span className="text-lg font-semibold">
          {over ? 'Release to add' : armed ? 'Drop here' : title}
        </span>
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
