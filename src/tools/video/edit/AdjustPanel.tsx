/**
 * Adjust tab: the hand grade of a clip or an adjustment layer. Scopes on
 * top, then Basic, Curves, HSL, Wheels and LUT. Every value resets with a
 * double click; every group can be switched off for a moment or reset.
 */
import {
  ClipboardPaste,
  Copy,
  Eye,
  EyeOff,
  FileUp,
  Pipette,
  RotateCcw,
  SplitSquareHorizontal,
  Trash2,
  WandSparkles,
} from 'lucide-react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import type { Rgb } from './background'
import {
  type AdjustGroup,
  autoTone,
  type BasicKey,
  basicGroups,
  basicLabels,
  basicRange,
  type ColorAdjust,
  type CurveChannel,
  type CurvePoint,
  changedGroups,
  cleanCurve,
  curveChannels,
  curvePresets,
  type HslBand,
  hslBands,
  isLinear,
  MAX_CURVE_POINTS,
  nearestBand,
  neutralColor,
  parseColor,
  resetGroup,
  sampleCurve,
  type Wheel,
  type WheelRange,
  wheelRanges,
  whiteBalanceFrom,
} from './color'
import { Diamond, type KeyControls } from './KeyframeControls'
import { lutById, parseCube, registerLut } from './lut'
import { type Scopes, useScopes, VECTOR_SIZE, WAVE_H, WAVE_W } from './scopes'

/** What the panel needs from the editor besides the grade itself. */
export interface AdjustControls {
  onApplyToChannel: () => void
  /** Starts the eyedropper on the clip's own picture; `done` gets the picked color. */
  onPick: (hint: string, done: (rgb: Rgb) => void) => void
  picking: boolean
  compare: boolean
  onCompare: () => void
}

interface Props extends AdjustControls {
  color: ColorAdjust | undefined
  onChange: (color: ColorAdjust, live: boolean) => void
  keys: KeyControls | null
  /** An adjustment layer: it grades the channels below and has no picture of its own. */
  layer: boolean
}

type View = 'basic' | 'curves' | 'hsl' | 'wheels' | 'lut'
const views: { id: View; name: string }[] = [
  { id: 'basic', name: 'Basic' },
  { id: 'curves', name: 'Curves' },
  { id: 'hsl', name: 'HSL' },
  { id: 'wheels', name: 'Wheels' },
  { id: 'lut', name: 'LUT' },
]

/** The open view, kept while the selection changes. */
let lastView: View = 'basic'

/* Copy and paste, and saved looks. */

let copied: ColorAdjust | null = null

interface Look {
  id: string
  name: string
  color: ColorAdjust
}
const LOOKS_KEY = 'webmedia-editor-looks'

function loadLooks(): Look[] {
  try {
    const list = JSON.parse(localStorage.getItem(LOOKS_KEY) ?? '[]')
    if (!Array.isArray(list)) return []
    return list.flatMap((l) => {
      const color = parseColor(l?.color)
      return color && typeof l.name === 'string' ? [{ id: String(l.id), name: l.name, color }] : []
    })
  } catch {
    return []
  }
}

function saveLooks(list: Look[]) {
  try {
    localStorage.setItem(LOOKS_KEY, JSON.stringify(list))
  } catch {
    // Storage full or blocked: the looks stay for this visit.
  }
}

const chip =
  'inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-semibold text-zinc-600 transition hover:bg-zinc-900/5 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-white/10 pointer-coarse:h-9'
const linkButton =
  'rounded-md px-2 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-500/10 disabled:opacity-40 dark:text-purple-300'

