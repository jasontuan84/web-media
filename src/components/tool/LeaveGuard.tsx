import { TriangleAlert } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import { Button } from '@/components/ui/Button'
import { leaveAllowed } from '@/lib/leaveGuard'
import { hasPendingFiles } from '@/lib/pendingFile'

/**
 * Wraps a tool. Once the user has done something in it (typed, picked or
 * dropped a file, pasted, changed a setting), leaving asks first:
 * - links inside the app open a dialog: Stay or Leave,
 * - reloading or closing the tab shows the browser's own warning (browsers
 *   do not let pages word it).
 * Before any of that, leaving is silent.
 */
export function LeaveGuard({ toolName, children }: { toolName: string; children: ReactNode }) {
  // Files handed over from another page count as work already.
  const [dirty, setDirty] = useState(hasPendingFiles)
  const markDirty = () => {
    if (!dirty) setDirty(true)
  }

  // Files dropped anywhere on the page reach the tool too.
  useEffect(() => {
    if (dirty) return
    const onDrop = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) setDirty(true)
    }
    window.addEventListener('drop', onDrop, true)
    return () => window.removeEventListener('drop', onDrop, true)
  }, [dirty])

  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Older browsers need returnValue set to show the warning.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && currentLocation.pathname !== nextLocation.pathname && !leaveAllowed(),
  )

  return (
    <>
      <div
        onInputCapture={markDirty}
        onChangeCapture={markDirty}
        onDropCapture={markDirty}
        onPasteCapture={markDirty}
      >
        {children}
      </div>
      {blocker.state === 'blocked' && (
        <LeaveDialog
          toolName={toolName}
          onStay={() => blocker.reset()}
          onLeave={() => blocker.proceed()}
        />
      )}
    </>
  )
}

function LeaveDialog({
  toolName,
  onStay,
  onLeave,
}: {
  toolName: string
  onStay: () => void
  onLeave: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    dialog.current?.showModal()
    // showModal focuses the first button; the safe choice should have it.
    dialog.current?.querySelector<HTMLButtonElement>('[data-safe]')?.focus()
  }, [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="leave-title"
      aria-describedby="leave-text"
      // Escape keeps the user here.
      onCancel={(event) => {
        event.preventDefault()
        onStay()
      }}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-3xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm dark:border-white/10 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="p-6">
        <div className="flex items-start gap-4">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-300">
            <TriangleAlert className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 id="leave-title" className="text-lg font-semibold">
              Leave {toolName}?
            </h2>
            <p id="leave-text" className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-300">
              What you are working on here is not saved: files, settings and anything not yet
              downloaded will be lost.
            </p>
          </div>
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button onClick={onLeave}>Leave</Button>
          <Button variant="primary" onClick={onStay} data-safe>
            Stay on this page
          </Button>
        </div>
      </div>
    </dialog>
  )
}
