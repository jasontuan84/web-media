import { type CSSProperties, type ReactNode, useId, useLayoutEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'

/*
 * Details kept out of the layout until asked for: a small button that opens
 * a panel on click, and on hover with a mouse. A native popover, so it sits
 * in the top layer (never clipped by a scrolling panel), closes on Escape or
 * a click outside, and gives the focus back. Under the button on a wide
 * screen (above when there is no room), a sheet at the bottom on a phone.
 */

const WIDTH = 320
const GAP = 8
const EDGE = 8
const SHEET_BELOW = 640

type Place = { style: CSSProperties; sheet: boolean; placed: boolean }
const UNPLACED: Place = { style: { width: WIDTH }, sheet: false, placed: false }

function placeAt(anchor: DOMRect, height: number): Place {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (vw < SHEET_BELOW)
    return { style: { left: 0, right: 0, bottom: 0 }, sheet: true, placed: true }
  // Its right edge on the button's, kept on screen.
  const left = Math.min(Math.max(anchor.right - WIDTH, EDGE), vw - WIDTH - EDGE)
  const below = anchor.bottom + GAP
  const top = below + height <= vh - EDGE ? below : Math.max(EDGE, anchor.top - GAP - height)
  return { style: { left, top, width: WIDTH }, sheet: false, placed: true }
}

interface Props {
  /** What the button opens, for screen readers and the tooltip. */
  label: string
  /** The button's content: an icon, or an icon and a few words. */
  trigger: ReactNode
  /** Shown at the top of the panel. */
  title?: string
  children: ReactNode
  className?: string
}

export function InfoPopover({ label, trigger, title, children, className }: Props) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const timer = useRef<number | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<Place>(UNPLACED)

  useLayoutEffect(() => {
    if (!open) return
    const update = (placed = true) => {
      if (!button.current || !panel.current) return
      const next = placeAt(button.current.getBoundingClientRect(), panel.current.offsetHeight)
      setPlace({ ...next, placed })
    }
    // Put in place still hidden, then shown on the next frame, so it eases in.
    update(false)
    const frame = requestAnimationFrame(() => update())
    const move = () => update()
    window.addEventListener('resize', move)
    window.addEventListener('scroll', move, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', move)
      window.removeEventListener('scroll', move, true)
    }
  }, [open])

  // With a mouse, resting on the button opens it and leaving both closes it.
  const hover = (show: boolean) => {
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(
      () => {
        const el = panel.current
        if (!el || el.matches(':popover-open') === show) return
        // Kept open while something inside has the focus (a button being used).
        if (!show && el.contains(document.activeElement)) return
        if (show) el.showPopover()
        else el.hidePopover()
      },
      show ? 150 : 250,
    )
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={label}
        onMouseEnter={() => hover(true)}
        onMouseLeave={() => hover(false)}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-lg text-zinc-500 transition hover:text-purple-700 focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none dark:text-zinc-400 dark:hover:text-purple-200',
          open && 'text-purple-700 dark:text-purple-200',
          className,
        )}
      >
        {trigger}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={title ?? label}
        onMouseEnter={() => hover(true)}
        onMouseLeave={() => hover(false)}
        onToggle={(event) => {
          const shown = event.newState === 'open'
          setOpen(shown)
          if (!shown) setPlace(UNPLACED)
        }}
        style={place.style}
        className={cn(
          'fixed m-0 overflow-y-auto border border-zinc-200 bg-white p-4 text-left text-xs leading-relaxed text-zinc-600 shadow-2xl shadow-purple-950/20 dark:border-white/10 dark:bg-[#1b1233] dark:text-zinc-300',
          'transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none',
          !place.placed && 'opacity-0',
          place.sheet
            ? 'inset-x-0 top-auto bottom-0 max-h-[80vh] w-full max-w-none rounded-t-3xl pb-6'
            : 'inset-auto max-h-[70vh] rounded-2xl',
          !place.placed && (place.sheet ? 'translate-y-6' : 'scale-[0.96]'),
        )}
      >
        {open && (
          <div className="space-y-3">
            {title && (
              <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{title}</p>
            )}
            {children}
          </div>
        )}
      </div>
    </>
  )
}
