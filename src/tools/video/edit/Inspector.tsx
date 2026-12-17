import {
  AudioLines,
  FlipHorizontal2,
  FlipVertical2,
  Move,
  Palette,
  RotateCcw,
  Sparkles,
  Unlink,
} from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { formatTime } from '../../audio/split/split'
import { endDrag, startDrag } from './dnd'
import {
  type Adjustments,
  defaultFilter,
  type FilterSettings,
  filterGroups,
  filterPresets,
  noAdjustments,
} from './filters'
import type { MediaItem } from './media'
import type { Channel, ClipPatch, VClip } from './project'
import {
  fillScale,
  identityTransform,
  MAX_SCALE,
  MIN_SCALE,
  type Size,
  type Transform,
} from './transform'
import {
  defaultTransition,
  durationPresets,
  easings,
  MAX_TRANSITION,
  MIN_TRANSITION,
  type TransitionDefaults,
  type TransitionSettings,
  transitionGroups,
  transitions,
} from './transitions'

export type InspectorTab = 'transform' | 'filter' | 'audio' | 'transition'

interface Props {
  tab: InspectorTab
  onTab: (tab: InspectorTab) => void
  clip: VClip | null
  /** Several clips are selected. */
  many: number
  channel: Channel | undefined
  item: MediaItem | undefined
  frame: Size
  /** The clip whose outgoing cut is being edited, and how long it may be. */
  cut: { clip: VClip; next: VClip; max: number } | null
  onClip: (patch: ClipPatch, live?: boolean) => void
  onChannel: (patch: Partial<Omit<Channel, 'id' | 'kind'>>, live?: boolean) => void
  onFilterHover: (filter: FilterSettings | null) => void
  onFilterAll: () => void
  onDetach: () => void
  onTransition: (settings: TransitionSettings | null, live?: boolean) => void
  transitionDefaults: TransitionDefaults
  onTransitionDefaults: (defaults: TransitionDefaults) => void
  onTransitionAll: (settings: TransitionSettings) => void
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  format,
  reset,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  format?: (v: number) => string
  reset?: number
  onChange: (value: number, live: boolean) => void
}) {
  return (
    <label className="block" title={reset !== undefined ? 'Double click to reset' : undefined}>
      <span className="mb-1 flex justify-between text-xs">
        <span className="text-zinc-600 dark:text-zinc-300">{label}</span>
        <span className="font-mono text-zinc-500 tabular-nums dark:text-zinc-400">
          {format ? format(value) : `${Math.round(value * 100) / 100}${unit}`}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value), true)}
        onDoubleClick={() => reset !== undefined && onChange(reset, false)}
        className="h-1 w-full cursor-pointer accent-purple-500"
      />
    </label>
  )
}

function NumberField({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string
  value: number
  onChange: (v: number) => void
  step?: number
}) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-zinc-200 bg-white/60 px-2 py-1.5 text-xs dark:border-white/10 dark:bg-white/[0.04]">
      <span className="w-4 font-semibold text-zinc-500">{label}</span>
      <input
        type="number"
        value={Math.round(value * 100) / 100}
        step={step}
        onChange={(e) =>
          Number.isFinite(e.target.valueAsNumber) && onChange(e.target.valueAsNumber)
        }
        className="w-full min-w-0 bg-transparent font-mono tabular-nums outline-none"
      />
    </label>
  )
}

function Section({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h4 className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          {title}
        </h4>
        {action}
      </div>
      {children}
    </section>
  )
}

/** "left:45%;opacity:0.5" → a React style object, for the transition tiles. */
function tileStyle(css: string): CSSProperties {
  const style: Record<string, string> = {}
  for (const rule of css.split(';')) {
    const at = rule.indexOf(':')
    if (at < 0) continue
    const key = rule
      .slice(0, at)
      .trim()
      .replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
    style[key] = rule.slice(at + 1).trim()
  }
  return style
}

const linkButton =
  'rounded-md px-2 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-500/10 disabled:opacity-40 dark:text-purple-300'

/**
 * Settings of the selected clip, in tabs: Transform, Filter, Audio and
 * Transition. Tabs that do not apply to the clip are disabled.
 */
