import { memo, type PointerEvent, useLayoutEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { formatTime } from '../split/split'
import { drawWave } from './drawWave'
import { type Clip, toDb } from './project'

export type ClipGrip = 'body' | 'start' | 'end' | 'fadeIn' | 'fadeOut'

interface Props {
  clip: Clip
  color: string
  selected: boolean
  /** Its track is muted or silenced by a solo. */
  dimmed: boolean
  pps: number
  /** On-screen part of the lane, in lane pixels. */
  viewLeft: number
  viewWidth: number
  height: number
  peaks: Float32Array | undefined
  onGrip: (event: PointerEvent<HTMLElement>, clip: Clip, grip: ClipGrip) => void
}

const HEADER = 18
/** Extra pixels drawn beyond each side of the view, so small scrolls need no redraw. */
const OVERDRAW = 200

/**
 * One clip on the timeline: name, waveform shaped by gain and fades, trim
 * handles on both edges and fade handles on the top corners.
 */
export const ClipBlock = memo(function ClipBlock({
  clip,
  color,
  selected,
  dimmed,
  pps,
  viewLeft,
  viewWidth,
  height,
  peaks,
  onGrip,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const left = clip.start * pps
  const width = Math.max(2, clip.duration * pps)
  // Only the visible slice gets a canvas: a long clip zoomed in can be wider than any canvas allows.
  const from = Math.max(0, Math.floor((viewLeft - left - OVERDRAW) / 100) * 100)
  const to = Math.min(width, Math.ceil((viewLeft + viewWidth - left + OVERDRAW) / 100) * 100)
  const visible = to > from
  const waveHeight = height - HEADER - 4
  const waveColor = dimmed ? '#a1a1aa' : color

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !peaks || !visible) return
    drawWave(canvas, peaks, clip, pps, from, to - from, waveHeight, waveColor)
  }, [peaks, clip, pps, from, to, visible, waveHeight, waveColor])

  const fadeInPx = clip.fadeIn * pps
  const fadeOutPx = clip.fadeOut * pps
  // Keep the label on screen when the clip starts left of the view.
  const labelShift = Math.max(0, Math.min(viewLeft - left, width - 80))
  const db = toDb(clip.gain)
  const grip = (g: ClipGrip) => (e: PointerEvent<HTMLElement>) => onGrip(e, clip, g)

  return (
    <button
      type="button"
      tabIndex={-1}
      aria-pressed={selected}
      aria-label={`${clip.name}, ${formatTime(clip.start)} to ${formatTime(clip.start + clip.duration)}`}
      data-clip={clip.id}
      onPointerDown={grip('body')}
      className={cn(
        'group/clip absolute top-1.5 block cursor-grab overflow-hidden rounded-lg text-left transition-shadow active:cursor-grabbing',
        selected ? 'z-10' : 'z-0',
      )}
      style={{
        left,
        width,
        height,
        background: dimmed
          ? 'linear-gradient(to bottom, rgb(161 161 170 / 0.28), rgb(161 161 170 / 0.12))'
          : `linear-gradient(to bottom, ${color}66, ${color}26)`,
        boxShadow: selected
          ? `inset 0 0 0 2px white, 0 0 0 1px ${color}, 0 8px 28px -8px ${color}`
          : `inset 0 0 0 1px ${dimmed ? 'rgb(161 161 170 / 0.5)' : `${color}99`}`,
      }}
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-1.5 px-2 whitespace-nowrap"
        style={{ height: HEADER, background: dimmed ? 'rgb(161 161 170 / 0.35)' : `${color}cc` }}
      >
        <span
          className="flex min-w-0 items-center gap-1.5 text-[10px] font-semibold text-white"
          style={{ transform: `translateX(${labelShift}px)` }}
        >
          <span className="truncate">{clip.name}</span>
          {Math.abs(db) >= 0.05 && (
            <span className="rounded bg-black/25 px-1 font-mono text-[9px] tabular-nums">
              {Number.isFinite(db) ? `${db > 0 ? '+' : ''}${db.toFixed(1)} dB` : '−∞'}
            </span>
          )}
        </span>
      </div>

      {visible && (
        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute"
          style={{ top: HEADER + 2, left: from, width: to - from, height: waveHeight }}
        />
      )}

      {(fadeInPx > 0 || fadeOutPx > 0) && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
        >
          {fadeInPx > 0 && (
            <>
              <polygon points={`0,0 ${fadeInPx},0 0,${height}`} className="fill-black/30" />
              <line
                x1={0}
                y1={height}
                x2={fadeInPx}
                y2={0}
                stroke="white"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}
          {fadeOutPx > 0 && (
            <>
              <polygon
                points={`${width - fadeOutPx},0 ${width},0 ${width},${height}`}
                className="fill-black/30"
              />
              <line
                x1={width - fadeOutPx}
                y1={0}
                x2={width}
                y2={height}
                stroke="white"
                strokeWidth={1.5}
                vectorEffect="non-scaling-stroke"
              />
            </>
          )}
        </svg>
      )}

      {/* Trim handles: hidden until hover or selection. */}
      {(['start', 'end'] as const).map((edge) => (
        <span
          key={edge}
          aria-hidden="true"
          onPointerDown={grip(edge)}
          title={`Drag to trim the ${edge}`}
          className={cn(
            'absolute inset-y-0 z-10 w-2 cursor-ew-resize',
            edge === 'start' ? 'left-0' : 'right-0',
          )}
        >
          <span
            className={cn(
              'absolute inset-y-2 w-1 rounded-full bg-white shadow transition-opacity',
              edge === 'start' ? 'left-0.5' : 'right-0.5',
              selected ? 'opacity-90' : 'opacity-0 group-hover/clip:opacity-70',
            )}
          />
        </span>
      ))}

      {/* Fade handles on the top corners, like most DAWs. */}
      {width > 40 &&
        (['fadeIn', 'fadeOut'] as const).map((fade) => {
          const x = fade === 'fadeIn' ? fadeInPx : width - fadeOutPx
          return (
            <span
              key={fade}
              aria-hidden="true"
              onPointerDown={grip(fade)}
              title={fade === 'fadeIn' ? 'Drag to fade in' : 'Drag to fade out'}
              className={cn(
                'absolute top-0.5 z-20 grid size-4 -translate-x-1/2 cursor-ew-resize place-items-center transition-opacity',
                selected ? 'opacity-100' : 'opacity-0 group-hover/clip:opacity-100',
              )}
              style={{ left: Math.min(Math.max(x, 8), width - 8) }}
            >
              <span className="size-2.5 rounded-full border-2 border-white bg-zinc-900/60 shadow" />
            </span>
          )
        })}
    </button>
  )
})
