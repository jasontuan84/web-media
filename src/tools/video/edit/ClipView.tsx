import { Type, WandSparkles } from 'lucide-react'
import { memo, type PointerEvent, useLayoutEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { drawWave } from '../../audio/edit/drawWave'
import { formatTime } from '../../audio/split/split'
import { presetById } from './filters'
import { hasKeys } from './keyframes'
import { blendById, maskLabel } from './mask'
import type { MediaItem } from './media'
import type { VClip } from './project'

export type ClipGrip = 'body' | 'start' | 'end'

interface Props {
  clip: VClip
  color: string
  selected: boolean
  dimmed: boolean
  /** An effect being dragged would land on this clip. */
  effectDrop?: boolean
  pps: number
  /** On-screen part of the lane, in lane pixels. */
  viewLeft: number
  viewWidth: number
  height: number
  item: MediaItem | undefined
  peaks: Float32Array | undefined
  onGrip: (event: PointerEvent<HTMLElement>, clip: VClip, grip: ClipGrip) => void
}

const OVERDRAW = 200

/**
 * One clip on the timeline: a film strip for videos, the picture repeated
 * for images, the waveform for audio, with trim handles on both edges.
 */
export const ClipView = memo(function ClipView({
  clip,
  color,
  selected,
  dimmed,
  effectDrop = false,
  pps,
  viewLeft,
  viewWidth,
  height,
  item,
  peaks,
  onGrip,
}: Props) {
  const left = clip.start * pps
  const width = Math.max(2, clip.duration * pps)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The part of the clip on screen, plus a margin.
  const from = Math.max(0, viewLeft - OVERDRAW - left)
  const to = Math.min(width, viewLeft + viewWidth + OVERDRAW - left)
  const visible = to > from

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !peaks || !visible) return
    drawWave(canvas, peaks, clip, pps, from, to - from, height - 20, 'rgba(255,255,255,0.75)')
  }, [peaks, clip, pps, from, to, height, visible])

  // Film strip: tiles of the frame's shape, each showing the frame at its time.
  const tileW = item?.width ? Math.max(24, ((height - 2) * item.width) / item.height) : 48
  const tiles: { x: number; src: string }[] = []
  if (clip.kind === 'video' && item?.filmstrip.length && visible) {
    const first = Math.floor(from / tileW)
    const last = Math.ceil(to / tileW)
    for (let i = first; i < last; i++) {
      const t = clip.offset + ((i * tileW + tileW / 2) / pps) * (clip.speed ?? 1)
      const index = Math.min(
        item.filmstrip.length - 1,
        Math.max(0, Math.floor((t / item.duration) * item.filmstrip.length)),
      )
      tiles.push({ x: i * tileW, src: item.filmstrip[index] })
    }
  }
  const filter = presetById(clip.filter.preset)

  return (
    <div
      className={cn(
        'group absolute top-1 overflow-hidden rounded-lg border text-white select-none',
        selected ? 'z-10 ring-2 ring-white' : 'hover:brightness-110',
        dimmed && 'opacity-40',
        effectDrop && 'z-10 ring-2 ring-fuchsia-400 brightness-125',
      )}
      style={{
        left,
        width,
        height: height - 8,
        borderColor: color,
        background:
          clip.kind === 'audio'
            ? `${color}66`
            : clip.kind === 'effect'
              ? `repeating-linear-gradient(135deg, ${color}55 0 6px, ${color}2e 6px 12px), linear-gradient(90deg, ${color}cc, #d946efaa)`
              : clip.kind === 'text'
                ? `linear-gradient(180deg, #f59e0bdd, #ea580cdd)`
                : `${color}cc`,
      }}
    >
      {clip.kind === 'effect' && <EffectFades clip={clip} pps={pps} />}
      {clip.kind === 'text' && <TextRamps clip={clip} pps={pps} />}
      {effectDrop && (
        <span className="pointer-events-none absolute inset-0 z-20 grid place-items-center bg-fuchsia-500/35 text-[10px] font-bold">
          <span className="flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5">
            <WandSparkles className="size-3" aria-hidden="true" />
            This clip only
          </span>
        </span>
      )}
      {clip.kind === 'image' && item?.thumb && (
        <span
          aria-hidden="true"
          className="absolute inset-0 opacity-90"
          style={{
            backgroundImage: `url(${item.thumb})`,
            backgroundSize: 'auto 100%',
            backgroundRepeat: 'repeat-x',
          }}
        />
      )}
      {tiles.map((tile) => (
        <img
          key={tile.x}
          src={tile.src}
          alt=""
          draggable={false}
          className="absolute top-0 h-full object-cover opacity-90"
          style={{ left: tile.x, width: tileW - 1 }}
        />
      ))}
      {clip.kind === 'audio' && visible && (
        <canvas
          ref={canvasRef}
          className="absolute bottom-1"
          style={{ left: from, width: to - from, height: height - 20 }}
        />
      )}
      <button
        type="button"
        onPointerDown={(e) => onGrip(e, clip, 'body')}
        className="absolute inset-0 cursor-grab text-left active:cursor-grabbing"
        aria-label={`${clip.name}, ${formatTime(clip.start)} to ${formatTime(clip.start + clip.duration)}`}
        aria-pressed={selected}
      >
        <span className="absolute top-0.5 left-1.5 flex max-w-[calc(100%-12px)] items-center gap-1 truncate text-[10px] font-semibold [text-shadow:0_1px_2px_rgb(0_0_0/0.7)]">
          {clip.kind === 'effect' && (
            <WandSparkles className="size-3 shrink-0" aria-hidden="true" />
          )}
          {clip.kind === 'text' && <Type className="size-3 shrink-0" aria-hidden="true" />}
          {clip.kind === 'text' ? (clip.text?.content.split('\n')[0] ?? clip.name) : clip.name}
          {clip.kind !== 'effect' && clip.effects?.some((fx) => fx.enabled) && (
            <span
              className="rounded bg-gradient-to-r from-violet-500/80 to-fuchsia-500/80 px-1 font-medium"
              title="Clip effects"
            >
              FX {clip.effects.filter((fx) => fx.enabled).length}
            </span>
          )}
          {clip.speed && clip.speed !== 1 ? (
            <span className="rounded bg-black/45 px-1 font-mono font-medium" title="Speed">
              {clip.speed}×
            </span>
          ) : null}
          {hasKeys(clip) && (
            <span
              className="rounded bg-purple-600/80 px-1 font-medium"
              title="Animated with keyframes"
            >
              ◆
            </span>
          )}
          {clip.blend && clip.blend !== 'normal' && (
            <span className="rounded bg-black/40 px-1 font-medium" title="Blend mode">
              {blendById(clip.blend).name}
            </span>
          )}
          {maskLabel(clip) && (
            <span
              className="rounded bg-fuchsia-500/70 px-1 font-medium"
              title={clip.mask?.invert ? 'Mask (inverted)' : 'Mask'}
            >
              {maskLabel(clip)}
              {clip.mask?.invert ? ' ⁻¹' : ''}
            </span>
          )}
          {clip.filter.preset !== 'original' && (
            <span className="rounded bg-black/40 px-1 font-medium">{filter.name}</span>
          )}
          {clip.background?.mode === 'chroma' && (
            <span
              className="rounded bg-emerald-500/70 px-1 font-medium"
              title="Green screen removed"
            >
              Key
            </span>
          )}
          {clip.background?.mode === 'ai' && (
            <span
              className="rounded bg-gradient-to-r from-violet-500/80 to-fuchsia-500/80 px-1 font-medium"
              title="Background removed with AI"
            >
              AI cutout
            </span>
          )}
          {clip.detachAudio && (
            <span className="rounded bg-black/40 px-1 font-medium">no sound</span>
          )}
        </span>
      </button>
      <span
        aria-hidden="true"
        onPointerDown={(e) => onGrip(e, clip, 'start')}
        className={cn(
          'absolute inset-y-0 left-0 w-2 cursor-ew-resize rounded-l-lg',
          selected ? 'bg-white' : 'group-hover:bg-white/60',
        )}
      />
      <span
        aria-hidden="true"
        onPointerDown={(e) => onGrip(e, clip, 'end')}
        className={cn(
          'absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-lg',
          selected ? 'bg-white' : 'group-hover:bg-white/60',
        )}
      />
    </div>
  )
})

