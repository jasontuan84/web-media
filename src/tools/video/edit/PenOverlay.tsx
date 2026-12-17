import { type PointerEvent as ReactPointerEvent, useEffect, useRef, useState } from 'react'
import { cornerPoint, insertPoint, type PathPoint, segmentAt, toggleSmooth } from './mask'
import type { Box } from './transform'

interface Props {
  /** The clip's box in frame pixels. */
  box: Box
  /** Display pixels per frame pixel. */
  scale: number
  /** Size of the stage, in display pixels. */
  width: number
  height: number
  path: PathPoint[]
  invert: boolean
  framePoint: (e: { clientX: number; clientY: number }) => { x: number; y: number }
  /** Live while dragging; `done` for a finished change (one undo step). */
  onChange: (path: PathPoint[], done: boolean) => void
}

type Pt = { x: number; y: number }

const rotate = (x: number, y: number, a: number): Pt => ({
  x: x * Math.cos(a) - y * Math.sin(a),
  y: x * Math.sin(a) + y * Math.cos(a),
})

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

const CLOSE_PX = 10

/**
 * The pen mask on the preview. With no outline yet, clicks place points
 * (drag for a curve) until the first point is clicked again; then points,
 * handles and the whole outline can be dragged, a click on a line adds a
 * point, a double click turns a point smooth or sharp.
 */