export function AdjustPanel({
  color: given,
  onChange,
  keys,
  layer,
  onApplyToChannel,
  onPick,
  picking,
  compare,
  onCompare,
}: Props) {
  const color = given ?? neutralColor
  const [view, setViewState] = useState<View>(lastView)
  const setView = (v: View) => {
    lastView = v
    setViewState(v)
  }
  const [hasCopy, setHasCopy] = useState(copied !== null)
  const [looks, setLooks] = useState<Look[]>(loadLooks)
  const scopes = useScopes()
  const changed = changedGroups(color)
  const set = (next: ColorAdjust, live = false) => onChange(next, live)
  const toggleOff = (g: AdjustGroup) =>
    set({ ...color, off: { ...color.off, [g]: !color.off?.[g] } })

  return (
    <div className="space-y-3">
      <ScopeView scopes={scopes} />

      <div className="flex flex-wrap items-center gap-0.5">
        <button
          type="button"
          className={chip}
          disabled={!scopes}
          title="Balance exposure, whites and blacks from the frame on screen"
          onClick={() => scopes && set({ ...color, basic: autoTone(color.basic, scopes.luma) })}
        >
          <WandSparkles className="size-3.5" aria-hidden="true" /> Auto
        </button>
        <button
          type="button"
          aria-pressed={compare}
          className={cn(chip, compare && 'bg-amber-400/15 text-amber-700 dark:text-amber-200')}
          title="Before and after on the preview (hold \ for Before)"
          onClick={onCompare}
        >
          <SplitSquareHorizontal className="size-3.5" aria-hidden="true" /> Compare
        </button>
        <span className="flex-1" />
        <button
          type="button"
          className={chip}
          title="Copy this grade"
          onClick={() => {
            copied = color
            setHasCopy(true)
          }}
        >
          <Copy className="size-3.5" aria-hidden="true" />
          <span className="sr-only @md:not-sr-only">Copy</span>
        </button>
        <button
          type="button"
          className={chip}
          disabled={!hasCopy}
          title="Paste the copied grade"
          onClick={() => copied && set(copied)}
        >
          <ClipboardPaste className="size-3.5" aria-hidden="true" />
          <span className="sr-only @md:not-sr-only">Paste</span>
        </button>
        <button
          type="button"
          className={chip}
          disabled={changed.size === 0}
          title="Reset the whole grade"
          onClick={() => set(neutralColor)}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          <span className="sr-only @md:not-sr-only">Reset</span>
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Adjust"
        className="grid grid-cols-5 gap-0.5 rounded-lg bg-zinc-900/5 p-0.5 dark:bg-white/5"
      >
        {views.map((v) => {
          const dot =
            v.id === 'basic'
              ? basicGroups.some((g) => changed.has(g.id))
              : changed.has(v.id as AdjustGroup)
          return (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={view === v.id}
              onClick={() => setView(v.id)}
              className={cn(
                'relative h-7 rounded-md text-xs font-semibold transition pointer-coarse:h-9',
                view === v.id
                  ? 'bg-white text-purple-700 shadow-sm dark:bg-white/15 dark:text-purple-100'
                  : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100',
              )}
            >
              {v.name}
              {dot && (
                <span className="absolute top-1 right-1 size-1.5 rounded-full bg-purple-500" />
              )}
            </button>
          )
        })}
      </div>

      {layer && (
        <p className="rounded-lg bg-purple-500/10 px-3 py-2 text-xs text-purple-700 dark:text-purple-200">
          Adjustment layer: this grade applies to every channel below it, while it lasts.
        </p>
      )}

      {view === 'basic' &&
        basicGroups.map((g) => (
          <Group
            key={g.id}
            title={g.name}
            count={g.keys.filter((k) => color.basic[k] !== 0).length}
            off={!!color.off?.[g.id]}
            onToggle={() => toggleOff(g.id)}
            onReset={() => set(resetGroup(color, g.id))}
            extra={
              g.id === 'color' && !layer ? (
                <button
                  type="button"
                  aria-pressed={picking}
                  className={cn(chip, 'h-6 px-1.5', picking && 'bg-purple-500/15')}
                  title="White balance: click something white or grey on the preview"
                  onClick={() =>
                    onPick('Click something white or grey', (rgb) =>
                      set({ ...color, basic: { ...color.basic, ...whiteBalanceFrom(rgb) } }),
                    )
                  }
                >
                  <Pipette className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">Pick white balance</span>
                </button>
              ) : null
            }
          >
            {g.keys.map((k) => (
              <BasicSlider
                key={k}
                name={k}
                value={color.basic[k]}
                keys={keys}
                onChange={(v, live) => set({ ...color, basic: { ...color.basic, [k]: v } }, live)}
              />
            ))}
          </Group>
        ))}

      {view === 'curves' && (
        <Group
          title="Curves"
          count={curveChannels.filter((c) => !isLinear(color.curves[c])).length}
          off={!!color.off?.curves}
          onToggle={() => toggleOff('curves')}
          onReset={() => set(resetGroup(color, 'curves'))}
        >
          <CurvesEditor
            curves={color.curves}
            scopes={scopes}
            onChange={(curves, live) => set({ ...color, curves }, live)}
          />
        </Group>
      )}

      {view === 'hsl' && (
        <Group
          title="HSL"
          count={color.hsl.filter((b) => b.h || b.s || b.l).length}
          off={!!color.off?.hsl}
          onToggle={() => toggleOff('hsl')}
          onReset={() => set(resetGroup(color, 'hsl'))}
        >
          <HslEditor
            hsl={color.hsl}
            onChange={(hsl, live) => set({ ...color, hsl }, live)}
            onPick={layer ? null : (done) => onPick('Click the color to change', done)}
            picking={picking}
          />
        </Group>
      )}

      {view === 'wheels' && (
        <Group
          title="Color wheels"
          count={
            wheelRanges.filter((r) => {
              const w = color.wheels[r.id]
              return w.x || w.y || w.luma
            }).length
          }
          off={!!color.off?.wheels}
          onToggle={() => toggleOff('wheels')}
          onReset={() => set(resetGroup(color, 'wheels'))}
        >
          <div className="grid grid-cols-1 gap-3 @xs:grid-cols-3">
            {wheelRanges.map((r) => (
              <ColorWheel
                key={r.id}
                range={r.id}
                name={r.name}
                wheel={color.wheels[r.id]}
                onChange={(w, live) =>
                  set({ ...color, wheels: { ...color.wheels, [r.id]: w } }, live)
                }
              />
            ))}
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Drag a wheel toward a color to tint that part of the range; the slider under it makes it
            lighter or darker. Double click resets.
          </p>
        </Group>
      )}

      {view === 'lut' && (
        <Group
          title="LUT"
          count={color.lut ? 1 : 0}
          off={!!color.off?.lut}
          onToggle={() => toggleOff('lut')}
          onReset={() => set(resetGroup(color, 'lut'))}
        >
          <LutEditor color={color} onChange={set} />
        </Group>
      )}

      <div className="flex flex-wrap items-center gap-1 border-t border-zinc-200/70 pt-3 dark:border-white/10">
        <button type="button" className={linkButton} onClick={onApplyToChannel}>
          Apply to channel
        </button>
        <button
          type="button"
          className={linkButton}
          disabled={changed.size === 0}
          onClick={() => {
            const look = {
              id: `look${Date.now().toString(36)}`,
              name: `Look ${looks.length + 1}`,
              color: { ...color, off: undefined },
            }
            const next = [look, ...looks].slice(0, 24)
            setLooks(next)
            saveLooks(next)
          }}
        >
          Save as look
        </button>
        <span className="flex-1" />
        {looks.length > 0 && (
          <LookMenu
            looks={looks}
            onApply={(l) => set(l.color)}
            onRename={(id, name) => {
              const next = looks.map((l) => (l.id === id ? { ...l, name } : l))
              setLooks(next)
              saveLooks(next)
            }}
            onDelete={(id) => {
              const next = looks.filter((l) => l.id !== id)
              setLooks(next)
              saveLooks(next)
            }}
          />
        )}
      </div>
    </div>
  )
}