export function Inspector({
  tab,
  onTab,
  clip,
  many,
  channel,
  item,
  frame,
  cut,
  onClip,
  onChannel,
  onFilterHover,
  onFilterAll,
  onDetach,
  onTransition,
  onTransitionAll,
  transitionDefaults,
  onTransitionDefaults,
}: Props) {
  const picture = clip && clip.kind !== 'audio'
  const tabs: { id: InspectorTab; label: string; icon: typeof Move; enabled: boolean }[] = [
    { id: 'transform', label: 'Transform', icon: Move, enabled: !!picture },
    { id: 'filter', label: 'Filter', icon: Palette, enabled: !!picture },
    { id: 'audio', label: 'Audio', icon: AudioLines, enabled: !!clip || !!channel },
    { id: 'transition', label: 'Transition', icon: Sparkles, enabled: !!cut || !!picture },
  ]
  const current = tabs.find((t) => t.id === tab)?.enabled
    ? tab
    : (tabs.find((t) => t.enabled)?.id ?? tab)

  return (
    <aside aria-label="Inspector" className="glass flex min-h-0 flex-col rounded-3xl">
      <div
        role="tablist"
        aria-label="Inspector"
        className="grid grid-cols-4 gap-1 border-b border-zinc-200/70 p-2 dark:border-white/10"
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={current === t.id}
            disabled={!t.enabled}
            onClick={() => onTab(t.id)}
            className={cn(
              'flex flex-col items-center gap-1 rounded-xl py-2 text-[11px] font-semibold transition disabled:opacity-30',
              current === t.id
                ? 'bg-purple-500/15 text-purple-700 dark:text-purple-200'
                : 'text-zinc-500 hover:bg-zinc-900/5 dark:text-zinc-400 dark:hover:bg-white/5',
            )}
          >
            <t.icon className="size-4" aria-hidden="true" />
            {t.label}
          </button>
        ))}
      </div>
      <div
        role="tabpanel"
        className="min-h-0 flex-1 [scrollbar-width:thin] space-y-5 overflow-y-auto p-4"
      >
        {clip && (
          <p className="truncate text-sm font-semibold" title={clip.name}>
            {clip.name}
            <span className="ml-2 font-mono text-xs font-normal text-zinc-500 dark:text-zinc-400">
              {formatTime(clip.start)} · {formatTime(clip.duration, { ms: true })}
            </span>
          </p>
        )}
        {many > 1 && (
          <p className="rounded-lg bg-purple-500/10 px-3 py-2 text-xs text-purple-700 dark:text-purple-200">
            {many} clips selected. Settings apply to the first one; split, delete and duplicate
            apply to all.
          </p>
        )}
        {!clip && !channel && (
          <p className="py-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
            Select a clip on the timeline or in the preview to edit it.
          </p>
        )}
        {current === 'transform' && clip && picture && (
          <TransformPanel
            clip={clip}
            item={item}
            frame={frame}
            onChange={(t, live) => onClip({ transform: t }, live)}
          />
        )}
        {current === 'filter' && clip && picture && (
          <FilterPanel
            filter={clip.filter}
            thumb={item?.thumb ?? null}
            onChange={(f, live) => onClip({ filter: f }, live)}
            onHover={onFilterHover}
            onApplyAll={onFilterAll}
          />
        )}
        {current === 'audio' && (
          <AudioPanel
            clip={clip}
            channel={channel}
            item={item}
            onClip={onClip}
            onChannel={onChannel}
            onDetach={onDetach}
          />
        )}
        {current === 'transition' && (
          <TransitionPanel
            cut={cut}
            defaults={transitionDefaults}
            onDefaults={onTransitionDefaults}
            onChange={onTransition}
            onApplyAll={onTransitionAll}
          />
        )}
      </div>
    </aside>
  )
}

/* Transform. */

