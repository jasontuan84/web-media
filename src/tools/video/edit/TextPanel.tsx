import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bookmark,
  Check,
  ChevronDown,
  Film,
  Italic,
  Link2,
  Pipette,
  Unlink,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { Section, Slider } from './controls'
import { fontById, fontCategories, fonts, nearestWeight } from './fonts'
import {
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  type TextAlign,
  type TextCase,
  type TextData,
  type TextStyle,
} from './text'

interface Props {
  data: TextData
  onChange: (data: TextData, live: boolean) => void
  /** Copies this text's style and animation to every text on its channel. */
  onApplyToChannel: () => void
  onSaveStyle: () => void
  /** Colors already used by text in the project. */
  palette: string[]
  /** Shows the video under the text only through its letters. */
  onFillBelow: () => void
}

const BASIC = [
  '#ffffff',
  '#000000',
  '#facc15',
  '#ef4444',
  '#22c55e',
  '#3b82f6',
  '#a855f7',
  '#ec4899',
]
const RECENT_KEY = 'webmedia-text-colors'

function loadRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]').slice(0, 8)
  } catch {
    return []
  }
}

/** Remembers a color picked by the user, most recent first. */
function remember(color: string) {
  const next = [color, ...loadRecent().filter((c) => c !== color)].slice(0, 8)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // Private mode: no memory, no harm.
  }
}

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> }
const eyeDropper = () => (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper

function ColorField({
  label,
  value,
  onChange,
  palette,
}: {
  label: string
  value: string
  onChange: (hex: string, live: boolean) => void
  palette: string[]
}) {
  const [open, setOpen] = useState(false)
  const [recent, setRecent] = useState(loadRecent)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const pick = (hex: string) => {
    remember(hex)
    setRecent(loadRecent())
    onChange(hex, false)
  }
  const Dropper = eyeDropper()
  const rows: [string, string[]][] = [
    ['Recent', recent],
    ['In this project', palette.filter((c) => !recent.includes(c)).slice(0, 8)],
    ['Basic', BASIC],
  ]
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-lg border border-zinc-200 px-2 py-1.5 text-xs dark:border-white/10"
        aria-expanded={open}
      >
        <span
          className="size-5 shrink-0 rounded-md ring-1 ring-black/15 dark:ring-white/20"
          style={{ background: value }}
        />
        <span className="min-w-0 flex-1 truncate text-left text-zinc-600 dark:text-zinc-300">
          {label}
        </span>
        <span className="font-mono text-zinc-500 uppercase">{value}</span>
      </button>
      {open && (
        <div className="absolute top-full right-0 left-0 z-30 mt-1 space-y-2 rounded-xl border border-zinc-200 bg-white p-2.5 shadow-xl dark:border-white/10 dark:bg-zinc-900">
          {rows.map(
            ([name, colors]) =>
              colors.length > 0 && (
                <div key={name}>
                  <p className="mb-1 text-[10px] font-semibold text-zinc-400 uppercase">{name}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {colors.map((c) => (
                      <button
                        key={c}
                        type="button"
                        title={c}
                        aria-label={c}
                        onClick={() => pick(c)}
                        className={cn(
                          'size-6 rounded-md ring-1 ring-black/15 transition hover:scale-110 dark:ring-white/20',
                          c.toLowerCase() === value.toLowerCase() &&
                            'ring-2 ring-purple-500 dark:ring-purple-400',
                        )}
                        style={{ background: c }}
                      />
                    ))}
                  </div>
                </div>
              ),
          )}
          <div className="flex items-center gap-2 pt-1">
            <label className="flex flex-1 items-center gap-2 rounded-lg border border-zinc-200 px-2 py-1 text-xs dark:border-white/10">
              <span className="sr-only">Custom color</span>
              <input
                type="color"
                value={value}
                onChange={(e) => onChange(e.target.value, true)}
                onBlur={(e) => pick(e.target.value)}
                className="size-6 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-zinc-500 uppercase">{value}</span>
            </label>
            {Dropper && (
              <button
                type="button"
                title="Pick a color from the screen"
                aria-label="Pick a color from the screen"
                onClick={async () => {
                  try {
                    const { sRGBHex } = await new Dropper().open()
                    pick(sRGBHex)
                  } catch {
                    // Cancelled.
                  }
                }}
                className="grid size-8 place-items-center rounded-lg border border-zinc-200 text-zinc-500 hover:border-purple-400 hover:text-purple-600 dark:border-white/10"
              >
                <Pipette className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function FontPicker({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = fontById(value)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 rounded-xl border border-zinc-200 bg-white/70 px-3 py-2 text-left dark:border-white/10 dark:bg-white/[0.06]"
      >
        <span className="min-w-0 flex-1 truncate text-base" style={{ fontFamily: current.family }}>
          {current.name}
        </span>
        <span className="rounded bg-emerald-500/15 px-1 text-[9px] font-bold text-emerald-600 dark:text-emerald-300">
          VI
        </span>
        <ChevronDown className="size-4 text-zinc-400" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="listbox"
          aria-label="Font"
          className="absolute top-full right-0 left-0 z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-zinc-900"
        >
          {fontCategories.map((cat) => (
            <div key={cat}>
              <p className="px-2 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase">
                {cat}
              </p>
              {fonts
                .filter((f) => f.category === cat)
                .map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    role="option"
                    aria-selected={f.id === value}
                    onClick={() => {
                      onChange(f.id)
                      setOpen(false)
                    }}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-purple-500/10',
                      f.id === value && 'bg-purple-500/10',
                    )}
                  >
                    <span
                      className="min-w-0 flex-1 truncate text-[15px]"
                      style={{ fontFamily: f.family }}
                    >
                      {f.name} · Tiếng Việt
                    </span>
                    {f.id === value && (
                      <Check className="size-4 text-purple-500" aria-hidden="true" />
                    )}
                  </button>
                ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: ReactNode; title: string }[]
  onChange: (v: T) => void
}) {
  return (
    <fieldset
      aria-label={label}
      className="flex min-w-0 gap-0.5 rounded-lg bg-zinc-900/5 p-0.5 dark:bg-white/5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={cn(
            'grid h-7 flex-1 place-items-center rounded-md text-xs font-semibold transition',
            value === o.value
              ? 'bg-white text-purple-700 shadow dark:bg-white/15 dark:text-purple-200'
              : 'text-zinc-500 dark:text-zinc-400',
          )}
        >
          {o.label}
        </button>
      ))}
    </fieldset>
  )
}

/** A section that only applies while its switch is on. */
function Toggle({
  title,
  on,
  onToggle,
  children,
}: {
  title: string
  on: boolean
  onToggle: (on: boolean) => void
  children: ReactNode
}) {
  return (
    <section className="space-y-3 rounded-xl border border-zinc-200/80 p-3 dark:border-white/10">
      <label className="flex cursor-pointer items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          {title}
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-checked={on}
          checked={on}
          onChange={(e) => onToggle(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="relative h-5 w-9 rounded-full bg-zinc-300 transition peer-checked:bg-purple-500 peer-focus-visible:ring-2 peer-focus-visible:ring-purple-400 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4 dark:bg-white/15"
        />
      </label>
      {on && children}
    </section>
  )
}

const em = (v: number) => `${Math.round(v * 100) / 100} em`
const pct = (v: number) => `${Math.round(v * 100)}%`

/** The Text tab of the Inspector: what a text says and every part of its look. */
export function TextPanel({
  data,
  onChange,
  onApplyToChannel,
  onSaveStyle,
  palette,
  onFillBelow,
}: Props) {
  const s = data.style
  const set = (patch: Partial<TextStyle>, live = false) =>
    onChange({ ...data, style: { ...s, ...patch } }, live)
  const font = fontById(s.font)
  const weights = font.weights

  return (
    <>
      <Section
        title="Text"
        action={
          data.linked ? (
            <button
              type="button"
              onClick={() => onChange({ ...data, linked: false }, false)}
              title="This caption shares its style with the channel's other captions. Unlink to style it alone."
              className="flex items-center gap-1 rounded-md bg-purple-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-purple-700 hover:bg-purple-500/20 dark:text-purple-200"
            >
              <Link2 className="size-3" aria-hidden="true" />
              Linked
              <Unlink className="size-3 opacity-60" aria-hidden="true" />
            </button>
          ) : undefined
        }
      >
        <textarea
          aria-label="Text content"
          value={data.content}
          rows={3}
          onChange={(e) => onChange({ ...data, content: e.target.value }, true)}
          className="w-full resize-y rounded-xl border border-zinc-200 bg-white/70 px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-purple-500 dark:border-white/10 dark:bg-white/[0.06]"
        />
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Tip: double click the text on the preview to type there. ⌘↵ or Esc to finish.
        </p>
      </Section>

      <Section title="Font">
        <FontPicker
          value={s.font}
          onChange={(id) => set({ font: id, weight: nearestWeight(fontById(id), s.weight) })}
        />
        <div className="flex gap-2">
          <label className="min-w-0 flex-1">
            <span className="sr-only">Weight</span>
            <select
              value={nearestWeight(font, s.weight)}
              onChange={(e) => set({ weight: Number(e.target.value) })}
              disabled={weights.length < 2}
              className="w-full rounded-lg border border-zinc-200 bg-white/70 px-2 py-1.5 text-xs disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.06]"
            >
              {weights.map((w) => (
                <option key={w} value={w}>
                  {WEIGHT_NAMES[w] ?? w} {w}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            aria-pressed={s.italic}
            title="Italic"
            onClick={() => set({ italic: !s.italic })}
            className={cn(
              'grid w-9 place-items-center rounded-lg border text-xs',
              s.italic
                ? 'border-purple-500 bg-purple-500/10 text-purple-700 dark:text-purple-200'
                : 'border-zinc-200 dark:border-white/10',
            )}
          >
            <Italic className="size-4" aria-hidden="true" />
          </button>
        </div>
        <Slider
          label="Size"
          value={s.size}
          min={MIN_TEXT_SIZE}
          max={MAX_TEXT_SIZE}
          step={1}
          format={(v) => `${Math.round(v)} pt`}
          reset={96}
          onChange={(size, live) => set({ size }, live)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Slider
            label="Spacing"
            value={s.letterSpacing}
            min={-0.1}
            max={0.5}
            step={0.01}
            format={em}
            reset={0}
            onChange={(letterSpacing, live) => set({ letterSpacing }, live)}
          />
          <Slider
            label="Line height"
            value={s.lineHeight}
            min={0.8}
            max={2.5}
            step={0.05}
            format={(v) => `${v.toFixed(2)}×`}
            reset={1.2}
            onChange={(lineHeight, live) => set({ lineHeight }, live)}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Segmented<TextAlign>
            label="Alignment"
            value={s.align}
            onChange={(align) => set({ align })}
            options={[
              { value: 'left', title: 'Align left', label: <AlignLeft className="size-4" /> },
              { value: 'center', title: 'Center', label: <AlignCenter className="size-4" /> },
              { value: 'right', title: 'Align right', label: <AlignRight className="size-4" /> },
            ]}
          />
          <Segmented<TextCase>
            label="Letter case"
            value={s.textCase}
            onChange={(textCase) => set({ textCase })}
            options={[
              { value: 'none', title: 'As typed', label: 'Aa' },
              { value: 'upper', title: 'UPPERCASE', label: 'AA' },
              { value: 'lower', title: 'lowercase', label: 'aa' },
              { value: 'title', title: 'Title Case', label: 'Tt' },
            ]}
          />
        </div>
        <div className="space-y-2">
          <Segmented<'auto' | 'fixed'>
            label="Width"
            value={s.width === null ? 'auto' : 'fixed'}
            onChange={(mode) => set({ width: mode === 'auto' ? null : 800 })}
            options={[
              {
                value: 'auto',
                title: 'As wide as the text, wrapping inside the frame',
                label: 'Auto width',
              },
              { value: 'fixed', title: 'Wrap lines at a set width', label: 'Wrap lines' },
            ]}
          />
          {s.width !== null && (
            <Slider
              label="Wrap width"
              value={s.width}
              min={150}
              max={1900}
              step={10}
              format={(v) => `${Math.round(v)} pt`}
              reset={800}
              onChange={(width, live) => set({ width }, live)}
            />
          )}
        </div>
      </Section>

      <Section title="Color">
        <Segmented<'solid' | 'gradient'>
          label="Fill"
          value={s.fill.kind}
          onChange={(kind) => set({ fill: { ...s.fill, kind } })}
          options={[
            { value: 'solid', title: 'One color', label: 'Solid' },
            { value: 'gradient', title: 'Two colors', label: 'Gradient' },
          ]}
        />
        <ColorField
          label={s.fill.kind === 'gradient' ? 'From' : 'Text color'}
          value={s.fill.color}
          palette={palette}
          onChange={(color, live) => set({ fill: { ...s.fill, color } }, live)}
        />
        {s.fill.kind === 'gradient' && (
          <>
            <ColorField
              label="To"
              value={s.fill.color2}
              palette={palette}
              onChange={(color2, live) => set({ fill: { ...s.fill, color2 } }, live)}
            />
            <Slider
              label="Angle"
              value={s.fill.angle}
              min={0}
              max={360}
              step={1}
              unit="°"
              reset={0}
              onChange={(angle, live) => set({ fill: { ...s.fill, angle } }, live)}
            />
          </>
        )}
        {data.animation.loop === 'highlight' && (
          <ColorField
            label="Spoken word"
            value={s.highlight}
            palette={palette}
            onChange={(highlight, live) => set({ highlight }, live)}
          />
        )}
      </Section>

      <Toggle
        title="Stroke"
        on={s.stroke.on}
        onToggle={(on) => set({ stroke: { ...s.stroke, on } })}
      >
        <ColorField
          label="Stroke color"
          value={s.stroke.color}
          palette={palette}
          onChange={(color, live) => set({ stroke: { ...s.stroke, color } }, live)}
        />
        <Slider
          label="Width"
          value={s.stroke.width}
          min={0.01}
          max={0.3}
          step={0.005}
          format={em}
          reset={0.06}
          onChange={(width, live) => set({ stroke: { ...s.stroke, width } }, live)}
        />
      </Toggle>

      <Toggle
        title="Shadow"
        on={s.shadow.on}
        onToggle={(on) => set({ shadow: { ...s.shadow, on } })}
      >
        <ColorField
          label="Shadow color"
          value={s.shadow.color}
          palette={palette}
          onChange={(color, live) => set({ shadow: { ...s.shadow, color } }, live)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Slider
            label="Opacity"
            value={s.shadow.opacity}
            min={0}
            max={1}
            step={0.01}
            format={pct}
            reset={0.45}
            onChange={(opacity, live) => set({ shadow: { ...s.shadow, opacity } }, live)}
          />
          <Slider
            label="Blur"
            value={s.shadow.blur}
            min={0}
            max={0.6}
            step={0.01}
            format={em}
            reset={0.12}
            onChange={(blur, live) => set({ shadow: { ...s.shadow, blur } }, live)}
          />
          <Slider
            label="Distance"
            value={s.shadow.distance}
            min={0}
            max={0.3}
            step={0.005}
            format={em}
            reset={0.04}
            onChange={(distance, live) => set({ shadow: { ...s.shadow, distance } }, live)}
          />
          <Slider
            label="Angle"
            value={s.shadow.angle}
            min={0}
            max={360}
            step={1}
            unit="°"
            reset={90}
            onChange={(angle, live) => set({ shadow: { ...s.shadow, angle } }, live)}
          />
        </div>
      </Toggle>

      <Toggle title="Glow" on={s.glow.on} onToggle={(on) => set({ glow: { ...s.glow, on } })}>
        <ColorField
          label="Glow color"
          value={s.glow.color}
          palette={palette}
          onChange={(color, live) => set({ glow: { ...s.glow, color } }, live)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Slider
            label="Radius"
            value={s.glow.radius}
            min={0.05}
            max={1}
            step={0.01}
            format={em}
            reset={0.35}
            onChange={(radius, live) => set({ glow: { ...s.glow, radius } }, live)}
          />
          <Slider
            label="Strength"
            value={s.glow.strength}
            min={0}
            max={1}
            step={0.01}
            format={pct}
            reset={0.8}
            onChange={(strength, live) => set({ glow: { ...s.glow, strength } }, live)}
          />
        </div>
      </Toggle>

      <Toggle
        title="Background box"
        on={s.box.on}
        onToggle={(on) => set({ box: { ...s.box, on } })}
      >
        <Segmented<'block' | 'lines'>
          label="Box shape"
          value={s.box.mode}
          onChange={(mode) => set({ box: { ...s.box, mode } })}
          options={[
            { value: 'block', title: 'One box around all lines', label: 'One box' },
            { value: 'lines', title: 'A box per line, caption style', label: 'Per line' },
          ]}
        />
        <ColorField
          label="Box color"
          value={s.box.color}
          palette={palette}
          onChange={(color, live) => set({ box: { ...s.box, color } }, live)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Slider
            label="Opacity"
            value={s.box.opacity}
            min={0}
            max={1}
            step={0.01}
            format={pct}
            reset={0.75}
            onChange={(opacity, live) => set({ box: { ...s.box, opacity } }, live)}
          />
          <Slider
            label="Padding"
            value={s.box.padding}
            min={0}
            max={1}
            step={0.01}
            format={em}
            reset={0.3}
            onChange={(padding, live) => set({ box: { ...s.box, padding } }, live)}
          />
          <Slider
            label="Corners"
            value={s.box.radius}
            min={0}
            max={1}
            step={0.01}
            format={em}
            reset={0.2}
            onChange={(radius, live) => set({ box: { ...s.box, radius } }, live)}
          />
        </div>
      </Toggle>

      <button
        type="button"
        onClick={onFillBelow}
        title="The clip on the channel under this text shows only through the letters"
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-purple-300/70 bg-gradient-to-r from-violet-500/10 to-fuchsia-500/10 py-2 text-xs font-semibold text-purple-700 transition hover:border-purple-400 dark:border-purple-400/30 dark:text-purple-200"
      >
        <Film className="size-3.5" aria-hidden="true" />
        Fill with video below
      </button>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onApplyToChannel}
          className="rounded-xl border border-zinc-200 py-2 text-xs font-semibold transition hover:border-purple-300 hover:bg-purple-500/5 dark:border-white/10"
          title="Every text on this channel gets this style and animation"
        >
          Apply to channel
        </button>
        <button
          type="button"
          onClick={onSaveStyle}
          className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 py-2 text-xs font-semibold transition hover:border-purple-300 hover:bg-purple-500/5 dark:border-white/10"
          title="Keep this style in the Text library under My styles"
        >
          <Bookmark className="size-3.5" aria-hidden="true" />
          Save style
        </button>
      </div>
    </>
  )
}

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'Extra light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
  800: 'Extra bold',
  900: 'Black',
}
