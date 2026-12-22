import {
  ChevronLeft,
  ChevronRight,
  Download,
  FolderPlus,
  Maximize,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'

export interface LightboxItem {
  src: string
  name: string
  /** Shown under the counter, e.g. "Template" or "1536×1152 · seed 42". */
  caption?: string
  /** Downloaded as is when given; otherwise src is fetched. */
  blob?: Blob
  /** Offers "Add to gallery" for this image (see src/gallery/AddToGallery.tsx). */
  onAddToGallery?: () => void
}

/*
 * One viewer for the whole app, opened from anywhere with openLightbox().
 * Mounted once in the root layout.
 */
let state: { items: LightboxItem[]; index: number } | null = null
const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of listeners) listener()
}

export function openLightbox(items: LightboxItem[], index = 0) {
  if (!items.length) return
  state = { items, index: Math.min(Math.max(0, index), items.length - 1) }
  emit()
}

function close() {
  state = null
  emit()
}

function useLightbox() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

const MIN = 1
const MAX = 8
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

export function Lightbox() {
  const current = useLightbox()
  if (!current) return null
  return <Viewer items={current.items} start={current.index} />
}

function Viewer({ items, start }: { items: LightboxItem[]; start: number }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const [index, setIndex] = useState(start)
  const [view, setView] = useState({ scale: 1, x: 0, y: 0 })
  const [dragging, setDragging] = useState(false)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<{ distance: number; scale: number } | null>(null)
  const item = items[index]
  const many = items.length > 1

  useEffect(() => {
    dialog.current?.showModal()
    // showModal focuses the first button; the picture is the better start.
    stage.current?.focus()
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = overflow
    }
  }, [])

  // Each image starts fitted.
  // biome-ignore lint/correctness/useExhaustiveDependencies: index is the trigger
  useEffect(() => setView({ scale: 1, x: 0, y: 0 }), [index])

  /** Keeps the image covering the stage when zoomed, centred when it is smaller. */
  const bound = useCallback((next: { scale: number; x: number; y: number }) => {
    const img = image.current
    const box = stage.current
    if (!img || !box) return next
    const maxX = Math.max(0, (img.offsetWidth * next.scale - box.clientWidth) / 2)
    const maxY = Math.max(0, (img.offsetHeight * next.scale - box.clientHeight) / 2)
    return { scale: next.scale, x: clamp(next.x, -maxX, maxX), y: clamp(next.y, -maxY, maxY) }
  }, [])

  /** Zooms to a scale, keeping the point under (clientX, clientY) in place. */
  const zoomTo = useCallback(
    (scale: number, clientX?: number, clientY?: number) => {
      setView((v) => {
        const s = clamp(scale, MIN, MAX)
        const box = stage.current?.getBoundingClientRect()
        if (!box || clientX === undefined || clientY === undefined)
          return bound({ scale: s, x: (v.x * s) / v.scale, y: (v.y * s) / v.scale })
        const px = clientX - (box.left + box.width / 2)
        const py = clientY - (box.top + box.height / 2)
        return bound({
          scale: s,
          x: px - ((px - v.x) * s) / v.scale,
          y: py - ((py - v.y) * s) / v.scale,
        })
      })
    },
    [bound],
  )

  const go = useCallback(
    (step: number) => setIndex((i) => (i + step + items.length) % items.length),
    [items.length],
  )

  async function download() {
    const blob = item.blob ?? (await (await fetch(item.src)).blob())
    downloadBlob(blob, item.name)
  }

  // The wheel listener must not be passive, to stop the page from scrolling.
  useEffect(() => {
    const box = stage.current
    if (!box) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      // One wheel notch is about ×1.3, whatever the device reports; trackpad pinches send ctrlKey.
      const delta = clamp(event.deltaY, -100, 100)
      const factor = Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0025))
      setView((v) => {
        const s = clamp(v.scale * factor, MIN, MAX)
        const rect = box.getBoundingClientRect()
        const px = event.clientX - (rect.left + rect.width / 2)
        const py = event.clientY - (rect.top + rect.height / 2)
        return bound({
          scale: s,
          x: px - ((px - v.x) * s) / v.scale,
          y: py - ((py - v.y) * s) / v.scale,
        })
      })
    }
    box.addEventListener('wheel', onWheel, { passive: false })
    return () => box.removeEventListener('wheel', onWheel)
  }, [bound])

  function onPointerDown(event: ReactPointerEvent) {
    if (event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      gesture.current = { distance: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale }
    }
    setDragging(true)
  }

  function onPointerMove(event: ReactPointerEvent) {
    const last = pointers.current.get(event.pointerId)
    if (!last) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2 && gesture.current) {
      // Pinch: zoom around the middle of the two fingers.
      const [a, b] = [...pointers.current.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      zoomTo(
        (gesture.current.scale * distance) / gesture.current.distance,
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
      )
      return
    }
    const dx = event.clientX - last.x
    const dy = event.clientY - last.y
    setView((v) => bound({ ...v, x: v.x + dx, y: v.y + dy }))
  }

  function onPointerUp(event: ReactPointerEvent) {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size < 2) gesture.current = null
    if (pointers.current.size === 0) setDragging(false)
  }

  const zoomed = view.scale > 1.01
  const button =
    'grid size-10 place-items-center rounded-xl text-white/85 transition hover:bg-white/15 hover:text-white disabled:opacity-35 disabled:hover:bg-transparent'

  return (
    <dialog
      ref={dialog}
      aria-label={`${item.name}, image ${index + 1} of ${items.length}`}
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight' && many) go(1)
        else if (event.key === 'ArrowLeft' && many) go(-1)
        else if (event.key === '+' || event.key === '=') zoomTo(view.scale * 1.5)
        else if (event.key === '-') zoomTo(view.scale / 1.5)
        else if (event.key === '0') setView({ scale: 1, x: 0, y: 0 })
        else return
        event.preventDefault()
      }}
      className="fixed inset-0 m-0 flex h-dvh max-h-none w-screen max-w-none flex-col bg-zinc-950 p-0 text-white backdrop:bg-black"
    >
      {/* Top bar: what this is, zoom, download, close. */}
      <div className="flex items-center gap-2 px-3 py-2 sm:px-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{item.name}</p>
          <p className="truncate text-xs text-white/60 tabular-nums">
            {many && `${index + 1} / ${items.length}`}
            {many && item.caption && ' · '}
            {item.caption}
          </p>
        </div>
        <button
          type="button"
          className={button}
          onClick={() => zoomTo(view.scale / 1.5)}
          disabled={!zoomed}
          title="Zoom out (−)"
        >
          <ZoomOut className="size-5" aria-hidden="true" />
          <span className="sr-only">Zoom out</span>
        </button>
        <span className="hidden w-12 text-center text-xs text-white/70 tabular-nums sm:block">
          {Math.round(view.scale * 100)}%
        </span>
        <button
          type="button"
          className={button}
          onClick={() => zoomTo(view.scale * 1.5)}
          disabled={view.scale >= MAX}
          title="Zoom in (+)"
        >
          <ZoomIn className="size-5" aria-hidden="true" />
          <span className="sr-only">Zoom in</span>
        </button>
        <button
          type="button"
          className={button}
          onClick={() => setView({ scale: 1, x: 0, y: 0 })}
          disabled={!zoomed}
          title="Fit to screen (0)"
        >
          <Maximize className="size-5" aria-hidden="true" />
          <span className="sr-only">Fit to screen</span>
        </button>
        <span className="mx-1 h-6 w-px bg-white/15" aria-hidden="true" />
        {item.onAddToGallery && (
          <button
            type="button"
            className={button}
            onClick={item.onAddToGallery}
            title="Add to gallery"
          >
            <FolderPlus className="size-5" aria-hidden="true" />
            <span className="sr-only">Add to gallery</span>
          </button>
        )}
        <button type="button" className={button} onClick={download} title="Download">
          <Download className="size-5" aria-hidden="true" />
          <span className="sr-only">Download</span>
        </button>
        <button type="button" className={button} onClick={close} title="Close (Esc)">
          <X className="size-5" aria-hidden="true" />
          <span className="sr-only">Close</span>
        </button>
      </div>

      {/* Stage: wheel or pinch to zoom, drag to move, double-click to toggle. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: pointer gestures on the picture; the toolbar and keys do the same for keyboard users */}
      <div
        ref={stage}
        tabIndex={-1}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(event) =>
          zoomed ? setView({ scale: 1, x: 0, y: 0 }) : zoomTo(2.5, event.clientX, event.clientY)
        }
        className={cn(
          'relative grid min-h-0 flex-1 touch-none place-items-center overflow-hidden outline-none select-none',
          zoomed ? (dragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in',
        )}
      >
        <img
          ref={image}
          key={item.src}
          src={item.src}
          alt={item.name}
          draggable={false}
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
            transition: dragging ? 'none' : 'transform 120ms ease-out',
          }}
          // Absolute in the stage, so max-h-full has a height to follow: in the grid's
          // auto row a tall image kept its own size, overflowed and sat at the top,
          // and the pan limits, which assume a fitted centred image, cut its bottom off.
          className="absolute inset-0 m-auto max-h-full max-w-full object-contain will-change-transform"
        />
        {many && (
          <>
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => go(-1)}
              className="absolute top-1/2 left-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70 sm:left-4"
              title="Previous (←)"
            >
              <ChevronLeft className="size-6" aria-hidden="true" />
              <span className="sr-only">Previous image</span>
            </button>
            <button
              type="button"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => go(1)}
              className="absolute top-1/2 right-2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70 sm:right-4"
              title="Next (→)"
            >
              <ChevronRight className="size-6" aria-hidden="true" />
              <span className="sr-only">Next image</span>
            </button>
          </>
        )}
      </div>

      {many && (
        <div className="flex justify-center gap-2 overflow-x-auto px-3 py-3">
          {items.map((it, i) => (
            <button
              type="button"
              key={it.src}
              onClick={() => setIndex(i)}
              aria-current={i === index}
              title={it.caption ? `${it.caption}: ${it.name}` : it.name}
              className={cn(
                'size-14 shrink-0 overflow-hidden rounded-lg ring-2 transition',
                i === index ? 'ring-fuchsia-400' : 'opacity-55 ring-transparent hover:opacity-90',
              )}
            >
              <img src={it.src} alt="" className="size-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </dialog>
  )
}