function TransformPanel({
  clip,
  item,
  frame,
  onChange,
}: {
  clip: VClip
  item: MediaItem | undefined
  frame: Size
  onChange: (t: Transform, live: boolean) => void
}) {
  const t = clip.transform
  const set = (patch: Partial<Transform>, live = false) => onChange({ ...t, ...patch }, live)
  const fill = item?.width ? fillScale(item, frame) : 1
  return (
    <>
      <Section title="Fit">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['Fit', { ...identityTransform, opacity: t.opacity }],
              ['Fill', { ...identityTransform, scale: fill, opacity: t.opacity }],
              ['Reset', identityTransform],
            ] as const
          ).map(([label, value]) => (
            <button
              key={label}
              type="button"
              onClick={() => onChange(value, false)}
              className="rounded-lg border border-zinc-200 py-1.5 text-xs font-semibold hover:border-purple-400 dark:border-white/10"
            >
              {label}
            </button>
          ))}
        </div>
      </Section>
      <Section title="Position">
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="X" value={t.x} onChange={(x) => set({ x })} />
          <NumberField label="Y" value={t.y} onChange={(y) => set({ y })} />
        </div>
      </Section>
      <Slider
        label="Scale"
        value={t.scale}
        min={MIN_SCALE}
        max={Math.min(MAX_SCALE, 4)}
        step={0.01}
        format={(v) => `${Math.round(v * 100)}%`}
        reset={1}
        onChange={(scale, live) => set({ scale }, live)}
      />
      <Slider
        label="Rotation"
        value={t.rotation}
        min={-180}
        max={180}
        step={1}
        unit="°"
        reset={0}
        onChange={(rotation, live) => set({ rotation }, live)}
      />
      <Slider
        label="Opacity"
        value={t.opacity}
        min={0}
        max={1}
        step={0.01}
        format={(v) => `${Math.round(v * 100)}%`}
        reset={1}
        onChange={(opacity, live) => set({ opacity }, live)}
      />
      <div className="flex gap-2">
        <button
          type="button"
          aria-pressed={t.flipX}
          onClick={() => set({ flipX: !t.flipX })}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-semibold',
            t.flipX ? 'border-purple-500 bg-purple-500/10' : 'border-zinc-200 dark:border-white/10',
          )}
        >
          <FlipHorizontal2 className="size-4" aria-hidden="true" /> Flip H
        </button>
        <button
          type="button"
          aria-pressed={t.flipY}
          onClick={() => set({ flipY: !t.flipY })}
          className={cn(
            'flex flex-1 items-center justify-center gap-1.5 rounded-lg border py-1.5 text-xs font-semibold',
            t.flipY ? 'border-purple-500 bg-purple-500/10' : 'border-zinc-200 dark:border-white/10',
          )}
        >
          <FlipVertical2 className="size-4" aria-hidden="true" /> Flip V
        </button>
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        Drag in the preview to move; corners scale; the knob rotates (Shift for 15° steps). Alt
        turns snapping off.
      </p>
    </>
  )
}

/* Filter. */

