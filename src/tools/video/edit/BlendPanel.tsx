import { Check, ChevronDown } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { Section, Slider } from './controls'
import { type BlendMode, blendById, blendGroups, blendModes } from './mask'

interface Props {
  opacity: number
  blend: BlendMode
  onOpacity: (opacity: number, live: boolean) => void
  onBlend: (blend: BlendMode) => void
  /** Tries a mode on the preview while it is hovered; null when the pointer leaves. */
  onHover: (blend: BlendMode | null) => void
  onApplyToChannel: () => void
  /** Keyframe button of the opacity. */
  opacityKey?: ReactNode
}

/** Opacity and blend mode, side by side as in every layer panel. */
export function BlendPanel({
  opacity,
  blend,
  onOpacity,
  onBlend,
  onHover,
  onApplyToChannel,
  opacityKey,
}: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const current = blendById(blend)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) {
        setOpen(false)
        onHover(null)
      }
    }
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      onHover(null)
    }
    window.addEventListener('pointerdown', close)
    window.addEventListener('keydown', onEscape)
    return () => {
      window.removeEventListener('pointerdown', close)
      window.removeEventListener('keydown', onEscape)
    }
  }, [open, onHover])

  return (
    <Section
      title="Opacity & blend"
      action={
        <button
          type="button"
          onClick={onApplyToChannel}
          title="Every picture on this channel gets this opacity and blend mode"
          className="rounded-md px-2 py-1 text-xs font-semibold text-purple-700 hover:bg-purple-500/10 dark:text-purple-300"
        >
          Apply to channel
        </button>
      }
    >
      <Slider
        label="Opacity"
        value={opacity}
        min={0}
        max={1}
        step={0.01}
        format={(v) => `${Math.round(v * 100)}%`}
        reset={1}
        onChange={onOpacity}
        keyframe={opacityKey}
      />
      <div ref={ref} className="relative">
        <span className="mb-1 block text-xs text-zinc-600 dark:text-zinc-300">Blend</span>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => {
            setOpen((o) => !o)
            onHover(null)
          }}
          className="flex w-full items-center gap-2 rounded-xl border border-zinc-200 bg-white/70 px-3 py-2 text-left text-sm dark:border-white/10 dark:bg-white/[0.06]"
        >
          <span className="font-semibold">{current.name}</span>
          <span className="min-w-0 flex-1 truncate text-xs text-zinc-500 dark:text-zinc-400">
            {current.hint}
          </span>
          <ChevronDown className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
        </button>
        {open && (
          <div
            role="listbox"
            aria-label="Blend mode"
            onMouseLeave={() => onHover(null)}
            className="absolute top-full right-0 left-0 z-30 mt-1 max-h-80 overflow-y-auto rounded-xl border border-zinc-200 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-zinc-900"
          >
            {blendGroups.map((group) => (
              <div key={group}>
                <p className="px-2 pt-2 pb-1 text-[10px] font-semibold text-zinc-400 uppercase">
                  {group}
                </p>
                {blendModes
                  .filter((b) => b.group === group)
                  .map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      role="option"
                      aria-selected={b.id === blend}
                      onMouseEnter={() => onHover(b.id)}
                      onFocus={() => onHover(b.id)}
                      onClick={() => {
                        onBlend(b.id)
                        onHover(null)
                        setOpen(false)
                      }}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-purple-500/10',
                        b.id === blend && 'bg-purple-500/10',
                      )}
                    >
                      <span className="w-24 shrink-0 text-sm font-semibold">{b.name}</span>
                      <span className="min-w-0 flex-1 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                        {b.hint}
                      </span>
                      {b.id === blend && (
                        <Check className="size-4 text-purple-500" aria-hidden="true" />
                      )}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        )}
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        Hover a mode to see it on the preview. It mixes this clip with every channel under it.
      </p>
    </Section>
  )
}