/** Ramps at the ends of an effect segment that fades in or out. */
function EffectFades({ clip, pps }: { clip: VClip; pps: number }) {
  const fx = clip.effects[0]
  if (!fx) return null
  return (
    <>
      {fx.fadeIn > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 bg-white/35 [clip-path:polygon(0_0,0_100%,100%_0)]"
          style={{ width: fx.fadeIn * pps }}
        />
      )}
      {fx.fadeOut > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 bg-white/35 [clip-path:polygon(0_0,100%_100%,100%_0)]"
          style={{ width: fx.fadeOut * pps }}
        />
      )}
    </>
  )
}

/** Ramps at the ends of a text clip showing how long its in and out animations last. */
function TextRamps({ clip, pps }: { clip: VClip; pps: number }) {
  const a = clip.text?.animation
  if (!a) return null
  const half = clip.duration / 2
  const inW = a.in !== 'none' ? Math.min(a.inDuration, half) * pps : 0
  const outW = a.out !== 'none' ? Math.min(a.outDuration, half) * pps : 0
  return (
    <>
      {inW > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 bg-white/30 [clip-path:polygon(0_100%,100%_0,100%_100%)]"
          style={{ width: inW }}
        />
      )}
      {outW > 0 && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 bg-white/30 [clip-path:polygon(0_0,100%_100%,0_100%)]"
          style={{ width: outW }}
        />
      )}
    </>
  )
}