function FilterPanel({
  filter,
  thumb,
  onChange,
  onHover,
  onApplyAll,
}: {
  filter: FilterSettings
  thumb: string | null
  onChange: (f: FilterSettings, live: boolean) => void
  onHover: (f: FilterSettings | null) => void
  onApplyAll: () => void
}) {
  const setAdjust = (key: keyof Adjustments, value: number, live: boolean) =>
    onChange({ ...filter, adjust: { ...filter.adjust, [key]: value } }, live)
  return (
    <>
      <Section
        title="Presets · 30"
        action={
          <button type="button" className={linkButton} onClick={onApplyAll}>
            Apply to channel
          </button>
        }
      >
        {/* biome-ignore lint/a11y/noStaticElementInteractions: leaving the grid ends the hover preview */}
        <div className="space-y-3" onMouseLeave={() => onHover(null)}>
          {filterGroups.map((group) => (
            <div key={group}>
              <p className="mb-1.5 text-[10px] font-semibold text-zinc-400 uppercase">{group}</p>
              <div className="grid grid-cols-4 gap-1.5">
                {filterPresets
                  .filter((p) => p.group === group)
                  .map((p) => {
                    const active = filter.preset === p.id
                    return (
                      <button
                        key={p.id}
                        type="button"
                        aria-pressed={active}
                        onMouseEnter={() =>
                          onHover({
                            ...filter,
                            preset: p.id,
                            intensity: active ? filter.intensity : 1,
                          })
                        }
                        onFocus={() => onHover({ ...filter, preset: p.id })}
                        onClick={() =>
                          onChange(
                            { ...filter, preset: p.id, intensity: active ? filter.intensity : 1 },
                            false,
                          )
                        }
                        className={cn(
                          'group overflow-hidden rounded-lg border-2 text-left transition',
                          active
                            ? 'border-purple-500'
                            : 'border-transparent hover:border-purple-300',
                        )}
                      >
                        <span
                          className="block aspect-square w-full bg-gradient-to-br from-amber-300 via-rose-400 to-sky-500 bg-cover bg-center"
                          style={{
                            filter: p.css,
                            backgroundImage: thumb ? `url(${thumb})` : undefined,
                          }}
                        />
                        <span className="block truncate px-1 py-0.5 text-[10px] font-medium">
                          {p.name}
                        </span>
                      </button>
                    )
                  })}
              </div>
            </div>
          ))}
        </div>
      </Section>
      <Slider
        label="Intensity"
        value={filter.intensity}
        min={0}
        max={1}
        step={0.01}
        format={(v) => `${Math.round(v * 100)}%`}
        reset={1}
        onChange={(intensity, live) => onChange({ ...filter, intensity }, live)}
      />
      <Section
        title="Adjust"
        action={
          <button
            type="button"
            className={linkButton}
            onClick={() => onChange(defaultFilter, false)}
          >
            <RotateCcw className="mr-1 inline size-3" aria-hidden="true" />
            Reset all
          </button>
        }
      >
        {(Object.keys(noAdjustments) as (keyof Adjustments)[]).map((key) => (
          <Slider
            key={key}
            label={key[0].toUpperCase() + key.slice(1)}
            value={filter.adjust[key]}
            min={-100}
            max={100}
            step={1}
            reset={0}
            onChange={(value, live) => setAdjust(key, value, live)}
          />
        ))}
      </Section>
    </>
  )
}

/* Audio. */