/* Groups and sliders. */

function Group({
  title,
  count,
  off,
  onToggle,
  onReset,
  extra,
  children,
}: {
  title: string
  count: number
  off: boolean
  onToggle: () => void
  onReset: () => void
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-1">
        <h4 className="flex-1 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          {title}
          {count > 0 && (
            <span className="ml-1.5 tracking-normal text-purple-600 normal-case dark:text-purple-300">
              · {count} changed
            </span>
          )}
        </h4>
        {extra}
        <button
          type="button"
          aria-pressed={off}
          className={cn(chip, 'h-6 px-1.5', off && 'text-amber-600 dark:text-amber-300')}
          title={off ? `Turn ${title} back on` : `Turn ${title} off for a moment`}
          onClick={onToggle}
        >
          {off ? (
            <EyeOff className="size-3.5" aria-hidden="true" />
          ) : (
            <Eye className="size-3.5" aria-hidden="true" />
          )}
          <span className="sr-only">
            {off ? 'Show' : 'Hide'} {title}
          </span>
        </button>
        <button
          type="button"
          className={cn(chip, 'h-6 px-1.5')}
          disabled={count === 0}
          title={`Reset ${title}`}
          onClick={onReset}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
          <span className="sr-only">Reset {title}</span>
        </button>
      </div>
      <div className={cn('space-y-1.5', off && 'opacity-50')}>{children}</div>
    </section>
  )
}

const GREY = 'linear-gradient(90deg, rgb(113 113 122 / 0.45), rgb(113 113 122 / 0.45))'
const tracks: Partial<Record<BasicKey, string>> = {
  exposure: 'linear-gradient(90deg, #18181b, #f4f4f5)',
  whites: 'linear-gradient(90deg, #a1a1aa, #ffffff)',
  blacks: 'linear-gradient(90deg, #000000, #71717a)',
  temperature: 'linear-gradient(90deg, #3b82f6, #e4e4e7, #f59e0b)',
  tint: 'linear-gradient(90deg, #22c55e, #e4e4e7, #d946ef)',
  vibrance: 'linear-gradient(90deg, #8a8494, #f97316)',
  saturation: 'linear-gradient(90deg, #71717a, #ef4444, #eab308, #22c55e, #3b82f6)',
}

function formatBasic(key: BasicKey, v: number) {
  if (key === 'exposure') return `${v > 0 ? '+' : ''}${v.toFixed(2)}`
  return `${v > 0 ? '+' : ''}${Math.round(v)}`
}

function BasicSlider({
  name,
  value,
  keys,
  onChange,
}: {
  name: BasicKey
  value: number
  keys: KeyControls | null
  onChange: (v: number, live: boolean) => void
}) {
  const { min, max, step } = basicRange(name)
  return (
    <ColorSlider
      label={basicLabels[name]}
      value={value}
      min={min}
      max={max}
      step={step}
      track={tracks[name] ?? GREY}
      text={formatBasic(name, value)}
      onChange={onChange}
      keyframe={
        <Diamond keys={keys} track={`color.${name}`} label={basicLabels[name].toLowerCase()} />
      }
    />
  )
}

/** A slider on a colored track, its value, a dot when changed, and an optional keyframe button. */
function ColorSlider({
  label,
  value,
  min,
  max,
  step,
  track,
  text,
  onChange,
  keyframe,
  reset = 0,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  track: string
  text: string
  onChange: (v: number, live: boolean) => void
  keyframe?: ReactNode
  reset?: number
}) {
  const id = useId()
  const changed = value !== reset
  const center = min < 0 ? ((0 - min) / (max - min)) * 100 : null
  return (
    <div
      className="grid grid-cols-[5.5rem_1fr_3rem_0.375rem_auto] items-center gap-x-2 text-xs"
      title="Double click to reset"
    >
      <label htmlFor={id} className="truncate text-zinc-600 dark:text-zinc-300">
        {label}
      </label>
      <div className="relative h-5">
        <span
          className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full"
          style={{ background: track }}
        />
        {center !== null && (
          <span
            className="absolute top-1/2 h-2.5 w-px -translate-y-1/2 bg-zinc-400/70"
            style={{ left: `${center}%` }}
          />
        )}
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value), true)}
          onDoubleClick={() => onChange(reset, false)}
          className="absolute inset-0 w-full cursor-pointer appearance-none bg-transparent focus-visible:outline-none [&::-moz-range-thumb]:size-3.5 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2 [&::-moz-range-thumb]:border-purple-500 [&::-moz-range-thumb]:bg-white [&::-webkit-slider-thumb]:size-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-purple-500 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow focus-visible:[&::-webkit-slider-thumb]:ring-2 focus-visible:[&::-webkit-slider-thumb]:ring-purple-400"
        />
      </div>
      <span className="text-right font-mono text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
        {text}
      </span>
      <span
        aria-hidden="true"
        className={cn('size-1.5 rounded-full', changed ? 'bg-purple-500' : 'bg-transparent')}
      />
      <span className="empty:hidden">{keyframe}</span>
    </div>
  )
}

/* Scopes. */

type ScopeMode = 'histogram' | 'waveform' | 'vector'

