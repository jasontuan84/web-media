import {
  Activity,
  AudioLines,
  FlipHorizontal2,
  FlipVertical2,
  Gauge,
  Move,
  Palette,
  ScanFace,
  SlidersHorizontal,
  Sparkles,
  SquareDashed,
  Type,
  Unlink,
  WandSparkles,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { cn } from '@/lib/cn'
import { formatTime } from '../../audio/split/split'
import { type AdjustControls, AdjustPanel } from './AdjustPanel'
import { AnimatePanel } from './AnimatePanel'
import { BlendPanel } from './BlendPanel'
import { NumberField, Section, Slider } from './controls'
import { endDrag, startDrag } from './dnd'
import { EffectPanel } from './EffectPanel'
import type { EffectInstance } from './effects'
import { type FilterSettings, filterGroups, filterPresets } from './filters'
import { Diamond, type KeyControls, KeyframeBar } from './KeyframeControls'
import { MaskPanel } from './MaskPanel'
import type { BlendMode } from './mask'
import type { MediaItem } from './media'
import type { Channel, ClipPatch, VClip } from './project'
import { type RemoveBgControls, RemoveBgPanel } from './RemoveBgPanel'
import { SpeedPanel } from './SpeedPanel'
import { TextPanel } from './TextPanel'
import type { TextData } from './text'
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

export type InspectorTab =
  | 'text'
  | 'transform'
  | 'animate'
  | 'filter'
  | 'adjust'
  | 'background'
  | 'mask'
  | 'effect'
  | 'audio'
  | 'speed'
  | 'transition'

/** What the Text and Animate tabs need from the editor. */
export interface TextControls {
  onChange: (data: TextData, live: boolean) => void
  onApplyToChannel: () => void
  onSaveStyle: () => void
  onTry: (data: TextData | null) => void
  palette: string[]
  /** Shows the clips under this text only through its letters. */
  onFillBelow: () => void
}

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
  /** Missing when no clip is selected. */
  removeBg?: RemoveBgControls
  onEffects: (effects: EffectInstance[], live: boolean) => void
  onEffectsToChannel: () => void
  text: TextControls
  layer: LayerControls
  /** Keyframes at the playhead, or null with no single picture clip. */
  keys: KeyControls | null
  adjust: AdjustControls
  onSpeed: (speed: number, live: boolean) => void
}