function AudioPanel({
  clip,
  channel,
  item,
  onClip,
  onChannel,
  onDetach,
}: {
  clip: VClip | null
  channel: Channel | undefined
  item: MediaItem | undefined
  onClip: (patch: ClipPatch, live?: boolean) => void
  onChannel: (patch: Partial<Omit<Channel, 'id' | 'kind'>>, live?: boolean) => void
  onDetach: () => void
}) {
  const sounding =
    clip &&
    (clip.kind === 'audio' || (clip.kind === 'video' && item?.hasAudio && !clip.detachAudio))
  const maxFade = clip ? Math.min(10, clip.duration / 2) : 0
  return (
    <>
      {clip?.kind === 'video' && !item?.hasAudio && (
        <p className="rounded-lg bg-zinc-500/10 px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300">
          This video has no sound.
        </p>
      )}
      {clip?.kind === 'video' && clip.detachAudio && (
        <p className="rounded-lg bg-zinc-500/10 px-3 py-2 text-xs text-zinc-600 dark:text-zinc-300">
          The sound of this clip was moved to an audio channel.
        </p>
      )}
      {sounding && clip && (
        <Section title="Clip">
          <Slider
            label="Volume"
            value={clip.gain}
            min={0}
            max={2}
            step={0.01}
            format={(v) =>
              v === 0 ? 'off' : `${v > 1 ? '+' : ''}${(20 * Math.log10(v)).toFixed(1)} dB`
            }
            reset={1}
            onChange={(gain, live) => onClip({ gain }, live)}
          />
          <Slider
            label="Fade in"
            value={clip.fadeIn}
            min={0}
            max={maxFade}
            step={0.05}
            unit=" s"
            reset={0}
            onChange={(fadeIn, live) => onClip({ fadeIn }, live)}
          />
          <Slider
            label="Fade out"
            value={clip.fadeOut}
            min={0}
            max={maxFade}
            step={0.05}
            unit=" s"
            reset={0}
            onChange={(fadeOut, live) => onClip({ fadeOut }, live)}
          />
          {clip.kind === 'video' && (
            <button
              type="button"
              onClick={onDetach}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-purple-400/60 py-2 text-xs font-semibold text-purple-700 hover:bg-purple-500/10 dark:text-purple-200"
            >
              <Unlink className="size-4" aria-hidden="true" />
              Detach audio to its own channel
            </button>
          )}
        </Section>
      )}
      {channel && (
        <Section title={`Channel · ${channel.name}`}>
          <Slider
            label="Volume"
            value={channel.volume}
            min={0}
            max={1.5}
            step={0.01}
            format={(v) => `${Math.round(v * 100)}%`}
            reset={1}
            onChange={(volume, live) => onChannel({ volume }, live)}
          />
          <Slider
            label="Pan"
            value={channel.pan}
            min={-1}
            max={1}
            step={0.01}
            format={(v) =>
              Math.abs(v) < 0.01
                ? 'center'
                : `${Math.round(Math.abs(v) * 100)}% ${v < 0 ? 'L' : 'R'}`
            }
            reset={0}
            onChange={(pan, live) => onChannel({ pan }, live)}
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              aria-pressed={channel.muted}
              onClick={() => onChannel({ muted: !channel.muted })}
              className={cn(
                'rounded-lg border py-1.5 text-xs font-semibold',
                channel.muted
                  ? 'border-pink-500 bg-pink-500/10 text-pink-600'
                  : 'border-zinc-200 dark:border-white/10',
              )}
            >
              {channel.muted ? 'Muted' : 'Mute'}
            </button>
            <button
              type="button"
              aria-pressed={channel.solo}
              onClick={() => onChannel({ solo: !channel.solo })}
              className={cn(
                'rounded-lg border py-1.5 text-xs font-semibold',
                channel.solo
                  ? 'border-amber-500 bg-amber-500/10 text-amber-600'
                  : 'border-zinc-200 dark:border-white/10',
              )}
            >
              Solo
            </button>
          </div>
        </Section>
      )}
    </>
  )
}

/* Transition. */

