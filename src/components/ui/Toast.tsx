import { CircleCheck, X } from 'lucide-react'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { Link } from 'react-router'

/*
 * Short messages at the bottom right of the screen, from anywhere:
 * showToast() adds one, and it leaves by itself after five seconds.
 * <ToastHost /> is mounted once, in the root layout.
 */

export interface Toast {
  id: number
  message: string
  /** A link after the message, like "Open Outfit". */
  link?: { label: string; to: string }
}

/** How long a toast stays before it leaves by itself. */
export const TOAST_MS = 5000

let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of listeners) listener()
}

export function dismissToast(id: number) {
  if (!toasts.some((toast) => toast.id === id)) return
  toasts = toasts.filter((toast) => toast.id !== id)
  emit()
}

export function showToast(message: string, link?: Toast['link']) {
  const id = nextId++
  // The newest few: a burst of messages must not fill the screen.
  toasts = [...toasts, { id, message, link }].slice(-3)
  emit()
  setTimeout(() => dismissToast(id), TOAST_MS)
  return id
}

/** For tests and stories: what is on screen now. */
export function currentToasts(): Toast[] {
  return toasts
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Mounted once, in the root layout. */
export function ToastHost() {
  const list = useSyncExternalStore(subscribe, currentToasts)
  const box = useRef<HTMLDivElement>(null)
  const newest = list.at(-1)?.id

  // A popover sits in the top layer, so a toast shows above an open dialog
  // too. Shown again for each new toast, to go above a dialog opened since.
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new toast raises the box again
  useEffect(() => {
    const el = box.current
    if (!el?.showPopover) return
    if (el.matches(':popover-open')) el.hidePopover()
    if (list.length) el.showPopover()
  }, [list.length, newest])

  return (
    <div
      ref={box}
      popover="manual"
      className="pointer-events-none fixed inset-auto right-4 bottom-4 m-0 w-[min(24rem,calc(100vw-2rem))] flex-col gap-2 overflow-visible border-0 bg-transparent p-0 [&:popover-open]:flex"
    >
      {list.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="animate-fade-up dark:bg-night-800 pointer-events-auto flex items-start gap-3 rounded-2xl border border-zinc-200 bg-white p-3.5 text-sm text-zinc-900 shadow-2xl [animation-duration:0.18s] dark:border-white/10 dark:text-zinc-100"
        >
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden="true" />
          <p className="min-w-0 flex-1 break-words">
            {toast.message}
            {toast.link && (
              <>
                {' '}
                <Link
                  to={toast.link.to}
                  onClick={() => dismissToast(toast.id)}
                  className="font-medium whitespace-nowrap text-purple-700 hover:underline dark:text-purple-200"
                >
                  {toast.link.label}
                </Link>
              </>
            )}
          </p>
          <button
            type="button"
            onClick={() => dismissToast(toast.id)}
            aria-label="Dismiss"
            className="-m-1 grid size-7 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-900/5 dark:text-zinc-400 dark:hover:bg-white/10"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
