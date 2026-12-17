import type { PointerEvent as ReactPointerEvent } from 'react'
import { cn } from '@/lib/cn'
import type { ShapeMask } from './mask'
import type { Box } from './transform'

interface Props {
  /** The clip's box in frame pixels. */
  box: Box
  /** Display pixels per frame pixel. */
  scale: number
  shape: ShapeMask
  invert: boolean
  /** Frame point under a pointer event. */
  framePoint: (e: { clientX: number; clientY: number }) => { x: number; y: number }
  /** Live while dragging; `done` once the pointer is released. */
  onChange: (shape: ShapeMask, done: boolean) => void
  onInvert: () => void
}

type Grip = 'move' | 'corner' | 'edge' | 'rotate' | 'feather'

const rotate = (x: number, y: number, a: number) => ({
  x: x * Math.cos(a) - y * Math.sin(a),
  y: x * Math.sin(a) + y * Math.cos(a),
})

/** Geometry of a shape mask in frame pixels: center, half size, angle, feather radius. */
export function maskGeometry(box: Box, s: ShapeMask) {
  const c = rotate(s.x * box.width, s.y * box.height, box.angle)
  const band = s.shape === 'line' || s.shape === 'mirror'
  const reach = Math.max(box.width, box.height)
  const hw = band ? reach : (s.width * box.width) / 2
  const hh = s.shape === 'line' ? 0 : (s.height * box.height) / 2
  const r =
    s.shape === 'line' ? reach * 0.25 : s.shape === 'mirror' ? Math.max(hh, 0.5) : Math.min(hw, hh)
  return {
    cx: box.cx + c.x,
    cy: box.cy + c.y,
    hw,
    hh,
    angle: box.angle + (s.rotation * Math.PI) / 180,
    r,
    band,
  }
}

/**
 * The shape mask's outline on the preview, in magenta so it never looks
 * like the clip's own box: drag inside to move, corners to size, the top
 * handle to turn, the ring to soften the edge; double click inverts.
 */
