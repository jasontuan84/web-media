import { useRef } from 'react'
import { cn } from '@/lib/cn'
import { normalizeAngle, SNAP_ANGLES, viewOf } from './spec'

interface Props {
  angle: number
  onChange: (angle: number) => void
  disabled?: boolean
}

const SIZE = 300
const CENTER = SIZE / 2
/** The ring the camera travels on, and where the quick labels sit. */
const RING = 110
const LABELS = 142

const LABEL: Record<number, string> = {
  0: 'Front',
  45: '¾',
  90: 'Profile',
  135: '¾ back',
  180: 'Back',
  [-45]: '¾',
  [-90]: 'Profile',
  [-135]: '¾ back',
}

/**
 * Where the camera stands for a turn: the person is seen from above facing
 * the bottom of the dial, so a camera to their side sees them in profile.
 * A positive turn (facing the picture's right) puts the camera on the left.
 */
function cameraAt(angle: number, radius: number) {
  const r = (-angle * Math.PI) / 180
  return { x: CENTER + radius * Math.sin(r), y: CENTER + radius * Math.cos(r) }
}

/** Drag the camera around the person, seen from above; it stops on front, ¾, profile and back. */
export function ViewDial({ angle, onChange, disabled }: Props) {
  const dial = useRef<HTMLDivElement>(null)
  const dragging = useRef(false)
  const view = viewOf(angle)

  function aim(clientX: number, clientY: number) {
    const box = dial.current?.getBoundingClientRect()
    if (!box) return
    const dx = clientX - (box.left + box.width / 2)
    const dy = clientY - (box.top + box.height / 2)
    if (Math.hypot(dx, dy) < box.width * 0.08) return
    // Only the eight marks: the models tell front, ¾, profile and back apart, not 30° from 45°.
    const next = normalizeAngle(Math.round((-Math.atan2(dx, dy) * 180) / Math.PI / 45) * 45)
    if (next !== angle) onChange(next)
  }

  return (
    <div className={cn('relative shrink-0', disabled && 'pointer-events-none opacity-45')}>
      <div className="relative" style={{ width: SIZE, height: SIZE + 16 }}>
        <div
          ref={dial}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label="Camera angle"
          aria-valuemin={-180}
          aria-valuemax={180}
          aria-valuenow={angle}
          aria-valuetext={view.name}
          aria-disabled={disabled}
          onPointerDown={(event) => {
            if (event.button !== 0) return
            event.currentTarget.setPointerCapture(event.pointerId)
            dragging.current = true
            aim(event.clientX, event.clientY)
          }}
          onPointerMove={(event) => dragging.current && aim(event.clientX, event.clientY)}
          onPointerUp={() => {
            dragging.current = false
          }}
          onPointerCancel={() => {
            dragging.current = false
          }}
          onKeyDown={(event) => {
            const step = 45
            const keys: Record<string, number> = {
              ArrowRight: -step,
              ArrowUp: -step,
              ArrowLeft: step,
              ArrowDown: step,
            }
            if (event.key === 'Home') onChange(0)
            else if (event.key === 'End') onChange(180)
            else if (event.key in keys) onChange(normalizeAngle(angle + keys[event.key]))
            else return
            event.preventDefault()
          }}
          className="absolute cursor-grab touch-none rounded-full border border-zinc-300 bg-[radial-gradient(circle,rgb(168_85_247/0.1)_0_36%,transparent_37%)] outline-none select-none focus-visible:ring-4 focus-visible:ring-purple-500/30 active:cursor-grabbing dark:border-white/15"
          style={{
            left: CENTER - RING - 12,
            top: CENTER - RING - 12,
            width: (RING + 12) * 2,
            height: (RING + 12) * 2,
          }}
        >
          <svg
            width={(RING + 12) * 2}
            height={(RING + 12) * 2}
            viewBox={`${CENTER - RING - 12} ${CENTER - RING - 12} ${(RING + 12) * 2} ${(RING + 12) * 2}`}
            fill="none"
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            {SNAP_ANGLES.map((a) => {
              const p = cameraAt(a, RING)
              return (
                <circle
                  key={a}
                  cx={p.x}
                  cy={p.y}
                  r={3.5}
                  className={
                    a === angle ? 'fill-fuchsia-400' : 'fill-zinc-400/60 dark:fill-white/30'
                  }
                />
              )
            })}
            {/* What the camera sees: a cone from the lens to the person. */}
            <g transform={`rotate(${angle} ${CENTER} ${CENTER})`}>
              <path
                d={`M${CENTER} ${CENTER + RING - 14}L${CENTER - 36} ${CENTER}A36 36 0 0 1 ${CENTER + 36} ${CENTER}Z`}
                className="fill-fuchsia-400/15"
              />
              <path
                d={`M${CENTER} ${CENTER + RING - 14}L${CENTER - 36} ${CENTER}M${CENTER} ${CENTER + RING - 14}L${CENTER + 36} ${CENTER}`}
                strokeDasharray="3 3"
                className="stroke-fuchsia-400/60"
              />
            </g>
            {/* The person from above, always facing the bottom: shoulders, head, nose arrow. */}
            <ellipse
              cx={CENTER}
              cy={CENTER}
              rx={30}
              ry={13}
              className="fill-purple-200 stroke-purple-400 dark:fill-purple-950 dark:stroke-purple-300"
              strokeWidth={1.5}
            />
            <circle
              cx={CENTER}
              cy={CENTER}
              r={13}
              className="fill-purple-100 stroke-purple-400 dark:fill-purple-900 dark:stroke-purple-300"
              strokeWidth={2}
            />
            <path
              d={`M${CENTER - 6} ${CENTER + 11}l6 7 6-7`}
              strokeWidth={2.4}
              strokeLinecap="round"
              strokeLinejoin="round"
              className="stroke-fuchsia-500"
            />
            {/* The camera, lens toward the person. */}
            <g transform={`rotate(${angle} ${CENTER} ${CENTER})`}>
              <rect
                x={CENTER - 16}
                y={CENTER + RING - 12}
                width={32}
                height={20}
                rx={4}
                className="fill-violet-500 stroke-white"
                strokeWidth={1.2}
              />
              <path
                d={`M${CENTER - 7} ${CENTER + RING - 12}l3-5h8l3 5`}
                className="fill-fuchsia-500 stroke-white"
                strokeWidth={1.2}
                strokeLinejoin="round"
              />
              <circle
                cx={CENTER}
                cy={CENTER + RING - 2}
                r={5.5}
                className="fill-zinc-900 stroke-white"
                strokeWidth={1.4}
              />
            </g>
          </svg>
        </div>
        {SNAP_ANGLES.map((a) => {
          const p = cameraAt(a, LABELS)
          const on = normalizeAngle(a) === angle
          return (
            <button
              key={a}
              type="button"
              tabIndex={-1}
              onClick={() => onChange(normalizeAngle(a))}
              className={cn(
                'absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap transition',
                on
                  ? 'bg-purple-600 text-white'
                  : 'bg-zinc-900/5 text-zinc-600 hover:bg-purple-500/15 dark:bg-white/5 dark:text-zinc-300',
              )}
              style={{ left: p.x, top: p.y }}
            >
              {LABEL[a]}
            </button>
          )
        })}
      </div>
    </div>
  )
}