function ScopeView({ scopes }: { scopes: Scopes | null }) {
  const [mode, setMode] = useState<ScopeMode>('histogram')
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const W = canvas.width
    const H = canvas.height
    ctx.clearRect(0, 0, W, H)
    if (!scopes) return
    if (mode === 'histogram') {
      ctx.globalCompositeOperation = 'lighter'
      const peak = Math.max(
        1,
        ...[scopes.r, scopes.g, scopes.b].map((h) => {
          // Ignore the two ends, which clipping can make huge.
          let m = 0
          for (let i = 1; i < 255; i++) m = Math.max(m, h[i])
          return m
        }),
      )
      for (const [hist, fill] of [
        [scopes.r, 'rgba(239,68,68,0.55)'],
        [scopes.g, 'rgba(34,197,94,0.5)'],
        [scopes.b, 'rgba(59,130,246,0.6)'],
      ] as const) {
        ctx.fillStyle = fill
        ctx.beginPath()
        ctx.moveTo(0, H)
        for (let i = 0; i < 256; i++)
          ctx.lineTo((i / 255) * W, H - Math.min(1, hist[i] / peak) * (H - 2))
        ctx.lineTo(W, H)
        ctx.closePath()
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'
    } else if (mode === 'waveform') {
      const img = ctx.createImageData(WAVE_W, WAVE_H)
      const peak = Math.max(1, (scopes.total / WAVE_W) * 0.12)
      for (let i = 0; i < scopes.waveform.length; i++) {
        const v = Math.min(1, Math.sqrt(scopes.waveform[i] / peak))
        img.data[i * 4] = 120 + 100 * v
        img.data[i * 4 + 1] = 255 * v
        img.data[i * 4 + 2] = 160 + 60 * v
        img.data[i * 4 + 3] = v > 0 ? 80 + 175 * v : 0
      }
      const tmp = new OffscreenCanvas(WAVE_W, WAVE_H)
      tmp.getContext('2d')?.putImageData(img, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.drawImage(tmp, 0, 0, W, H)
      ctx.strokeStyle = 'rgba(255,255,255,0.12)'
      for (const y of [0.25, 0.5, 0.75]) {
        ctx.beginPath()
        ctx.moveTo(0, y * H)
        ctx.lineTo(W, y * H)
        ctx.stroke()
      }
    } else {
      const S = Math.min(W, H)
      const img = ctx.createImageData(VECTOR_SIZE, VECTOR_SIZE)
      const peak = Math.max(1, scopes.total * 0.004)
      for (let i = 0; i < scopes.vector.length; i++) {
        const v = Math.min(1, Math.sqrt(scopes.vector[i] / peak))
        img.data[i * 4] = 230
        img.data[i * 4 + 1] = 230
        img.data[i * 4 + 2] = 255
        img.data[i * 4 + 3] = v > 0 ? 60 + 195 * v : 0
      }
      const tmp = new OffscreenCanvas(VECTOR_SIZE, VECTOR_SIZE)
      tmp.getContext('2d')?.putImageData(img, 0, 0)
      const x0 = (W - S) / 2
      ctx.strokeStyle = 'rgba(255,255,255,0.15)'
      ctx.beginPath()
      ctx.arc(W / 2, H / 2, S / 2 - 1, 0, Math.PI * 2)
      ctx.moveTo(W / 2 - S / 2, H / 2)
      ctx.lineTo(W / 2 + S / 2, H / 2)
      ctx.moveTo(W / 2, 0)
      ctx.lineTo(W / 2, H)
      ctx.stroke()
      // Skin tone line, about 123° in this layout.
      ctx.strokeStyle = 'rgba(251,191,36,0.45)'
      ctx.beginPath()
      ctx.moveTo(W / 2, H / 2)
      ctx.lineTo(W / 2 - Math.cos(0.96) * (S / 2) * 0.95, H / 2 - Math.sin(0.96) * (S / 2) * 0.95)
      ctx.stroke()
      ctx.drawImage(tmp, x0, 0, S, S)
    }
  }, [scopes, mode])

  const low = (scopes?.clipLow ?? 0) > 0.002
  const high = (scopes?.clipHigh ?? 0) > 0.002
  return (
    <div className="space-y-1">
      <div className="relative overflow-hidden rounded-lg bg-zinc-950/90 ring-1 ring-black/5 dark:ring-white/10">
        <canvas
          ref={ref}
          width={480}
          height={mode === 'vector' ? 144 : 96}
          className="block h-24 w-full"
        />
        {!scopes && (
          <p className="absolute inset-0 grid place-items-center text-[11px] text-zinc-400">
            Scopes show once the preview draws a frame.
          </p>
        )}
        {mode === 'histogram' && scopes && (
          <>
            <span
              title={low ? 'Some shadows are crushed to black' : 'No crushed shadows'}
              className={cn(
                'absolute top-1 left-1 size-0 border-x-[5px] border-b-[8px] border-x-transparent',
                low ? 'border-b-sky-400' : 'border-b-white/20',
              )}
            />
            <span
              title={high ? 'Some highlights are blown to white' : 'No blown highlights'}
              className={cn(
                'absolute top-1 right-1 size-0 border-x-[5px] border-b-[8px] border-x-transparent',
                high ? 'border-b-red-400' : 'border-b-white/20',
              )}
            />
          </>
        )}
      </div>
      <div className="flex items-center gap-1 text-[11px]">
        {(
          [
            ['histogram', 'Histogram'],
            ['waveform', 'Waveform'],
            ['vector', 'Vectorscope'],
          ] as const
        ).map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={cn(
              'rounded px-1.5 py-0.5 font-semibold transition',
              mode === id
                ? 'bg-purple-500/15 text-purple-700 dark:text-purple-200'
                : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-100',
            )}
          >
            {name}
          </button>
        ))}
        <span className="flex-1" />
        {scopes && (low || high) && (
          <span className="text-zinc-500 dark:text-zinc-400">
            {high && `${(scopes.clipHigh * 100).toFixed(1)}% blown`}
            {high && low && ' · '}
            {low && `${(scopes.clipLow * 100).toFixed(1)}% crushed`}
          </span>
        )}
      </div>
    </div>
  )
}

/* Curves. */