export function MaskOverlay({ box, scale, shape, invert, framePoint, onChange, onInvert }: Props) {
  const g = maskGeometry(box, shape)
  const featherAlongY = g.band

  function grab(event: ReactPointerEvent<HTMLElement>, grip: Grip) {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const target = event.currentTarget
    target.setPointerCapture(event.pointerId)
    const start = framePoint(event)
    const s0 = shape
    const g0 = g
    let last = s0
    const toLocal = (p: { x: number; y: number }) => rotate(p.x - g0.cx, p.y - g0.cy, -g0.angle)
    const move = (e: PointerEvent) => {
      const at = framePoint(e)
      let next = s0
      if (grip === 'move') {
        // Back into the clip's box: unrotated, as a share of its size.
        const d = rotate(at.x - start.x, at.y - start.y, -box.angle)
        let x = s0.x + d.x / box.width
        let y = s0.y + d.y / box.height
        const near = 6 / scale
        if (!e.altKey && Math.abs(x * box.width) < near) x = 0
        if (!e.altKey && Math.abs(y * box.height) < near) y = 0
        next = { ...s0, x, y }
      } else if (grip === 'corner' || grip === 'edge') {
        const l = toLocal(at)
        let width = grip === 'edge' ? s0.width : (2 * Math.abs(l.x)) / box.width
        let height = (2 * Math.abs(l.y)) / box.height
        if (e.shiftKey && grip === 'corner' && s0.width > 0 && s0.height > 0) {
          // Keep the ratio: follow the larger change.
          const k = Math.max(width / s0.width, height / s0.height)
          width = s0.width * k
          height = s0.height * k
        }
        next = { ...s0, width: Math.max(0.02, width), height: Math.max(0.02, height) }
      } else if (grip === 'rotate') {
        let deg = ((Math.atan2(at.y - g0.cy, at.x - g0.cx) - box.angle) * 180) / Math.PI + 90
        if (e.shiftKey) deg = Math.round(deg / 15) * 15
        next = { ...s0, rotation: ((((deg + 180) % 360) + 360) % 360) - 180 }
      } else {
        const l = toLocal(at)
        const along = featherAlongY ? Math.abs(l.y) - g0.hh : Math.abs(l.x) - g0.hw
        const ring = 14 / scale
        next = { ...s0, feather: Math.min(1, Math.max(0, (along - ring) / Math.max(1, g0.r))) }
      }
      last = next
      onChange(next, false)
    }
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
      onChange(last, true)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  const w = g.hw * 2 * scale
  const h = Math.max(g.hh * 2 * scale, 2)
  const featherPx = shape.feather * g.r * scale + 14
  const round =
    shape.shape === 'ellipse'
      ? '50%'
      : shape.shape === 'rounded'
        ? `${shape.roundness * Math.min(w, h) * 0.5}px`
        : undefined
  const corners = !g.band
  const handle =
    'absolute size-3 rounded-sm border-[1.5px] border-fuchsia-500 bg-white shadow touch-none'

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: pointer editing of the mask; every value is also a slider in the Mask tab
    <div
      className="absolute cursor-move touch-none"
      title="Drag to move the mask · double click to invert"
      style={{
        left: g.cx * scale - w / 2,
        top: g.cy * scale - h / 2,
        width: w,
        height: h,
        transform: `rotate(${g.angle}rad)`,
      }}
      onPointerDown={(e) => grab(e, 'move')}
      onDoubleClick={onInvert}
    >
      <span
        className={cn(
          'pointer-events-none absolute -inset-px border-[1.5px] border-dashed border-fuchsia-500',
          shape.shape === 'line' &&
            'inset-x-0 top-1/2 h-0 border-t-[1.5px] border-r-0 border-b-0 border-l-0',
        )}
        style={{ borderRadius: round }}
      />
      {(shape.shape === 'heart' || shape.shape === 'star' || shape.shape === 'polygon') && (
        <span className="pointer-events-none absolute inset-0 rounded-sm border border-fuchsia-500/30" />
      )}
      {invert && (
        <span className="pointer-events-none absolute top-1 left-1 rounded bg-fuchsia-600 px-1 text-[9px] font-bold text-white">
          Inverted
        </span>
      )}
      {corners &&
        (
          [
            '-left-1.5 -top-1.5 cursor-nwse-resize',
            '-right-1.5 -top-1.5 cursor-nesw-resize',
            '-right-1.5 -bottom-1.5 cursor-nwse-resize',
            '-left-1.5 -bottom-1.5 cursor-nesw-resize',
          ] as const
        ).map((pos) => (
          <span key={pos} className={cn(handle, pos)} onPointerDown={(e) => grab(e, 'corner')} />
        ))}
      {shape.shape === 'mirror' &&
        (['-top-1.5', '-bottom-1.5'] as const).map((pos) => (
          <span
            key={pos}
            className={cn(handle, pos, 'left-1/2 -translate-x-1/2 cursor-ns-resize')}
            onPointerDown={(e) => grab(e, 'edge')}
          />
        ))}
      <span
        className="pointer-events-none absolute left-1/2 h-5 w-px bg-fuchsia-500"
        style={{ top: -24 }}
      />
      <span
        title="Turn (Shift snaps to 15°)"
        className="absolute left-1/2 size-3.5 -translate-x-1/2 cursor-grab touch-none rounded-full border-[1.5px] border-fuchsia-500 bg-white"
        style={{ top: -32 }}
        onPointerDown={(e) => grab(e, 'rotate')}
      />
      <span
        title="Drag to soften the edge"
        className="absolute size-4 cursor-ew-resize touch-none rounded-full border-2 border-fuchsia-500 bg-fuchsia-500/25 ring-2 ring-white/70"
        style={
          featherAlongY
            ? {
                left: '50%',
                top: h + featherPx,
                transform: 'translate(-50%, -50%)',
                cursor: 'ns-resize',
              }
            : { left: w + featherPx, top: '50%', transform: 'translate(-50%, -50%)' }
        }
        onPointerDown={(e) => grab(e, 'feather')}
      />
    </div>
  )
}
