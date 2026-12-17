import {
  ChevronDown,
  ChevronUp,
  Dices,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  Trash2,
  WandSparkles,
} from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { Section, Slider } from './controls'
import {
  type EffectInstance,
  effectById,
  effectGroups,
  effects,
  formatParam,
  MAX_CLIP_EFFECTS,
  MAX_SPEED,
  MIN_SPEED,
  newEffect,
} from './effects'
import type { VClip } from './project'

interface Props {
  clip: VClip
  onChange: (effects: EffectInstance[], live: boolean) => void
  /** Copies this clip's effects to every picture clip on its channel. */
  onApplyToChannel: () => void
}

/** A <select> of every effect, by group. */
function EffectSelect({
  value,
  label,
  onChange,
  disabled,
}: {
  value: string
  label: string
  onChange: (id: string) => void
  disabled?: boolean
}) {
  return (
    <label className="block min-w-0 flex-1">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        className="w-full rounded-xl border border-zinc-200 bg-white/70 px-2.5 py-2 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-purple-500 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.06]"
      >
        {value === '' && <option value="">{label}…</option>}
        {effectGroups.map((g) => (
          <optgroup key={g} label={g}>
            {effects
              .filter((e) => e.group === g)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </label>
  )
}

/**
 * Settings of an effect segment (one effect, for every channel below it),
 * or the effects stacked on a picture clip (up to MAX_CLIP_EFFECTS, applied
 * top to bottom).
 */
export function EffectPanel({ clip, onChange, onApplyToChannel }: Props) {
  const list = clip.effects ?? []
  const [open, setOpen] = useState(0)
  const set = (i: number, fx: EffectInstance, live = false) =>
    onChange(
      list.map((x, k) => (k === i ? fx : x)),
      live,
    )

  if (clip.kind === 'effect') {
    const fx = list[0]
    return (
      <>
        <Section title="Effect">
          <EffectSelect
            label="Effect"
            value={fx?.id ?? ''}
            onChange={(id) => {
              const next = newEffect(id, fx?.seed)
              onChange(
                [
                  fx
                    ? { ...next, fadeIn: fx.fadeIn, fadeOut: fx.fadeOut, intensity: fx.intensity }
                    : next,
                ],
                false,
              )
            }}
          />
          <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
            Changes every channel below this effect channel for the length of the segment. Move the
            channel to choose what it covers.
          </p>
        </Section>
        {fx && (
          <EffectEditor fx={fx} length={clip.duration} onChange={(f, live) => set(0, f, live)} />
        )}
      </>
    )
  }

  const full = list.length >= MAX_CLIP_EFFECTS
  return (
    <Section title={`Clip effects ${list.length}/${MAX_CLIP_EFFECTS}`}>
      {list.length === 0 && (
        <p className="rounded-xl border border-dashed border-purple-400/50 bg-purple-500/5 p-3 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300">
          <WandSparkles className="mr-1 inline size-3.5 text-purple-500" aria-hidden="true" />
          Effects here change this clip only. Pick one below, or drag one from the Effects library
          onto the clip.
        </p>
      )}
      <ul className="space-y-2">
        {list.map((fx, i) => {
          const def = effectById(fx.id)
          const expanded = open === i
          return (
            <li
              key={fx.key}
              className={cn(
                'rounded-xl border transition',
                expanded
                  ? 'border-purple-400/60 bg-purple-500/5'
                  : 'border-zinc-200 dark:border-white/10',
              )}
            >
              <div className="flex items-center gap-1 p-1.5">
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? -1 : i)}
                  aria-expanded={expanded}
                  className={cn(
                    'min-w-0 flex-1 truncate rounded-lg px-1.5 py-1 text-left text-xs font-semibold',
                    !fx.enabled && 'text-zinc-400 line-through',
                  )}
                >
                  {i + 1}. {def?.name ?? fx.id}
                  <span className="ml-1.5 font-normal text-zinc-500 dark:text-zinc-400">
                    {def?.group}
                  </span>
                </button>
                <IconButton
                  label={fx.enabled ? 'Turn off' : 'Turn on'}
                  onClick={() => set(i, { ...fx, enabled: !fx.enabled })}
                >
                  {fx.enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                </IconButton>
                <IconButton
                  label="Move up"
                  disabled={i === 0}
                  onClick={() => {
                    const next = [...list]
                    ;[next[i - 1], next[i]] = [next[i], next[i - 1]]
                    onChange(next, false)
                    setOpen(i - 1)
                  }}
                >
                  <ChevronUp className="size-3.5" />
                </IconButton>
                <IconButton
                  label="Move down"
                  disabled={i === list.length - 1}
                  onClick={() => {
                    const next = [...list]
                    ;[next[i + 1], next[i]] = [next[i], next[i + 1]]
                    onChange(next, false)
                    setOpen(i + 1)
                  }}
                >
                  <ChevronDown className="size-3.5" />
                </IconButton>
                <IconButton
                  label="Remove effect"
                  danger
                  onClick={() => {
                    onChange(
                      list.filter((_, k) => k !== i),
                      false,
                    )
                    setOpen(-1)
                  }}
                >
                  <Trash2 className="size-3.5" />
                </IconButton>
              </div>
              {expanded && (
                <div className="space-y-4 border-t border-zinc-200/70 p-3 dark:border-white/10">
                  <EffectEditor
                    fx={fx}
                    length={clip.duration}
                    onChange={(f, live) => set(i, f, live)}
                  />
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <div className="flex items-center gap-2">
        <Plus className="size-4 shrink-0 text-purple-500" aria-hidden="true" />
        <EffectSelect
          label={full ? `Up to ${MAX_CLIP_EFFECTS} effects per clip` : 'Add an effect'}
          value=""
          disabled={full}
          onChange={(id) => {
            onChange([...list, newEffect(id, list.length + 1)], false)
            setOpen(list.length)
          }}
        />
      </div>
      {list.length > 0 && (
        <button
          type="button"
          onClick={onApplyToChannel}
          className="w-full rounded-xl border border-zinc-200 py-2 text-xs font-semibold transition hover:border-purple-300 hover:bg-purple-500/5 dark:border-white/10"
        >
          Use these effects on every clip of the channel
        </button>
      )}
    </Section>
  )
}

function IconButton({
  label,
  onClick,
  disabled,
  danger,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  danger?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'grid size-6 shrink-0 place-items-center rounded-md text-zinc-500 transition disabled:opacity-25 dark:text-zinc-400',
        danger
          ? 'hover:bg-red-500/10 hover:text-red-500'
          : 'hover:bg-purple-500/10 hover:text-purple-600',
      )}
    >
      {children}
    </button>
  )
}

/** Sliders of one effect: strength, speed, its own settings, fades, variation. */
function EffectEditor({
  fx,
  length,
  onChange,
}: {
  fx: EffectInstance
  length: number
  onChange: (fx: EffectInstance, live: boolean) => void
}) {
  const def = effectById(fx.id)
  if (!def) return null
  const fadeMax = Math.max(0.1, Math.round((length / 2) * 10) / 10)
  return (
    <Section
      title="Settings"
      action={
        <button
          type="button"
          onClick={() => {
            const fresh = newEffect(fx.id, fx.seed)
            onChange({ ...fresh, key: fx.key, enabled: fx.enabled }, false)
          }}
          className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-zinc-900/5 dark:hover:bg-white/5"
        >
          <RotateCcw className="size-3" aria-hidden="true" />
          Reset
        </button>
      }
    >
      <Slider
        label="Intensity"
        value={fx.intensity}
        min={0}
        max={1}
        step={0.01}
        format={(v) => `${Math.round(v * 100)}%`}
        reset={1}
        onChange={(v, live) => onChange({ ...fx, intensity: v }, live)}
      />
      <Slider
        label="Speed"
        value={fx.speed}
        min={MIN_SPEED}
        max={MAX_SPEED}
        step={0.05}
        format={(v) => `${v.toFixed(2)}×`}
        reset={1}
        onChange={(v, live) => onChange({ ...fx, speed: v }, live)}
      />
      {def.params.map((p, i) => (
        <Slider
          key={p.label}
          label={p.label}
          value={fx.params[i] ?? p.default}
          min={p.min}
          max={p.max}
          step={p.step}
          format={(v) => formatParam(p, v, def.id)}
          reset={p.default}
          onChange={(v, live) =>
            onChange(
              {
                ...fx,
                params: def.params.map((d, k) => (k === i ? v : (fx.params[k] ?? d.default))),
              },
              live,
            )
          }
        />
      ))}
      <div className="grid grid-cols-2 gap-3">
        <Slider
          label="Fade in"
          value={Math.min(fx.fadeIn, fadeMax)}
          min={0}
          max={fadeMax}
          step={0.05}
          format={(v) => `${v.toFixed(2)}s`}
          reset={0}
          onChange={(v, live) => onChange({ ...fx, fadeIn: v }, live)}
        />
        <Slider
          label="Fade out"
          value={Math.min(fx.fadeOut, fadeMax)}
          min={0}
          max={fadeMax}
          step={0.05}
          format={(v) => `${v.toFixed(2)}s`}
          reset={0}
          onChange={(v, live) => onChange({ ...fx, fadeOut: v }, live)}
        />
      </div>
      <button
        type="button"
        onClick={() => onChange({ ...fx, seed: Math.floor(Math.random() * 1000) }, false)}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 py-1.5 text-xs font-semibold transition hover:border-purple-300 hover:bg-purple-500/5 dark:border-white/10"
        title="A different random pattern (glitches, particles, scratches)"
      >
        <Dices className="size-3.5" aria-hidden="true" />
        Shuffle variation
      </button>
    </Section>
  )
}