const channelColor: Record<CurveChannel, string> = {
  luma: '#e4e4e7',
  red: '#ef4444',
  green: '#22c55e',
  blue: '#3b82f6',
}
const channelName: Record<CurveChannel, string> = {
  luma: 'RGB',
  red: 'Red',
  green: 'Green',
  blue: 'Blue',
}

const curvePath = (points: CurvePoint[], size: number) => {
  const s = sampleCurve(points, 65)
  return Array.from(
    s,
    (y, i) => `${i ? 'L' : 'M'}${((i / 64) * size).toFixed(1)} ${((1 - y) * size).toFixed(1)}`,
  ).join(' ')
}

function CurvesEditor({
  curves,
  scopes,
  onChange,
}: {
  curves: ColorAdjust['curves']
  scopes: Scopes | null
  onChange: (curves: ColorAdjust['curves'], live: boolean) => void
}) {
  const [channel, setChannel] = useState<CurveChannel>('luma')
  const [sel, setSel] = useState(1)
  const svgRef = useRef<SVGSVGElement>(null)
  const points = curves[channel]
  const selected = Math.min(sel, points.length - 1)
  const SIZE = 256

  const setPoints = (pts: CurvePoint[], live: boolean) =>
    onChange({ ...curves, [channel]: pts }, live)

  const at = (e: { clientX: number; clientY: number }): CurvePoint => {
    const box = svgRef.current?.getBoundingClientRect()
    if (!box) return [0, 0]
    return [
      Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)),
      Math.min(1, Math.max(0, 1 - (e.clientY - box.top) / box.height)),
    ]
  }

  /** Moves point i, kept between its neighbors. */
  const move = (pts: CurvePoint[], i: number, [x, y]: CurvePoint): CurvePoint[] => {
    const lo = i > 0 ? pts[i - 1][0] + 0.01 : 0
    const hi = i < pts.length - 1 ? pts[i + 1][0] - 0.01 : 1
    return pts.map((p, j) => (j === i ? [Math.min(hi, Math.max(lo, x)), y] : p))
  }

  const drag = (e: React.PointerEvent, start: CurvePoint[], i: number) => {
    const svg = svgRef.current
    if (!svg) return
    svg.setPointerCapture(e.pointerId)
    let last = start
    const onMove = (m: PointerEvent) => {
      last = move(start, i, at(m))
      setPoints(last, true)
    }
    const up = () => {
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerup', up)
      svg.removeEventListener('pointercancel', up)
    }
    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerup', up)
    svg.addEventListener('pointercancel', up)
  }

  const addPoint = (p: CurvePoint) => {
    if (points.length >= MAX_CURVE_POINTS) return null
    const next = cleanCurve([...points, p])
    if (next.length === points.length) return null
    return { next, index: next.findIndex((q) => q[0] === p[0] && q[1] === p[1]) }
  }

  const hist =
    scopes &&
    (channel === 'luma'
      ? scopes.luma
      : channel === 'red'
        ? scopes.r
        : channel === 'green'
          ? scopes.g
          : scopes.b)
  let histPath = ''
  if (hist) {
    let m = 1
    for (let i = 1; i < 255; i++) m = Math.max(m, hist[i])
    histPath = `M0 ${SIZE} ${Array.from(hist, (v, i) => `L${i} ${SIZE - Math.min(1, v / m) * SIZE * 0.9}`).join(' ')} L${SIZE} ${SIZE}Z`
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1">
        {curveChannels.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={channel === c}
            onClick={() => {
              setChannel(c)
              setSel(1)
            }}
            className={cn(
              'flex h-7 items-center gap-1.5 rounded-md px-2 text-xs font-semibold transition pointer-coarse:h-9',
              channel === c
                ? 'bg-zinc-900/10 dark:bg-white/15'
                : 'text-zinc-500 hover:bg-zinc-900/5 dark:text-zinc-400 dark:hover:bg-white/5',
            )}
          >
            <span className="size-2 rounded-full" style={{ background: channelColor[c] }} />
            {channelName[c]}
            {!isLinear(curves[c]) && <span className="size-1 rounded-full bg-purple-500" />}
          </button>
        ))}
        <span className="flex-1" />
        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {points.length}/{MAX_CURVE_POINTS}
        </span>
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        role="application"
        aria-label={`${channelName[channel]} curve. Click to add a point, drag to move, double click a point to remove it. Arrow keys move the selected point.`}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: the curve moves its selected point with the arrow keys
        tabIndex={0}
        className="aspect-square w-full max-w-[420px] cursor-crosshair touch-none rounded-lg bg-zinc-950/90 outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
        onPointerDown={(e) => {
          if (e.target !== e.currentTarget && (e.target as Element).tagName !== 'path') return
          const added = addPoint(at(e))
          if (!added) return
          setSel(added.index)
          setPoints(added.next, true)
          drag(e, added.next, added.index)
        }}
        onKeyDown={(e) => {
          const p = points[selected]
          const step = e.shiftKey ? 0.05 : 0.01
          let next: CurvePoint | null = null
          if (e.key === 'ArrowUp') next = [p[0], Math.min(1, p[1] + step)]
          else if (e.key === 'ArrowDown') next = [p[0], Math.max(0, p[1] - step)]
          else if (e.key === 'ArrowLeft') next = [p[0] - step, p[1]]
          else if (e.key === 'ArrowRight') next = [p[0] + step, p[1]]
          else if (e.key === 'Tab' && !e.shiftKey && selected < points.length - 1) {
            setSel(selected + 1)
            e.preventDefault()
            return
          } else if (e.key === 'Tab' && e.shiftKey && selected > 0) {
            setSel(selected - 1)
            e.preventDefault()
            return
          } else if ((e.key === 'Delete' || e.key === 'Backspace') && points.length > 2) {
            setPoints(
              points.filter((_, j) => j !== selected),
              false,
            )
            setSel(Math.max(0, selected - 1))
            e.preventDefault()
            e.stopPropagation()
            return
          } else return
          e.preventDefault()
          e.stopPropagation()
          setPoints(move(points, selected, next), false)
        }}
      >
        {histPath && <path d={histPath} fill="rgba(255,255,255,0.07)" pointerEvents="none" />}
        {[64, 128, 192].map((v) => (
          <g key={v} stroke="rgba(255,255,255,0.08)" pointerEvents="none">
            <line x1={v} y1={0} x2={v} y2={SIZE} />
            <line x1={0} y1={v} x2={SIZE} y2={v} />
          </g>
        ))}
        <line
          x1={0}
          y1={SIZE}
          x2={SIZE}
          y2={0}
          stroke="rgba(255,255,255,0.14)"
          strokeDasharray="3 4"
          pointerEvents="none"
        />
        {curveChannels
          .filter((c) => c !== channel && !isLinear(curves[c]))
          .map((c) => (
            <path
              key={c}
              d={curvePath(curves[c], SIZE)}
              fill="none"
              stroke={channelColor[c]}
              strokeOpacity={0.3}
              strokeWidth={1.5}
              pointerEvents="none"
            />
          ))}
        <path
          d={curvePath(points, SIZE)}
          fill="none"
          stroke={channelColor[channel]}
          strokeWidth={2}
          pointerEvents="none"
        />
        {points.map((p, i) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: the curve itself takes the keyboard (arrows move the selected point)
          <circle
            // biome-ignore lint/suspicious/noArrayIndexKey: points have no identity but their place
            key={i}
            cx={p[0] * SIZE}
            cy={(1 - p[1]) * SIZE}
            r={i === selected ? 6 : 5}
            fill={i === selected ? channelColor[channel] : '#18181b'}
            stroke={channelColor[channel]}
            strokeWidth={2}
            className="cursor-grab"
            onPointerDown={(e) => {
              e.stopPropagation()
              setSel(i)
              drag(e, points, i)
            }}
            onDoubleClick={(e) => {
              e.stopPropagation()
              if (points.length <= 2) return
              setPoints(
                points.filter((_, j) => j !== i),
                false,
              )
              setSel(Math.max(0, i - 1))
            }}
          />
        ))}
      </svg>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
          In
          <input
            type="number"
            min={0}
            max={255}
            value={Math.round(points[selected][0] * 255)}
            onChange={(e) =>
              Number.isFinite(e.target.valueAsNumber) &&
              setPoints(
                move(points, selected, [e.target.valueAsNumber / 255, points[selected][1]]),
                false,
              )
            }
            className="h-7 w-14 rounded-md border border-zinc-200 bg-white/60 px-1.5 font-mono tabular-nums outline-none dark:border-white/10 dark:bg-white/[0.04]"
          />
        </label>
        <label className="flex items-center gap-1 text-zinc-500 dark:text-zinc-400">
          Out
          <input
            type="number"
            min={0}
            max={255}
            value={Math.round(points[selected][1] * 255)}
            onChange={(e) =>
              Number.isFinite(e.target.valueAsNumber) &&
              setPoints(
                move(points, selected, [
                  points[selected][0],
                  Math.min(1, Math.max(0, e.target.valueAsNumber / 255)),
                ]),
                false,
              )
            }
            className="h-7 w-14 rounded-md border border-zinc-200 bg-white/60 px-1.5 font-mono tabular-nums outline-none dark:border-white/10 dark:bg-white/[0.04]"
          />
        </label>
        <button
          type="button"
          className={chip}
          disabled={points.length >= MAX_CURVE_POINTS}
          title="Add a point halfway to the next one"
          onClick={() => {
            const i = Math.min(selected, points.length - 2)
            const a = points[i]
            const b = points[i + 1]
            const added = addPoint([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
            if (!added) return
            setPoints(added.next, false)
            setSel(added.index)
          }}
        >
          Add point
        </button>
        <button
          type="button"
          className={chip}
          disabled={points.length <= 2}
          onClick={() => {
            setPoints(
              points.filter((_, j) => j !== selected),
              false,
            )
            setSel(Math.max(0, selected - 1))
          }}
        >
          Remove
        </button>
      </div>

      <div className="flex flex-wrap gap-1">
        {curvePresets.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => {
              setPoints(p.points, false)
              setSel(1)
            }}
            className="rounded-full border border-zinc-200 px-2.5 py-1 text-[11px] font-semibold text-zinc-600 transition hover:border-purple-300 hover:text-purple-700 dark:border-white/10 dark:text-zinc-300 dark:hover:border-purple-400/40 dark:hover:text-purple-200"
          >
            {p.name}
          </button>
        ))}
      </div>
    </div>
  )
}

