import { cn } from '@/lib/cn'
import { Section, Slider } from './controls'
import {
  type InAnimation,
  inAnimations,
  type LoopAnimation,
  loopAnimations,
  MAX_ANIMATION,
  type TextAnimation,
  type TextData,
} from './text'

interface Props {
  data: TextData
  /** Seconds the clip lasts: in and out share it. */
  duration: number
  onChange: (data: TextData, live: boolean) => void
  /** Loops an animation on the preview while its tile is hovered; null when the pointer leaves. */
  onTry: (data: TextData | null) => void
}

function Tiles<T extends string>({
  items,
  value,
  onPick,
  onHover,
}: {
  items: { id: T; name: string }[]
  value: T
  onPick: (id: T) => void
  onHover: (id: T | null) => void
}) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: leaving the grid ends the try-out
    <div className="grid grid-cols-3 gap-1.5" onMouseLeave={() => onHover(null)}>
      {items.map((a) => (
        <button
          key={a.id}
          type="button"
          aria-pressed={value === a.id}
          onMouseEnter={() => onHover(a.id)}
          onFocus={() => onHover(a.id)}
          onBlur={() => onHover(null)}
          onClick={() => onPick(a.id)}
          className={cn(
            'rounded-lg border px-1 py-2 text-[11px] font-semibold transition',
            value === a.id
              ? 'border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-200'
              : 'border-zinc-200 hover:border-purple-300 hover:bg-purple-500/5 dark:border-white/10',
          )}
        >
          {a.name}
        </button>
      ))}
    </div>
  )
}

/** The Animate tab: how a text comes in, goes out, and moves in between. */
export function AnimatePanel({ data, duration, onChange, onTry }: Props) {
  const a = data.animation
  const set = (patch: Partial<TextAnimation>, live = false) =>
    onChange({ ...data, animation: { ...a, ...patch } }, live)
  const tryWith = (patch: Partial<TextAnimation> | null) =>
    onTry(patch ? { ...data, animation: { ...a, ...patch } } : null)
  const longest = Math.max(0.1, Math.min(MAX_ANIMATION, duration / 2))
  return (
    <>
      <Section title="In">
        <Tiles<InAnimation>
          items={inAnimations}
          value={a.in}
          onPick={(id) => set({ in: id })}
          onHover={(id) => tryWith(id ? { in: id, out: 'none' } : null)}
        />
        {a.in !== 'none' && (
          <Slider
            label="Duration"
            value={Math.min(a.inDuration, longest)}
            min={0.1}
            max={longest}
            step={0.05}
            format={(v) => `${v.toFixed(2)}s`}
            reset={0.5}
            onChange={(inDuration, live) => set({ inDuration }, live)}
          />
        )}
      </Section>
      <Section title="Out">
        <Tiles<InAnimation>
          items={inAnimations}
          value={a.out}
          onPick={(id) => set({ out: id })}
          onHover={(id) => tryWith(id ? { out: id, in: 'none' } : null)}
        />
        {a.out !== 'none' && (
          <Slider
            label="Duration"
            value={Math.min(a.outDuration, longest)}
            min={0.1}
            max={longest}
            step={0.05}
            format={(v) => `${v.toFixed(2)}s`}
            reset={0.4}
            onChange={(outDuration, live) => set({ outDuration }, live)}
          />
        )}
      </Section>
      <Section title="Loop">
        <Tiles<LoopAnimation>
          items={loopAnimations}
          value={a.loop}
          onPick={(id) => set({ loop: id })}
          onHover={(id) => tryWith(id ? { loop: id } : null)}
        />
        {a.loop !== 'none' && a.loop !== 'highlight' && (
          <Slider
            label="Speed"
            value={a.loopSpeed}
            min={0.2}
            max={4}
            step={0.05}
            format={(v) => `${v.toFixed(2)}×`}
            reset={1}
            onChange={(loopSpeed, live) => set({ loopSpeed }, live)}
          />
        )}
        {a.loop === 'highlight' && (
          <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
            Lights up each word as it is spoken.{' '}
            {data.words
              ? 'Word times come from the AI captions.'
              : 'Without AI word times, the words share the clip evenly by length.'}{' '}
            Pick the color in the Text tab.
          </p>
        )}
      </Section>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        Hover a tile to watch it on the preview. The ramps at the ends of the clip on the timeline
        show the in and out lengths.
      </p>
    </>
  )
}
