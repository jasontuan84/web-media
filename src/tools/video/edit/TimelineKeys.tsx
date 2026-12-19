import { useState } from 'react'
import { cn } from '@/lib/cn'
import {
  contentEnd,
  contentTime,
  KEY_EPS,
  keyTimes,
  moveKeys,
  removeKeysAt,
  timelineTime,
} from './keyframes'
import type { VClip } from './project'

const SNAP_PX = 6

/**
 * The keyframes of the selected clip, as diamonds along its bottom edge:
 * click one to go to it, drag to retime (it snaps to the playhead),
 * Alt+click to delete.
 */
export function TimelineKeys({
  clip,
  pps,
  height,
  time,
  onSeek,
  onChange,
}: {
  clip: VClip
  pps: number
  /** Row height, in pixels. */
  height: number
  /** The playhead, in timeline seconds. */
  time: number
  onSeek: (seconds: number) => void
  onChange: (update: (clip: VClip) => VClip) => void
}) {
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const times = keyTimes(clip).filter(
    (ct) => ct >= clip.offset - KEY_EPS && ct <= contentEnd(clip) + KEY_EPS,
  )
  return (
    <>
      {times.map((ct) => {
        const at = drag && Math.abs(drag.from - ct) < KEY_EPS ? drag.to : ct
        const t = timelineTime(clip, at)
        const here = Math.abs(t - time) < 1e-3
        return (
          <button
            key={ct}
            type="button"
            aria-label={`Keyframe at ${t.toFixed(2)}s`}
            title="Keyframe: click to go to it, drag to move, Alt+click to delete"
            className="absolute z-[16] grid size-4 -translate-x-1/2 cursor-ew-resize touch-none place-items-center"
            style={{ left: t * pps, top: height - 17 }}
            onPointerDown={(e) => {
              if (e.button !== 0) return
              e.stopPropagation()
              e.preventDefault()
              if (e.altKey) {
                onChange((c) => removeKeysAt(c, ct))
                return
              }
              const target = e.currentTarget
              target.setPointerCapture(e.pointerId)
              const x0 = e.clientX
              const playhead = contentTime(clip, time)
              let to = ct
              let moved = false
              const move = (ev: PointerEvent) => {
                const dx = ev.clientX - x0
                if (!moved && Math.abs(dx) < 3) return
                moved = true
                to = ct + (dx / pps) * (clip.speed ?? 1)
                if (!ev.altKey && (Math.abs(to - playhead) * pps) / (clip.speed ?? 1) < SNAP_PX)
                  to = playhead
                to = Math.min(contentEnd(clip), Math.max(clip.offset, to))
                setDrag({ from: ct, to })
              }
              const up = () => {
                target.removeEventListener('pointermove', move)
                target.removeEventListener('pointerup', up)
                target.removeEventListener('pointercancel', up)
                setDrag(null)
                if (moved) onChange((c) => moveKeys(c, ct, to))
                else onSeek(timelineTime(clip, ct))
              }
              target.addEventListener('pointermove', move)
              target.addEventListener('pointerup', up)
              target.addEventListener('pointercancel', up)
            }}
          >
            <span
              className={cn(
                'block size-2.5 rotate-45 rounded-[2px] border-[1.5px] shadow-[0_0_0_1px_rgb(0_0_0/0.35)] transition',
                here ? 'scale-125 border-white bg-white' : 'border-white bg-purple-500',
              )}
            />
          </button>
        )
      })}
    </>
  )
}