/* HSL. */

type HslProp = keyof HslBand
const hslProps: { id: HslProp; name: string }[] = [
  { id: 'h', name: 'Hue' },
  { id: 's', name: 'Saturation' },
  { id: 'l', name: 'Luminance' },
]

function hslTrack(hue: number, prop: HslProp) {
  if (prop === 'h')
    return `linear-gradient(90deg, hsl(${hue - 30} 85% 55%), hsl(${hue} 85% 55%), hsl(${hue + 30} 85% 55%))`
  if (prop === 's') return `linear-gradient(90deg, hsl(${hue} 0% 55%), hsl(${hue} 95% 52%))`
  return `linear-gradient(90deg, hsl(${hue} 80% 12%), hsl(${hue} 85% 50%), hsl(${hue} 80% 88%))`
}

function rgbHue([r, g, b]: Rgb): number {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  if (d === 0) return 0
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  h *= 60
  return h < 0 ? h + 360 : h
}

function HslEditor({
  hsl,
  onChange,
  onPick,
  picking,
}: {
  hsl: HslBand[]
  onChange: (hsl: HslBand[], live: boolean) => void
  onPick: ((done: (rgb: Rgb) => void) => void) | null
  picking: boolean
}) {
  const [mode, setMode] = useState<'color' | 'property'>('color')
  const [band, setBand] = useState(0)
  const [prop, setProp] = useState<HslProp>('s')
  const setValue = (i: number, p: HslProp, v: number, live: boolean) =>
    onChange(
      hsl.map((b, j) => (j === i ? { ...b, [p]: v } : b)),
      live,
    )
  const fmt = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}`

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1">
        {(
          [
            ['color', 'By color'],
            ['property', 'By property'],
          ] as const
        ).map(([id, name]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={cn(
              chip,
              mode === id && 'bg-zinc-900/10 text-zinc-900 dark:bg-white/15 dark:text-white',
            )}
          >
            {name}
          </button>
        ))}
        <span className="flex-1" />
        {onPick && (
          <button
            type="button"
            aria-pressed={picking}
            className={cn(chip, picking && 'bg-purple-500/15')}
            title="Pick a color on the preview to select its band"
            onClick={() =>
              onPick((rgb) => {
                setBand(nearestBand(rgbHue(rgb)))
                setMode('color')
              })
            }
          >
            <Pipette className="size-3.5" aria-hidden="true" /> Pick
          </button>
        )}
      </div>

      {mode === 'color' ? (
        <>
          <div className="flex flex-wrap gap-1.5">
            {hslBands.map((b, i) => {
              const v = hsl[i]
              const changed = v.h || v.s || v.l
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={band === i}
                  aria-label={b.name}
                  title={b.name}
                  onClick={() => setBand(i)}
                  className={cn(
                    'relative size-7 rounded-full ring-offset-2 ring-offset-white transition dark:ring-offset-zinc-900 pointer-coarse:size-9',
                    band === i ? 'ring-2 ring-purple-500' : 'hover:scale-110',
                  )}
                  style={{ background: b.swatch }}
                >
                  {changed ? (
                    <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full border border-white bg-purple-500 dark:border-zinc-900" />
                  ) : null}
                </button>
              )
            })}
          </div>
          {hslProps.map((p) => (
            <ColorSlider
              key={p.id}
              label={`${hslBands[band].name} ${p.name.toLowerCase()}`}
              value={hsl[band][p.id]}
              min={-100}
              max={100}
              step={1}
              track={hslTrack(hslBands[band].hue, p.id)}
              text={fmt(hsl[band][p.id])}
              onChange={(v, live) => setValue(band, p.id, v, live)}
            />
          ))}
          <div
            aria-hidden="true"
            className="h-2 rounded-full"
            style={{
              background: `linear-gradient(90deg, ${hslBands
                .map((b, i) => {
                  const on = i === band
                  return `hsl(${b.hue} ${on ? 90 : 25}% ${on ? 55 : 35}%)`
                })
                .join(', ')}, hsl(360 25% 35%))`,
            }}
            title="Hues this band changes most"
          />
        </>
      ) : (
        <>
          <div className="flex gap-1">
            {hslProps.map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={prop === p.id}
                onClick={() => setProp(p.id)}
                className={cn(
                  chip,
                  prop === p.id && 'bg-zinc-900/10 text-zinc-900 dark:bg-white/15 dark:text-white',
                )}
              >
                {p.name}
              </button>
            ))}
          </div>
          {hslBands.map((b, i) => (
            <ColorSlider
              key={b.id}
              label={b.name}
              value={hsl[i][prop]}
              min={-100}
              max={100}
              step={1}
              track={hslTrack(b.hue, prop)}
              text={fmt(hsl[i][prop])}
              onChange={(v, live) => setValue(i, prop, v, live)}
            />
          ))}
        </>
      )}
    </div>
  )
}

/* Wheels. */

/** Conic hues laid out like wheelOffset: red right, turning counterclockwise. */
const WHEEL_BG = `radial-gradient(circle, rgb(128 128 128) 0%, rgb(128 128 128 / 0) 72%), conic-gradient(${Array.from(
  { length: 13 },
  (_, i) => `hsl(${(((90 - i * 30) % 360) + 360) % 360} 80% 52%) ${i * 30}deg`,
).join(', ')})`

function ColorWheel({
  range,
  name,
  wheel,
  onChange,
}: {
  range: WheelRange
  name: string
  wheel: Wheel
  onChange: (w: Wheel, live: boolean) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const set = (x: number, y: number, live: boolean) => {
    const len = Math.hypot(x, y)
    const k = len > 1 ? 1 / len : 1
    onChange(
      { ...wheel, x: Math.round(x * k * 1000) / 1000, y: Math.round(y * k * 1000) / 1000 },
      live,
    )
  }
  const at = (e: { clientX: number; clientY: number }) => {
    const box = ref.current?.getBoundingClientRect()
    if (!box) return [0, 0] as const
    return [
      ((e.clientX - box.left) / box.width) * 2 - 1,
      1 - ((e.clientY - box.top) / box.height) * 2,
    ] as const
  }
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        ref={ref}
        role="slider"
        tabIndex={0}
        aria-label={`${name} color wheel. Arrow keys push toward a color, double click resets.`}
        aria-valuetext={`x ${wheel.x.toFixed(2)}, y ${wheel.y.toFixed(2)}`}
        aria-valuenow={Math.round(Math.hypot(wheel.x, wheel.y) * 100)}
        className="relative aspect-square w-full max-w-36 cursor-crosshair touch-none rounded-full shadow-inner ring-1 ring-black/10 outline-none focus-visible:ring-2 focus-visible:ring-purple-500 dark:ring-white/10"
        style={{ background: WHEEL_BG }}
        data-range={range}
        onPointerDown={(e) => {
          const el = e.currentTarget
          el.setPointerCapture(e.pointerId)
          el.focus()
          const [x, y] = at(e)
          set(x, y, true)
          let last = [x, y]
          const onMove = (m: PointerEvent) => {
            last = [...at(m)]
            set(last[0], last[1], true)
          }
          const up = () => {
            el.removeEventListener('pointermove', onMove)
            el.removeEventListener('pointerup', up)
            el.removeEventListener('pointercancel', up)
          }
          el.addEventListener('pointermove', onMove)
          el.addEventListener('pointerup', up)
          el.addEventListener('pointercancel', up)
        }}
        onDoubleClick={() => onChange({ ...wheel, x: 0, y: 0 }, false)}
        onKeyDown={(e) => {
          const s = e.shiftKey ? 0.1 : 0.02
          const d: Record<string, [number, number]> = {
            ArrowLeft: [-s, 0],
            ArrowRight: [s, 0],
            ArrowUp: [0, s],
            ArrowDown: [0, -s],
          }
          if (e.key === 'Home') onChange({ ...wheel, x: 0, y: 0 }, false)
          else if (d[e.key]) set(wheel.x + d[e.key][0], wheel.y + d[e.key][1], false)
          else return
          e.preventDefault()
          e.stopPropagation()
        }}
      >
        <span className="pointer-events-none absolute top-1/2 left-1/2 size-1 -translate-1/2 rounded-full bg-white/60" />
        <span
          className="pointer-events-none absolute size-3.5 -translate-1/2 rounded-full border-2 border-white bg-zinc-900/40 shadow"
          style={{ left: `${50 + wheel.x * 50}%`, top: `${50 - wheel.y * 50}%` }}
        />
      </div>
      <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">{name}</span>
      <input
        type="range"
        aria-label={`${name} brightness`}
        min={-100}
        max={100}
        step={1}
        value={wheel.luma}
        title="Lighter or darker · double click to reset"
        onChange={(e) => onChange({ ...wheel, luma: Number(e.target.value) }, true)}
        onDoubleClick={() => onChange({ ...wheel, luma: 0 }, false)}
        className="h-1 w-full max-w-36 cursor-pointer accent-purple-500"
      />
    </div>
  )
}

/* LUT. */

function LutEditor({
  color,
  onChange,
}: {
  color: ColorAdjust
  onChange: (c: ColorAdjust, live?: boolean) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const lut = color.lut
  const missing = lut && !lutById(lut.id)
  return (
    <div className="space-y-2.5">
      <input
        ref={input}
        type="file"
        accept=".cube"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            const table = parseCube(await file.text(), file.name.replace(/\.cube$/i, ''))
            const id = registerLut(table)
            setError(null)
            onChange({ ...color, lut: { id, name: table.name, intensity: lut?.intensity ?? 1 } })
          } catch (err) {
            setError(err instanceof Error ? err.message : 'This file could not be read.')
          }
        }}
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 px-3 text-xs font-semibold transition hover:border-purple-300 dark:border-white/10 dark:hover:border-purple-400/40"
        >
          <FileUp className="size-3.5" aria-hidden="true" />
          {lut ? 'Replace .cube' : 'Load .cube file'}
        </button>
        {lut && (
          <>
            <span className="min-w-0 flex-1 truncate text-xs font-semibold" title={lut.name}>
              {lut.name}
            </span>
            <button
              type="button"
              className={cn(chip, 'h-6 px-1.5')}
              onClick={() => onChange({ ...color, lut: undefined })}
              title="Remove the LUT"
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span className="sr-only">Remove the LUT</span>
            </button>
          </>
        )}
      </div>
      {lut && (
        <ColorSlider
          label="Intensity"
          value={Math.round(lut.intensity * 100)}
          min={0}
          max={100}
          step={1}
          reset={100}
          track={GREY}
          text={`${Math.round(lut.intensity * 100)}%`}
          onChange={(v, live) => onChange({ ...color, lut: { ...lut, intensity: v / 100 } }, live)}
        />
      )}
      {missing && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          This LUT was loaded in an earlier visit. Load the .cube file again to use it.
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        A LUT applies a ready-made look or a camera log conversion, after Curves, Wheels and HSL.
        The file stays on this device.
      </p>
    </div>
  )
}

/* Looks. */

function LookMenu({
  looks,
  onApply,
  onRename,
  onDelete,
}: {
  looks: Look[]
  onApply: (l: Look) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
}) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [])
  return (
    <details ref={ref} className="relative">
      <summary className={cn(linkButton, 'cursor-pointer list-none')}>
        Looks · {looks.length}
      </summary>
      <div className="absolute right-0 bottom-full z-20 mb-1 w-64 space-y-0.5 rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-zinc-900">
        {looks.map((l) => (
          <div key={l.id} className="flex items-center gap-1">
            <button
              type="button"
              className="min-w-0 flex-1 truncate rounded-md px-2 py-1.5 text-left text-xs font-semibold hover:bg-purple-500/10"
              onClick={() => {
                onApply(l)
                if (ref.current) ref.current.open = false
              }}
              title="Apply this look"
            >
              {l.name}
            </button>
            <input
              aria-label={`Rename ${l.name}`}
              defaultValue={l.name}
              onBlur={(e) => e.target.value.trim() && onRename(l.id, e.target.value.trim())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              }}
              className="h-6 w-20 rounded border border-zinc-200 bg-transparent px-1 text-[11px] outline-none dark:border-white/10"
            />
            <button
              type="button"
              className={cn(chip, 'h-6 px-1.5')}
              onClick={() => onDelete(l.id)}
              title={`Delete ${l.name}`}
            >
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span className="sr-only">Delete {l.name}</span>
            </button>
          </div>
        ))}
      </div>
    </details>
  )
}
