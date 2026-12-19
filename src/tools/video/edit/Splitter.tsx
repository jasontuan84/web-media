import { useRef } from 'react'
import { cn } from '@/lib/cn'
import type { PaneSide } from './layout'

interface Props {
  /**
   * The pane this splitter sizes: the Library on its left, the Inspector on
   * its right, or the Timeline below it.
   */
  side: PaneSide
  label: string
  size: number
  min: number
  max: number
  /** New size for the pane, with the room it shares so its neighbours keep their minimum. */
  onResize: (size: number, total: number) => void
  /** Drag or key press finished: a good moment to store the sizes. */
  onCommit: () => void
  onReset: () => void
}

const STEP = 16
const BIG_STEP = 64

const extent = (el: Element | null, horizontal: boolean) => {
  if (!el) return 0
  const rect = el.getBoundingClientRect()
  return Math.round(horizontal ? rect.height : rect.width)
}

/**
 * Bar between two panes of the editor: vertical between the Library, the
 * Preview and the Inspector, horizontal above the Timeline. Drag it, use the
 * arrow keys (Shift for bigger steps), Home and End, or double click to reset.
 */
export function Splitter({ side, label, size, min, max, onResize, onCommit, onReset }: Props) {
  const drag = useRef<{ at: number; size: number; total: number } | null>(null)
  const horizontal = side === 'timeline'
  // Dragging right grows the left pane; dragging right or down shrinks the pane after the bar.
  const sign = side === 'left' ? 1 : -1

  const pane = (el: HTMLElement) =>
    side === 'left' ? el.previousElementSibling : el.nextElementSibling
  /** Size the pane really has on screen: a small window can hold it below the stored one. */
  const shown = (el: HTMLElement) => extent(pane(el), horizontal) || size
  /** Room the pane shares: the whole row, or the Timeline and the row above it. */
  const total = (el: HTMLElement) =>
    horizontal
      ? extent(el.previousElementSibling, true) + extent(el.nextElementSibling, true)
      : (el.parentElement?.clientWidth ?? 0)

  const end = () => {
    if (!drag.current) return
    drag.current = null
    document.body.style.removeProperty('cursor')
    document.body.style.removeProperty('user-select')
    onCommit()
  }

  const [less, more] = horizontal ? ['ArrowDown', 'ArrowUp'] : ['ArrowLeft', 'ArrowRight']
  const cursor = horizontal ? 'row-resize' : 'col-resize'

  return (
    // biome-ignore lint/a11y/useSemanticElements: an <hr> cannot hold focus or take keys; a focusable separator is the ARIA pattern for a splitter.
    <div
      role="separator"
      aria-orientation={horizontal ? 'horizontal' : 'vertical'}
      aria-label={label}
      aria-valuenow={size}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      title={`${label} (double click to reset)`}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current = {
          at: horizontal ? e.clientY : e.clientX,
          size: shown(e.currentTarget),
          total: total(e.currentTarget),
        }
        document.body.style.cursor = cursor
        document.body.style.userSelect = 'none'
      }}
      onPointerMove={(e) => {
        const d = drag.current
        if (!d) return
        onResize(d.size + sign * ((horizontal ? e.clientY : e.clientX) - d.at), d.total)
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
      onDoubleClick={onReset}
      onKeyDown={(e) => {
        const step = e.shiftKey ? BIG_STEP : STEP
        const now = shown(e.currentTarget)
        // The arrow pointing away from the pane grows it.
        const grow = horizontal ? 1 : sign
        const keys: Record<string, number> = {
          [less]: now - grow * step,
          [more]: now + grow * step,
          Home: min,
          End: max,
        }
        if (!(e.key in keys)) return
        e.preventDefault()
        onResize(keys[e.key], total(e.currentTarget))
        onCommit()
      }}
      className={cn(
        'group hidden touch-none items-center justify-center outline-none lg:flex',
        horizontal ? 'h-2 cursor-row-resize' : 'cursor-col-resize',
      )}
    >
      <span
        className={cn(
          'rounded-full bg-zinc-300 transition-all dark:bg-white/15',
          'group-hover:bg-purple-400 group-focus-visible:bg-purple-500 group-active:bg-purple-500 dark:group-hover:bg-purple-400/80',
          horizontal
            ? 'h-1 w-12 group-hover:w-20 group-focus-visible:w-20'
            : 'h-12 w-1 group-hover:h-20 group-focus-visible:h-20',
        )}
      />
    </div>
  )
}