/** What the blend and mask controls need from the editor. */
export interface LayerControls {
  /** Images and videos of the bin, to mask with. */
  media: MediaItem[]
  /** The visual channel right above the clip's, or null. */
  channelAbove: string | null
  onBlendHover: (blend: BlendMode | null) => void
  onLayerToChannel: () => void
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
  removeBg,
  onEffects,
  onEffectsToChannel,
  text,
  layer,
  keys,
  adjust,
  onSpeed,
}: Props) {
  const isText = clip?.kind === 'text' && !!clip.text
  const picture = clip && clip.kind !== 'audio' && clip.kind !== 'effect'
  const media = picture && !isText
  const textTabs: { id: InspectorTab; label: string; icon: typeof Move; enabled: boolean }[] = [
    { id: 'text', label: 'Text', icon: Type, enabled: true },
    { id: 'transform', label: 'Transform', icon: Move, enabled: true },
    { id: 'animate', label: 'Animate', icon: Activity, enabled: true },
    { id: 'mask', label: 'Mask', icon: SquareDashed, enabled: true },
    { id: 'effect', label: 'Effects', icon: WandSparkles, enabled: true },
    { id: 'transition', label: 'Transition', icon: Sparkles, enabled: !!cut || !!picture },
  ]
  const mediaTabs: { id: InspectorTab; label: string; icon: typeof Move; enabled: boolean }[] = [
    { id: 'transform', label: 'Transform', icon: Move, enabled: !!media },
    { id: 'filter', label: 'Filter', icon: Palette, enabled: !!media },
    {
      id: 'adjust',
      label: 'Adjust',
      icon: SlidersHorizontal,
      enabled: !!media || clip?.kind === 'effect',
    },
    { id: 'background', label: 'Remove BG', icon: ScanFace, enabled: !!media },
    { id: 'mask', label: 'Mask', icon: SquareDashed, enabled: !!media },
    {
      id: 'effect',
      label: 'Effects',
      icon: WandSparkles,
      enabled: !!clip && clip.kind !== 'audio',
    },
    {
      id: 'audio',
      label: 'Audio',
      icon: AudioLines,
      enabled: clip ? clip.kind !== 'effect' : !!channel && channel.kind !== 'effect',
    },
    {
      id: 'speed',
      label: 'Speed',
      icon: Gauge,
      enabled: clip?.kind === 'video' || clip?.kind === 'audio',
    },
    { id: 'transition', label: 'Transition', icon: Sparkles, enabled: !!cut || !!picture },
  ]
  const tabs = isText ? textTabs : mediaTabs
  const current = tabs.find((t) => t.id === tab)?.enabled
    ? tab
    : (tabs.find((t) => t.enabled)?.id ?? tab)

  return (
    // A container: the tabs drop their labels when the Inspector is dragged narrow.
    <aside aria-label="Inspector" className="glass @container flex min-h-0 flex-col rounded-2xl">
      <div
        role="tablist"
        aria-label="Inspector"
        className="grid gap-0.5 border-b border-zinc-200/70 p-1.5 dark:border-white/10"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      >
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={current === t.id}
            disabled={!t.enabled}
            onClick={() => onTab(t.id)}
            title={t.label}
            className={cn(
              'flex h-8 items-center justify-center gap-1.5 rounded-lg px-1 text-[11px] leading-none font-semibold whitespace-nowrap transition disabled:opacity-30 pointer-coarse:h-10',
              current === t.id
                ? 'bg-purple-500/15 text-purple-700 dark:text-purple-200'
                : 'text-zinc-500 hover:bg-zinc-900/5 dark:text-zinc-400 dark:hover:bg-white/5',
            )}
          >
            <t.icon className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="sr-only @xl:not-sr-only">{t.label}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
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
          <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            Select a clip on the timeline or in the preview to edit it.
          </p>
        )}
        {current === 'text' && clip?.text && (
          <TextPanel
            data={clip.text}
            onChange={text.onChange}
            onApplyToChannel={text.onApplyToChannel}
            onSaveStyle={text.onSaveStyle}
            palette={text.palette}
            onFillBelow={text.onFillBelow}
          />
        )}
        {current === 'animate' && clip?.text && (
          <AnimatePanel
            data={clip.text}
            duration={clip.duration}
            onChange={text.onChange}
            onTry={text.onTry}
          />
        )}
        {current === 'transform' && clip && picture && (
          <TransformPanel
            clip={clip}
            item={item}
            frame={frame}
            natural={isText}
            onChange={(t, live) => onClip({ transform: t }, live)}
            keys={keys}
          />
        )}
        {current === 'transform' && clip && picture && (
          <BlendPanel
            opacity={clip.transform.opacity}
            blend={clip.blend ?? 'normal'}
            onOpacity={(opacity, live) =>
              onClip({ transform: { ...clip.transform, opacity } }, live)
            }
            onBlend={(blend) => onClip({ blend })}
            onHover={layer.onBlendHover}
            opacityKey={<Diamond keys={keys} track="opacity" label="opacity" />}
            onApplyToChannel={layer.onLayerToChannel}
          />
        )}
        {current === 'mask' && clip && picture && (
          <MaskPanel
            key={clip.id}
            mask={clip.mask}
            onChange={(mask, live) => onClip({ mask }, live)}
            media={layer.media}
            channelAbove={layer.channelAbove}
            isText={isText}
            keys={keys}
          />
        )}
        {current === 'filter' && clip && media && (
          <FilterPanel
            filter={clip.filter}
            thumb={item?.thumb ?? null}
            onChange={(f, live) => onClip({ filter: f }, live)}
            onHover={onFilterHover}
            onApplyAll={onFilterAll}
            onAdjust={() => onTab('adjust')}
          />
        )}
        {current === 'adjust' && clip && (media || clip.kind === 'effect') && (
          <AdjustPanel
            color={clip.color}
            onChange={(color, live) => onClip({ color }, live)}
            keys={keys}
            layer={clip.kind === 'effect'}
            {...adjust}
          />
        )}
        {current === 'background' && clip && media && removeBg && (
          <RemoveBgPanel
            key={clip.id}
            clip={clip}
            onChange={(background, live) => onClip({ background }, live)}
            {...removeBg}
          />
        )}
        {current === 'effect' && clip && clip.kind !== 'audio' && (
          <EffectPanel
            key={clip.id}
            clip={clip}
            onChange={onEffects}
            onApplyToChannel={onEffectsToChannel}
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
        {current === 'speed' && clip && (clip.kind === 'video' || clip.kind === 'audio') && (
          <SpeedPanel
            clip={clip}
            sounding={clip.kind === 'audio' || (!!item?.hasAudio && !clip.detachAudio)}
            onSpeed={onSpeed}
            onKeepPitch={(keepPitch) => onClip({ keepPitch })}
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
  natural,
  onChange,
  keys,
}: {
  clip: VClip
  item: MediaItem | undefined
  frame: Size
  /** Text: drawn at its own size, so Fit and Fill mean nothing. */
  natural: boolean
  onChange: (t: Transform, live: boolean) => void
  keys: KeyControls | null
}) {
  const t = clip.transform
  const set = (patch: Partial<Transform>, live = false) => onChange({ ...t, ...patch }, live)
  const fill = item?.width ? fillScale(item, frame) : 1
  return (
    <>
      <KeyframeBar
        keys={keys}
        tracks={['position', 'scale', 'rotation', 'opacity']}
        what="transform"
      />
      <Section title={natural ? 'Place' : 'Fit'}>
        <div className="grid grid-cols-3 gap-2">
          {(natural
            ? ([
                ['Center', { ...t, x: 0, y: 0 }],
                ['Center X', { ...t, x: 0 }],
                ['Reset', identityTransform],
              ] as const)
            : ([
                ['Fit', { ...identityTransform, opacity: t.opacity }],
                ['Fill', { ...identityTransform, scale: fill, opacity: t.opacity }],
                ['Reset', identityTransform],
              ] as const)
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
      <Section title="Position" action={<Diamond keys={keys} track="position" label="position" />}>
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
        keyframe={<Diamond keys={keys} track="scale" label="scale" />}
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
        keyframe={<Diamond keys={keys} track="rotation" label="rotation" />}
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
  onAdjust,
}: {
  filter: FilterSettings
  thumb: string | null
  onChange: (f: FilterSettings, live: boolean) => void
  onHover: (f: FilterSettings | null) => void
  onApplyAll: () => void
  onAdjust: () => void
}) {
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
      <button type="button" className={linkButton} onClick={onAdjust}>
        Fine-tune light and color in Adjust →
      </button>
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
