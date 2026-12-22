import { ChevronLeft, ChevronRight, EllipsisVertical } from 'lucide-react'
import { type CSSProperties, type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'

const STORAGE_KEY = 'image-workflow:side-panel'
export const PANEL_DEFAULT = 340
export const PANEL_MIN = 280
export const PANEL_MAX = 720
const STEP = 16
const BIG_STEP = 64

interface PanelState {
  width: number
  open: boolean
}

export const clampWidth = (w: number) =>
  Math.round(Math.min(PANEL_MAX, Math.max(PANEL_MIN, Number.isFinite(w) ? w : PANEL_DEFAULT)))

function load(): PanelState {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<PanelState> | null
    return { width: clampWidth(Number(v?.width ?? PANEL_DEFAULT)), open: v?.open !== false }
  } catch {
    return { width: PANEL_DEFAULT, open: true }
  }
}

function save(state: PanelState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage full or blocked: the panel still works, it just forgets.
  }
}

interface Props {
  label: string
  /** On a narrow screen the panel floats over the canvas, shown only while this is true. */
  narrowOpen: boolean
  children: ReactNode
}

/**
 * The settings panel at the right of the canvas. From lg up a bar on its left
 * edge (three dots) resizes it by drag, arrow keys or a double click to reset,
 * and the arrow button on the bar collapses or expands it; both are kept in
 * this browser. Below lg it floats over the canvas as before.
 */
export function SidePanel({ label, narrowOpen, children }: Props) {
  const [state, setState] = useState<PanelState>(load)
  const latest = useRef(state)
  latest.current = state
  const drag = useRef<{ at: number; width: number } | null>(null)

  const update = useCallback((change: Partial<PanelState>, store = true) => {
    const next = { ...latest.current, ...change }
    latest.current = next
    setState(next)
    if (store) save(next)
  }, [])

  // ⌘/Ctrl + \ shows or hides the panel.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === '\\') {
        event.preventDefault()
        update({ open: !latest.current.open })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [update])

  const end = () => {
    if (!drag.current) return
    drag.current = null
    document.body.style.removeProperty('cursor')
    document.body.style.removeProperty('user-select')
    save(latest.current)
  }

  const toggleLabel = state.open ? `Collapse ${label}` : `Expand ${label}`

  return (
    <>
      <div className="relative hidden w-3 shrink-0 border-l border-zinc-200 lg:block dark:border-white/10">
        <button
          type="button"
          onClick={() => update({ open: !state.open })}
          aria-expanded={state.open}
          aria-label={toggleLabel}
          title={`${toggleLabel} (⌘\\)`}
          className="dark:bg-night-800 absolute top-2 left-1/2 z-10 grid size-6 -translate-x-1/2 place-items-center rounded-full border border-zinc-200 bg-white text-zinc-500 shadow-sm hover:border-purple-400 hover:text-purple-600 dark:border-white/15 dark:text-zinc-300 dark:hover:text-purple-200"
        >
          {state.open ? (
            <ChevronRight className="size-3.5" aria-hidden="true" />
          ) : (
            <ChevronLeft className="size-3.5" aria-hidden="true" />
          )}
        </button>
        {state.open && (
          // biome-ignore lint/a11y/useSemanticElements: an <hr> cannot hold focus or take keys; a focusable separator is the ARIA pattern for a splitter.
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label={`Resize ${label}`}
            aria-valuenow={state.width}
            aria-valuemin={PANEL_MIN}
            aria-valuemax={PANEL_MAX}
            tabIndex={0}
            title={`Drag to resize ${label} (double click to reset)`}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.preventDefault()
              e.currentTarget.setPointerCapture(e.pointerId)
              drag.current = { at: e.clientX, width: latest.current.width }
              document.body.style.cursor = 'col-resize'
              document.body.style.userSelect = 'none'
            }}
            onPointerMove={(e) => {
              const d = drag.current
              // Dragging left widens the panel.
              if (d) update({ width: clampWidth(d.width - (e.clientX - d.at)) }, false)
            }}
            onPointerUp={end}
            onPointerCancel={end}
            onLostPointerCapture={end}
            onDoubleClick={() => update({ width: PANEL_DEFAULT })}
            onKeyDown={(e) => {
              const step = e.shiftKey ? BIG_STEP : STEP
              const w = latest.current.width
              const keys: Record<string, number> = {
                ArrowLeft: w + step,
                ArrowRight: w - step,
                Home: PANEL_MAX,
                End: PANEL_MIN,
              }
              if (!(e.key in keys)) return
              e.preventDefault()
              update({ width: clampWidth(keys[e.key]) })
            }}
            className="group absolute inset-0 flex cursor-col-resize touch-none items-center justify-center outline-none"
          >
            <EllipsisVertical
              className="size-4 text-zinc-400 transition group-hover:text-purple-500 group-focus-visible:text-purple-500 group-active:text-purple-500"
              aria-hidden="true"
            />
          </div>
        )}
      </div>
      <aside
        aria-label={label}
        style={{ '--side-w': `${state.width}px` } as CSSProperties}
        className={cn(
          // Never more than 60% of the row, so the canvas keeps room on a small screen.
          'shrink-0 overflow-y-auto lg:w-[var(--side-w)] lg:max-w-[60%]',
          !state.open && 'lg:hidden',
          'max-lg:dark:bg-night-900 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-20 max-lg:w-[340px] max-lg:max-w-[90%] max-lg:border-l max-lg:border-zinc-200 max-lg:bg-white max-lg:shadow-2xl max-lg:dark:border-white/10',
          !narrowOpen && 'max-lg:hidden',
        )}
      >
        {children}
      </aside>
    </>
  )
}