function TransitionPanel({
  cut,
  defaults,
  onDefaults,
  onChange,
  onApplyAll,
}: {
  cut: { clip: VClip; next: VClip; max: number } | null
  defaults: TransitionDefaults
  onDefaults: (defaults: TransitionDefaults) => void
  onChange: (settings: TransitionSettings | null, live?: boolean) => void
  onApplyAll: (settings: TransitionSettings) => void
}) {
  const current = cut?.clip.transition ?? null
  // Without a transition on this cut, the timing controls set the defaults for the next one.
  const base: TransitionSettings = current ?? { ...defaultTransition, ...defaults }
  const disabled = !cut || cut.max < MIN_TRANSITION
  const max = cut ? Math.max(MIN_TRANSITION, cut.max) : MAX_TRANSITION
  const setTiming = (patch: Partial<TransitionDefaults>, live = false) => {
    const next = { ...base, ...patch }
    onDefaults({ duration: next.duration, easing: next.easing })
    if (current) onChange(next, live)
  }
  const clampDuration = (v: number) =>
    Math.round(Math.min(max, Math.max(MIN_TRANSITION, v)) * 100) / 100

  return (
    <>
      {!cut && (
        <p className="rounded-lg bg-purple-500/10 px-3 py-2 text-xs text-purple-700 dark:text-purple-200">
          Place two clips end to end on a channel, then pick a transition, or drag one onto the ✦
          marker between them.
        </p>
      )}
      {cut && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Between <b className="text-zinc-700 dark:text-zinc-200">{cut.clip.name}</b> and{' '}
          <b className="text-zinc-700 dark:text-zinc-200">{cut.next.name}</b>
        </p>
      )}

      <Section
        title={current ? 'Timing' : 'Timing · for new transitions'}
        action={
          <span className="font-mono text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
            max {max.toFixed(1)} s
          </span>
        }
      >
        <div className="flex items-center gap-3">
          <input
            type="range"
            aria-label="Transition duration"
            min={MIN_TRANSITION}
            max={max}
            step={0.05}
            value={Math.min(base.duration, max)}
            onChange={(e) => setTiming({ duration: Number(e.target.value) }, true)}
            className="h-1 flex-1 cursor-pointer accent-purple-500"
          />
          <label className="flex w-20 items-center rounded-lg border border-zinc-200 bg-white/60 px-2 py-1 text-xs dark:border-white/10 dark:bg-white/[0.04]">
            <span className="sr-only">Duration in seconds</span>
            <input
              type="number"
              min={MIN_TRANSITION}
              max={max}
              step={0.1}
              value={Math.round(base.duration * 100) / 100}
              onChange={(e) =>
                Number.isFinite(e.target.valueAsNumber) &&
                setTiming({ duration: clampDuration(e.target.valueAsNumber) })
              }
              className="w-full min-w-0 bg-transparent font-mono tabular-nums outline-none"
            />
            <span className="text-zinc-400">s</span>
          </label>
        </div>
        <div className="grid grid-cols-6 gap-1">
          {durationPresets.map((d) => (
            <button
              key={d}
              type="button"
              disabled={d > max + 1e-6}
              aria-pressed={Math.abs(base.duration - d) < 0.01}
              onClick={() => setTiming({ duration: d })}
              className={cn(
                'rounded-md border py-1 font-mono text-[11px] font-semibold disabled:opacity-30',
                Math.abs(base.duration - d) < 0.01
                  ? 'border-purple-500 bg-purple-500/10 text-purple-700 dark:text-purple-200'
                  : 'border-zinc-200 hover:border-purple-300 dark:border-white/10',
              )}
            >
              {d}s
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {easings.map((e) => (
            <button
              key={e.value}
              type="button"
              aria-pressed={base.easing === e.value}
              onClick={() => setTiming({ easing: e.value })}
              className={cn(
                'rounded-lg border py-1.5 text-xs font-semibold',
                base.easing === e.value
                  ? 'border-purple-500 bg-purple-500/10'
                  : 'border-zinc-200 dark:border-white/10',
              )}
            >
              {e.label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Half of the transition runs into each clip, so it can be as long as the shorter clip
          {cut ? ` (here ${max.toFixed(1)} s)` : ''}. Longer is smoother; you can also drag the
          edges of the band on the timeline.
        </p>
      </Section>

      <Section
        title="Transitions · 30"
        action={
          <div className="flex">
            <button
              type="button"
              className={linkButton}
              disabled={!current}
              onClick={() => onChange(null)}
            >
              None
            </button>
            <button
              type="button"
              className={linkButton}
              disabled={!cut}
              onClick={() => onApplyAll(base)}
            >
              Apply to channel
            </button>
          </div>
        }
      >
        {transitionGroups.map((group) => (
          <div key={group}>
            <p className="mb-1.5 text-[10px] font-semibold text-zinc-400 uppercase">{group}</p>
            <div className="grid grid-cols-4 gap-1.5">
              {transitions
                .filter((x) => x.group === group)
                .map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    draggable
                    onDragStart={(e) => startDrag(e, { type: 'transition', id: x.id })}
                    onDragEnd={endDrag}
                    aria-pressed={current?.id === x.id}
                    disabled={disabled}
                    title={`${x.name}. Click to apply, or drag onto a cut.`}
                    onClick={() => onChange({ ...base, id: x.id })}
                    className={cn(
                      'overflow-hidden rounded-lg border-2 text-left transition disabled:cursor-grab disabled:opacity-70',
                      current?.id === x.id
                        ? 'border-purple-500'
                        : 'border-transparent hover:border-purple-300',
                    )}
                  >
                    <span className="relative block aspect-[4/3] w-full overflow-hidden bg-gradient-to-br from-indigo-600 to-violet-800">
                      <span
                        className="absolute inset-0 bg-gradient-to-br from-pink-500 to-amber-400"
                        style={tileStyle(x.tile)}
                      />
                    </span>
                    <span className="block truncate px-1 py-0.5 text-[10px] font-medium">
                      {x.name}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        ))}
      </Section>
    </>
  )
}
