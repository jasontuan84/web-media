import { useRef } from 'react'
import { cn } from '@/lib/cn'
import {
  type CameraSettings,
  HEIGHT_MARKS,
  HEIGHT_MAX,
  heightName,
  PAN_MAX,
  panLabel,
  snapAim,
  snapHeight,
  TILT_MAX,
  tiltLabel,
} from './camera'

interface Props {
  camera: CameraSettings
  onChange: (change: Partial<CameraSettings>) => void
  disabled?: boolean
}

/** The side view, in its own units: a person of about 175 cm beside a pole. */
const W = 280
const H = 300
const GROUND = 282
const SCALE = 1.15
const POLE = 204
const SIGHT = 120

const yOf = (cm: number) => GROUND - cm * SCALE

/**
 * Camera height and aim, seen from the side: drag the camera up or down the
 * marked pole, drag the pink handle (or anywhere left of the pole) to tilt.
 * Below it, a viewfinder pad aims sideways and up or down at once.
 */
export function CameraRig({ camera, onChange, disabled }: Props) {
  const drag = useRef<'height' | 'tilt' | 'pad' | null>(null)
  const { height, tilt, pan } = camera
  const camY = yOf(height)
  const rad = (tilt * Math.PI) / 180
  const hx = POLE - SIGHT * Math.cos(rad)
  const hy = camY - SIGHT * Math.sin(rad)
  const ray = (deg: number, length: number) => {
    const r = (deg * Math.PI) / 180
    return `${(POLE - length * Math.cos(r)).toFixed(1)} ${(camY - length * Math.sin(r)).toFixed(1)}`
  }
  const nearest = heightName(height)

  function local(event: React.PointerEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - box.left) * W) / box.width,
      y: ((event.clientY - box.top) * H) / box.height,
    }
  }

  function applyRig(event: React.PointerEvent<HTMLElement>) {
    const p = local(event)
    if (drag.current === 'height') {
      const next = snapHeight((GROUND - p.y) / SCALE)
      if (next !== height) onChange({ height: next })
    } else if (drag.current === 'tilt') {
      const deg = (Math.atan2(camY - p.y, Math.max(8, POLE - p.x)) * 180) / Math.PI
      const next = snapAim(deg, TILT_MAX)
      if (next !== tilt) onChange({ tilt: next })
    }
  }

  function applyPad(event: React.PointerEvent<HTMLElement>) {
    const box = event.currentTarget.getBoundingClientRect()
    const fx = (event.clientX - box.left) / box.width
    const fy = (event.clientY - box.top) / box.height
    const nextPan = snapAim(((fx - 0.5) / 0.44) * PAN_MAX, PAN_MAX)
    const nextTilt = snapAim(((0.5 - fy) / 0.4) * TILT_MAX, TILT_MAX)
    if (nextPan !== pan || nextTilt !== tilt) onChange({ pan: nextPan, tilt: nextTilt })
  }

  const ticks = []
  for (let cm = 0; cm <= HEIGHT_MAX; cm += 10) ticks.push(cm)

  return (
    <div className={cn('space-y-3', disabled && 'pointer-events-none opacity-50')}>
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label="Camera height. Up and down arrows move the camera; with Shift they tilt it."
        aria-valuemin={0}
        aria-valuemax={HEIGHT_MAX}
        aria-valuenow={height}
        aria-valuetext={`${nearest} height, ${height} cm, ${tiltLabel(tilt)}`}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const p = local(event)
          const onHandle = Math.hypot(p.x - hx, p.y - hy) < 16
          drag.current = !onHandle && Math.abs(p.x - POLE) < 26 ? 'height' : 'tilt'
          applyRig(event)
        }}
        onPointerMove={(event) => {
          if (drag.current === 'height' || drag.current === 'tilt') applyRig(event)
        }}
        onPointerUp={() => {
          drag.current = null
        }}
        onPointerCancel={() => {
          drag.current = null
        }}
        onKeyDown={(event) => {
          const step = { ArrowUp: 5, ArrowDown: -5 }[event.key]
          if (step === undefined) return
          event.preventDefault()
          if (event.shiftKey) onChange({ tilt: snapAim(tilt + step, TILT_MAX) })
          else onChange({ height: Math.max(0, Math.min(HEIGHT_MAX, height + step)) })
        }}
        className="dark:bg-night-950 relative w-full cursor-crosshair touch-none overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 outline-none select-none focus-visible:ring-4 focus-visible:ring-purple-500/30 dark:border-white/10"
        style={{ aspectRatio: `${W} / ${H}` }}
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="pointer-events-none absolute inset-0 size-full"
          aria-hidden="true"
        >
          <rect
            x={0}
            y={GROUND}
            width={W}
            height={H - GROUND}
            className="dark:fill-night-800 fill-zinc-200"
          />
          <line
            x1={0}
            y1={GROUND}
            x2={W}
            y2={GROUND}
            className="stroke-zinc-300 dark:stroke-purple-300/30"
          />
          {/* Camera height, carried across to the person. */}
          <line
            x1={20}
            y1={camY}
            x2={POLE - 14}
            y2={camY}
            strokeDasharray="2 4"
            className="stroke-purple-400/40"
          />
          {/* The mannequin in profile, facing the camera. */}
          <g className="fill-zinc-400 dark:fill-zinc-500">
            <rect
              x={61}
              y={172}
              width={12}
              height={104}
              rx={6}
              className="fill-zinc-500 dark:fill-zinc-600"
            />
            <rect x={58} y={110} width={27} height={70} rx={12} />
            <rect x={70} y={172} width={12} height={104} rx={6} />
            <rect x={66} y={272} width={26} height={9} rx={4} />
            <rect x={67} y={102} width={9} height={12} rx={3} />
            <ellipse cx={72} cy={92} rx={11} ry={13} />
            <path d="M82 90 l4 4 -4 2 z" />
            <rect
              x={68}
              y={114}
              width={10}
              height={72}
              rx={5}
              className="fill-zinc-300 dark:fill-zinc-400"
            />
          </g>
          {/* What the camera sees, and where it points. */}
          <path
            d={`M ${POLE} ${camY} L ${ray(tilt + 14, 180)} L ${ray(tilt - 14, 180)} Z`}
            className="fill-fuchsia-400/15"
          />
          <line
            x1={POLE}
            y1={camY}
            x2={hx}
            y2={hy}
            strokeWidth={1.5}
            strokeDasharray="4 3"
            className="stroke-fuchsia-500"
          />
          {/* The pole and its marks. */}
          <rect
            x={POLE - 2}
            y={yOf(HEIGHT_MAX)}
            width={4}
            height={HEIGHT_MAX * SCALE}
            rx={2}
            className="fill-purple-300 dark:fill-purple-900"
          />
          <rect
            x={POLE - 14}
            y={GROUND - 4}
            width={28}
            height={5}
            rx={2}
            className="fill-purple-300 dark:fill-purple-900"
          />
          {ticks.map((cm) => {
            const major = HEIGHT_MARKS.some(([m]) => m === cm)
            return (
              <line
                key={cm}
                x1={major ? POLE - 8 : POLE - 4}
                x2={POLE + 8}
                y1={yOf(cm)}
                y2={yOf(cm)}
                className={
                  major
                    ? 'stroke-zinc-500 dark:stroke-zinc-300'
                    : 'stroke-zinc-300 dark:stroke-white/20'
                }
              />
            )
          })}
          {HEIGHT_MARKS.map(([cm, label]) => (
            <text
              key={label}
              x={POLE + 13}
              y={yOf(cm) + 3.5}
              fontSize={10}
              className={cn(
                label === nearest
                  ? 'fill-fuchsia-600 font-bold dark:fill-fuchsia-300'
                  : 'fill-zinc-500 dark:fill-zinc-400',
              )}
            >
              {label}
            </text>
          ))}
          {/* The camera, lens toward the person, turned by the tilt. */}
          <g transform={`rotate(${tilt} ${POLE} ${camY})`}>
            <rect
              x={POLE - 20}
              y={camY - 5}
              width={10}
              height={10}
              rx={2}
              className="fill-fuchsia-500 stroke-white"
            />
            <rect
              x={POLE - 12}
              y={camY - 9}
              width={24}
              height={18}
              rx={4}
              className="fill-violet-500 stroke-white"
              strokeWidth={1.2}
            />
          </g>
          <circle
            cx={hx}
            cy={hy}
            r={7}
            strokeWidth={2}
            className="dark:fill-night-900 fill-white stroke-fuchsia-500"
          />
          <circle cx={hx} cy={hy} r={2.5} className="fill-fuchsia-500" />
        </svg>
      </div>
      <div className="flex justify-between gap-2 text-xs font-semibold">
        <span>
          {nearest} height · {height} cm
        </span>
        <span className="text-fuchsia-600 dark:text-fuchsia-300">{tiltLabel(tilt)}</span>
      </div>
      <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        Drag the camera up or down the pole. Drag the pink handle, or anywhere left of the pole, to
        tilt.
      </p>

      <div>
        <p className="mb-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
          Aim: sideways and up or down
        </p>
        <div
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label="Aim. Left and right arrows pan, up and down arrows tilt."
          aria-valuemin={-PAN_MAX}
          aria-valuemax={PAN_MAX}
          aria-valuenow={pan}
          aria-valuetext={`${panLabel(pan)}, ${tiltLabel(tilt)}`}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.currentTarget.setPointerCapture(event.pointerId)
            drag.current = 'pad'
            applyPad(event)
          }}
          onPointerMove={(event) => {
            if (drag.current === 'pad') applyPad(event)
          }}
          onPointerUp={() => {
            drag.current = null
          }}
          onPointerCancel={() => {
            drag.current = null
          }}
          onKeyDown={(event) => {
            const move = {
              ArrowLeft: ['pan', -5],
              ArrowRight: ['pan', 5],
              ArrowUp: ['tilt', 5],
              ArrowDown: ['tilt', -5],
            }[event.key] as ['pan' | 'tilt', number] | undefined
            if (!move) return
            event.preventDefault()
            const [field, step] = move
            onChange({
              [field]: snapAim(camera[field] + step, field === 'pan' ? PAN_MAX : TILT_MAX),
            })
          }}
          className="dark:bg-night-950 relative h-28 cursor-crosshair touch-none overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 outline-none select-none focus-visible:ring-4 focus-visible:ring-purple-500/30 dark:border-white/10"
        >
          <span className="absolute inset-y-0 left-1/3 border-l border-zinc-200 dark:border-white/5" />
          <span className="absolute inset-y-0 left-2/3 border-l border-zinc-200 dark:border-white/5" />
          <span className="absolute inset-x-0 top-1/3 border-t border-zinc-200 dark:border-white/5" />
          <span className="absolute inset-x-0 top-2/3 border-t border-zinc-200 dark:border-white/5" />
          <span className="absolute top-1/2 left-1/2 size-3.5 -translate-1/2 rounded-full border border-purple-400/50" />
          <span className="absolute top-1 left-1/2 -translate-x-1/2 text-[10px] text-zinc-500 dark:text-zinc-400">
            up
          </span>
          <span className="absolute bottom-1 left-1/2 -translate-x-1/2 text-[10px] text-zinc-500 dark:text-zinc-400">
            down
          </span>
          <span className="absolute top-1/2 left-1.5 -translate-y-1/2 text-[10px] text-zinc-500 dark:text-zinc-400">
            left
          </span>
          <span className="absolute top-1/2 right-1.5 -translate-y-1/2 text-[10px] text-zinc-500 dark:text-zinc-400">
            right
          </span>
          <span
            className="absolute size-4 -translate-1/2 rounded-full bg-fuchsia-500 shadow-[0_0_0_4px_rgb(217_70_239/0.25)]"
            style={{
              left: `${50 + (pan / PAN_MAX) * 44}%`,
              top: `${50 - (tilt / TILT_MAX) * 40}%`,
            }}
          />
        </div>
        <p className="mt-1.5 text-xs font-semibold">
          {panLabel(pan)} · {tiltLabel(tilt).toLowerCase()}
        </p>
      </div>
    </div>
  )
}