export function PenOverlay({
  box,
  scale,
  width,
  height,
  path,
  invert,
  framePoint,
  onChange,
}: Props) {
  const drawing = path.length < 3
  const [draft, setDraft] = useState<PathPoint[]>([])
  const [hover, setHover] = useState<Pt | null>(null)
  const [picked, setPicked] = useState<number | null>(null)

  // Box coordinates (0 center, ±0.5 edges) to display pixels and back.
  const toScreen = (x: number, y: number): Pt => {
    const r = rotate(x * box.width, y * box.height, box.angle)
    return { x: (box.cx + r.x) * scale, y: (box.cy + r.y) * scale }
  }
  const toBox = (e: { clientX: number; clientY: number }): Pt => {
    const f = framePoint(e)
    const r = rotate(f.x - box.cx, f.y - box.cy, -box.angle)
    return { x: r.x / box.width, y: r.y / box.height }
  }
  /** A handle offset (box units) from a screen-space drag vector. */
  const boxDelta = (dx: number, dy: number): Pt => {
    const r = rotate(dx / scale, dy / scale, -box.angle)
    return { x: r.x / box.width, y: r.y / box.height }
  }

  const finish = (points: PathPoint[]) => {
    setDraft([])
    setHover(null)
    if (points.length >= 3) onChange(points, true)
  }

  // Keys: Enter closes, Esc stops, Backspace/Delete removes a point. Caught
  // before the editor's own shortcuts (which would delete the clip).
  const live = useRef({ drawing, draft, picked, path })
  live.current = { drawing, draft, picked, path }
  // biome-ignore lint/correctness/useExhaustiveDependencies: reads the latest state through `live`
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey) return
      const s = live.current
      const key = e.key
      let handled = true
      if (s.drawing) {
        if (key === 'Enter') finish(s.draft)
        else if (key === 'Escape') {
          if (s.draft.length >= 3) finish(s.draft)
          else if (s.draft.length) setDraft([])
          else handled = false
        } else if (key === 'Backspace' || key === 'Delete') {
          if (s.draft.length) setDraft(s.draft.slice(0, -1))
          else handled = false
        } else handled = false
      } else if ((key === 'Backspace' || key === 'Delete') && s.picked !== null) {
        if (s.path.length > 3)
          onChange(
            s.path.filter((_, i) => i !== s.picked),
            true,
          )
        setPicked(null)
      } else if (key === 'Escape' && s.picked !== null) setPicked(null)
      else handled = false
      if (handled) {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  /** Follows a drag from `event`, with the screen offset since it started. */
  function follow(
    event: ReactPointerEvent<Element>,
    onMove: (dx: number, dy: number, e: PointerEvent) => void,
    onEnd: (moved: boolean) => void,
  ) {
    event.preventDefault()
    event.stopPropagation()
    const target = event.currentTarget as SVGElement
    target.setPointerCapture(event.pointerId)
    const x0 = event.clientX
    const y0 = event.clientY
    let moved = false
    const move = (e: PointerEvent) => {
      const dx = e.clientX - x0
      const dy = e.clientY - y0
      if (!moved && Math.hypot(dx, dy) < 3) return
      moved = true
      onMove(dx, dy, e)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      onEnd(moved)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  /* Drawing: each click places a point, a drag pulls its handles. */

  function place(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return
    const first = draft[0]
    if (first && draft.length >= 3) {
      const s = toScreen(first.x, first.y)
      const rect = event.currentTarget.getBoundingClientRect()
      if (Math.hypot(event.clientX - rect.left - s.x, event.clientY - rect.top - s.y) < CLOSE_PX) {
        event.preventDefault()
        event.stopPropagation()
        finish(draft)
        return
      }
    }
    const at = toBox(event)
    const base = [...draft, cornerPoint(at.x, at.y)]
    setDraft(base)
    follow(
      event,
      (dx, dy) => {
        const d = boxDelta(dx, dy)
        const i = base.length - 1
        setDraft(
          base.map((p, j) => (j === i ? { ...p, outX: d.x, outY: d.y, inX: -d.x, inY: -d.y } : p)),
        )
      },
      () => {},
    )
  }

  /* Editing. */

  function dragPoint(event: ReactPointerEvent<Element>, index: number) {
    if (event.button !== 0) return
    setPicked(index)
    const start = path
    let last = path
    follow(
      event,
      (dx, dy) => {
        const d = boxDelta(dx, dy)
        last = start.map((p, i) => (i === index ? { ...p, x: p.x + d.x, y: p.y + d.y } : p))
        onChange(last, false)
      },
      (moved) => moved && onChange(last, true),
    )
  }

  function dragHandle(event: ReactPointerEvent<Element>, index: number, side: 'in' | 'out') {
    if (event.button !== 0) return
    setPicked(index)
    const start = path
    const p0 = start[index]
    const [hx, hy] = side === 'in' ? [p0.inX, p0.inY] : [p0.outX, p0.outY]
    const [ox, oy] = side === 'in' ? [p0.outX, p0.outY] : [p0.inX, p0.inY]
    // Keep the other handle's length, in screen terms (boxes are not square).
    const otherLen = Math.hypot(ox * box.width, oy * box.height)
    let last = path
    follow(
      event,
      (dx, dy, e) => {
        const d = boxDelta(dx, dy)
        const h = { x: hx + d.x, y: hy + d.y }
        let o = { x: ox, y: oy }
        if (!e.altKey) {
          const len = Math.hypot(h.x * box.width, h.y * box.height)
          if (len > 1e-6) {
            const k = otherLen / len
            o = { x: -h.x * k, y: -h.y * k }
          }
        }
        const point =
          side === 'in'
            ? { ...p0, inX: h.x, inY: h.y, outX: o.x, outY: o.y }
            : { ...p0, outX: h.x, outY: h.y, inX: o.x, inY: o.y }
        last = start.map((p, i) => (i === index ? point : p))
        onChange(last, false)
      },
      (moved) => moved && onChange(last, true),
    )
  }

  function dragAll(event: ReactPointerEvent<Element>) {
    if (event.button !== 0) return
    setPicked(null)
    const start = path
    let last = path
    follow(
      event,
      (dx, dy) => {
        const d = boxDelta(dx, dy)
        last = start.map((p) => ({ ...p, x: p.x + d.x, y: p.y + d.y }))
        onChange(last, false)
      },
      (moved) => moved && onChange(last, true),
    )
  }

  /** A click on a line puts a point there. */
  function addOnSegment(event: ReactPointerEvent<Element>, index: number) {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const el = event.currentTarget as SVGGraphicsElement
    const rect = (el.ownerSVGElement ?? el).getBoundingClientRect()
    const mx = event.clientX - rect.left
    const my = event.clientY - rect.top
    const a = path[index]
    const b = path[(index + 1) % path.length]
    let best = 0.5
    let bestD = Number.POSITIVE_INFINITY
    for (let i = 1; i < 48; i++) {
      const u = i / 48
      const q = segmentAt(a, b, u)
      const s = toScreen(q.x, q.y)
      const d = Math.hypot(s.x - mx, s.y - my)
      if (d < bestD) {
        bestD = d
        best = u
      }
    }
    onChange(insertPoint(path, index, best), true)
    setPicked(index + 1)
  }

  /* Drawing helpers. */

  const shown = drawing ? draft : path
  const d = (() => {
    if (!shown.length) return ''
    const s0 = toScreen(shown[0].x, shown[0].y)
    let out = `M${s0.x} ${s0.y}`
    const n = drawing ? shown.length - 1 : shown.length
    for (let i = 0; i < n; i++) {
      const a = shown[i]
      const b = shown[(i + 1) % shown.length]
      const c1 = toScreen(a.x + a.outX, a.y + a.outY)
      const c2 = toScreen(b.x + b.inX, b.y + b.inY)
      const e = toScreen(b.x, b.y)
      out += ` C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${e.x} ${e.y}`
    }
    return drawing ? out : `${out} Z`
  })()
  const segment = (i: number) => {
    const a = path[i]
    const b = path[(i + 1) % path.length]
    const s = toScreen(a.x, a.y)
    const c1 = toScreen(a.x + a.outX, a.y + a.outY)
    const c2 = toScreen(b.x + b.inX, b.y + b.inY)
    const e = toScreen(b.x, b.y)
    return `M${s.x} ${s.y} C${c1.x} ${c1.y} ${c2.x} ${c2.y} ${e.x} ${e.y}`
  }
  const last = draft[draft.length - 1]
  const rubber = drawing && last && hover ? { a: toScreen(last.x, last.y), b: hover } : null
  const nearFirst =
    drawing &&
    draft.length >= 3 &&
    hover !== null &&
    (() => {
      const s = toScreen(draft[0].x, draft[0].y)
      return Math.hypot(hover.x - s.x, hover.y - s.y) < CLOSE_PX
    })()

  return (
    <svg
      role="application"
      aria-label={
        drawing
          ? 'Pen mask: click to place points, drag for curves, click the first point or press Enter to close'
          : 'Pen mask: drag points, handles or the outline; click a line to add a point'
      }
      className="absolute inset-0 touch-none overflow-visible"
      style={{
        pointerEvents: drawing ? 'auto' : 'none',
        cursor: drawing ? 'crosshair' : undefined,
      }}
      width={width}
      height={height}
      onPointerDown={drawing ? place : undefined}
      onPointerMove={(e) => {
        if (!drawing) return
        const rect = e.currentTarget.getBoundingClientRect()
        setHover({ x: e.clientX - rect.left, y: e.clientY - rect.top })
      }}
      onPointerLeave={() => setHover(null)}
    >
      {drawing && (
        <rect
          x={0}
          y={0}
          width={width}
          height={height}
          fill="transparent"
          className="pointer-events-auto"
        />
      )}
      {d && (
        <path
          d={d}
          fill={drawing ? 'rgb(217 70 239 / 0.12)' : 'rgb(217 70 239 / 0.08)'}
          stroke="rgb(217 70 239)"
          strokeWidth={1.5}
          className={drawing ? 'pointer-events-none' : 'pointer-events-auto cursor-move'}
          style={{ filter: 'drop-shadow(0 0 1px rgb(0 0 0 / 0.6))' }}
          onPointerDown={drawing ? undefined : dragAll}
        />
      )}
      {rubber && (
        <line
          x1={rubber.a.x}
          y1={rubber.a.y}
          x2={rubber.b.x}
          y2={rubber.b.y}
          stroke="rgb(217 70 239)"
          strokeWidth={1.2}
          strokeDasharray="4 3"
          className="pointer-events-none"
        />
      )}
      {!drawing &&
        path.map((_, i) => (
          <path
            // biome-ignore lint/suspicious/noArrayIndexKey: segments are identified by position
            key={`seg-${i}`}
            d={segment(i)}
            fill="none"
            stroke="transparent"
            strokeWidth={10}
            className="pointer-events-auto cursor-copy"
            onPointerDown={(e) => addOnSegment(e, i)}
          >
            <title>Click to add a point</title>
          </path>
        ))}
      {/* Handles of the picked point (or of the point being placed). */}
      {(drawing
        ? last
          ? [draft.length - 1]
          : []
        : picked !== null && path[picked]
          ? [picked]
          : []
      ).map((i) => {
        const p = shown[i]
        const at = toScreen(p.x, p.y)
        return (['in', 'out'] as const).map((side) => {
          const [hx, hy] = side === 'in' ? [p.inX, p.inY] : [p.outX, p.outY]
          if (hx === 0 && hy === 0) return null
          const h = toScreen(p.x + hx, p.y + hy)
          return (
            <g key={`${i}-${side}`}>
              <line
                x1={at.x}
                y1={at.y}
                x2={h.x}
                y2={h.y}
                stroke="rgb(217 70 239)"
                strokeWidth={1}
                className="pointer-events-none"
              />
              <circle
                cx={h.x}
                cy={h.y}
                r={4.5}
                fill="white"
                stroke="rgb(217 70 239)"
                strokeWidth={1.5}
                className={drawing ? 'pointer-events-none' : 'pointer-events-auto cursor-grab'}
                onPointerDown={drawing ? undefined : (e) => dragHandle(e, i, side)}
              >
                <title>Drag to curve (Alt moves this side only)</title>
              </circle>
            </g>
          )
        })
      })}
      {shown.map((p, i) => {
        const s = toScreen(p.x, p.y)
        const first = drawing && i === 0 && draft.length >= 3
        const sharp = p.inX === 0 && p.inY === 0 && p.outX === 0 && p.outY === 0
        return (
          // biome-ignore lint/a11y/noStaticElementInteractions: pointer editing of the outline; the keys work too
          <rect
            // biome-ignore lint/suspicious/noArrayIndexKey: points are identified by position
            key={`pt-${i}`}
            x={s.x - 5}
            y={s.y - 5}
            width={10}
            height={10}
            rx={sharp ? 1.5 : 5}
            fill={picked === i && !drawing ? 'rgb(217 70 239)' : 'white'}
            stroke="rgb(217 70 239)"
            strokeWidth={first && nearFirst ? 3 : 1.5}
            className={drawing ? 'pointer-events-none' : 'pointer-events-auto cursor-move'}
            onPointerDown={drawing ? undefined : (e) => dragPoint(e, i)}
            onDoubleClick={drawing ? undefined : () => onChange(toggleSmooth(path, i), true)}
          >
            <title>
              {drawing
                ? i === 0
                  ? 'Click here to close the outline'
                  : 'Point'
                : 'Drag to move · double click for a curve or a corner · Delete removes it'}
            </title>
          </rect>
        )
      })}
      {(drawing || invert) && (
        <foreignObject
          x={8}
          y={8}
          width={Math.max(0, width - 16)}
          height={28}
          className="pointer-events-none"
        >
          <p className="mx-auto w-fit max-w-full truncate rounded-full bg-black/70 px-3 py-1 text-[11px] font-medium text-white">
            {drawing
              ? draft.length < 3
                ? 'Pen: click to place points, drag for a curve'
                : 'Click the first point or press Enter to close'
              : 'Inverted: the outline hides'}
          </p>
        </foreignObject>
      )}
    </svg>
  )
}
