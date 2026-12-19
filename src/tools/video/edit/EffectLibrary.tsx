import { Plus, Search, SlidersHorizontal, WandSparkles } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { endDrag, startDrag } from './dnd'
import { type EffectDef, type EffectGroup, effectGroups, effects } from './effects'
import { ADJUSTMENT_ID } from './project'
import { effectThumbs, THUMB_SIZE } from './render/effectThumbs'

interface Props {
  /** Adds the effect as a segment at the playhead. */
  onAdd: (effectId: string) => void
  /** Puts the effect on the selected picture clip; missing when none is selected. */
  onApplyToClip?: (effectId: string) => void
  /** Tries the effect on the preview while hovered (null when the pointer leaves). */
  onHover: (effectId: string | null) => void
}

/**
 * The effects as tiles that play when hovered. Drag one onto the
 * timeline (an effect channel, a new one, or a single clip), or press + to
 * add it at the playhead.
 */
export function EffectLibrary({ onAdd, onApplyToClip, onHover }: Props) {
  const [group, setGroup] = useState<EffectGroup | 'All'>('All')
  const [query, setQuery] = useState('')
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return effects.filter(
      (e) =>
        (group === 'All' || e.group === group) &&
        (!q || e.name.toLowerCase().includes(q) || e.group.toLowerCase().includes(q)),
    )
  }, [group, query])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="space-y-2 border-b border-zinc-200/70 p-2 dark:border-white/10">
        <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white/60 px-2.5 py-1.5 text-xs dark:border-white/10 dark:bg-white/[0.04]">
          <Search className="size-3.5 text-zinc-400" aria-hidden="true" />
          <span className="sr-only">Search effects</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search effects…"
            className="w-full min-w-0 bg-transparent outline-none"
          />
        </label>
        <div role="tablist" aria-label="Effect group" className="flex flex-wrap gap-1">
          {(['All', ...effectGroups] as const).map((g) => (
            <button
              key={g}
              type="button"
              role="tab"
              aria-selected={group === g}
              onClick={() => setGroup(g)}
              className={cn(
                'rounded-full px-2 py-0.5 text-[11px] font-semibold transition',
                group === g
                  ? 'bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-sm'
                  : 'bg-zinc-900/5 text-zinc-500 hover:text-purple-600 dark:bg-white/5 dark:text-zinc-400',
              )}
            >
              {g}
            </button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {(group === 'All' || query) &&
          'adjustment layer color grade'.includes(query.trim().toLowerCase()) && (
            <AdjustmentTile onAdd={onAdd} />
          )}
        {shown.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No effect matches “{query}”.
          </p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5">
            {shown.map((def) => (
              <EffectTile
                key={def.id}
                def={def}
                onAdd={onAdd}
                onApplyToClip={onApplyToClip}
                onHover={onHover}
              />
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          Drag onto the timeline: on an effect channel it changes every channel below it; on a clip
          it changes that clip only.
        </p>
      </div>
    </div>
  )
}

/** An adjustment layer: a segment that only grades the channels below it (Adjust tab). */
function AdjustmentTile({ onAdd }: { onAdd: Props['onAdd'] }) {
  return (
    <ul className="mb-2">
      <li
        draggable
        onDragStart={(e) => startDrag(e, { type: 'effect', id: ADJUSTMENT_ID })}
        onDragEnd={endDrag}
        title="Adjustment layer: grades every channel below it. Drag onto the timeline."
        className="flex cursor-grab items-center gap-2.5 rounded-xl border border-zinc-200/80 bg-white/50 p-2 transition hover:border-purple-400 active:cursor-grabbing dark:border-white/10 dark:bg-white/[0.03]"
      >
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-sky-500 via-violet-500 to-amber-400 text-white">
          <SlidersHorizontal className="size-4" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold">Adjustment layer</span>
          <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
            One grade for every channel below
          </span>
        </span>
        <button
          type="button"
          onClick={() => onAdd(ADJUSTMENT_ID)}
          aria-label="Add an adjustment layer at the playhead"
          title="Add at the playhead"
          className="grid size-7 place-items-center rounded-md bg-zinc-900/5 hover:bg-purple-500 hover:text-white dark:bg-white/10"
        >
          <Plus className="size-3.5" aria-hidden="true" />
        </button>
      </li>
    </ul>
  )
}

function EffectTile({
  def,
  onAdd,
  onApplyToClip,
  onHover,
}: {
  def: EffectDef
  onAdd: Props['onAdd']
  onApplyToClip: Props['onApplyToClip']
  onHover: Props['onHover']
}) {
  const [thumb, setThumb] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    // Stills are made one per frame, so opening the tab never stalls.
    const id = requestAnimationFrame(() => setThumb(effectThumbs()?.thumb(def.id) ?? null))
    return () => cancelAnimationFrame(id)
  }, [def.id])

  useEffect(() => {
    if (!playing) return
    const renderer = effectThumbs()
    const ctx = canvasRef.current?.getContext('2d')
    if (!renderer || !ctx) return
    const started = performance.now()
    let frame = requestAnimationFrame(function tick() {
      renderer.draw(def.id, (performance.now() - started) / 1000 + 0.2)
      ctx.drawImage(renderer.canvas, 0, 0)
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, def.id])

  const enter = () => {
    setPlaying(true)
    onHover(def.id)
  }
  const leave = () => {
    setPlaying(false)
    onHover(null)
  }

  return (
    <li
      draggable
      onDragStart={(e) => {
        leave()
        startDrag(e, { type: 'effect', id: def.id })
      }}
      onDragEnd={endDrag}
      onPointerEnter={enter}
      onPointerLeave={leave}
      className="group relative cursor-grab overflow-hidden rounded-xl border border-zinc-200/80 bg-white/50 transition hover:border-purple-400 hover:shadow-lg hover:shadow-purple-500/20 active:cursor-grabbing dark:border-white/10 dark:bg-white/[0.03]"
      title={`${def.name} · ${def.group}. Drag onto the timeline.`}
    >
      <div className="relative aspect-video bg-gradient-to-br from-violet-600 via-fuchsia-600 to-amber-400">
        {thumb && (
          <img
            src={thumb}
            alt=""
            draggable={false}
            className="absolute inset-0 size-full object-cover"
          />
        )}
        <span aria-hidden="true" className={cn('absolute inset-0', !playing && 'hidden')}>
          <canvas
            ref={canvasRef}
            width={THUMB_SIZE.width}
            height={THUMB_SIZE.height}
            className="size-full"
          />
        </span>
        <div className="absolute top-1 right-1 flex gap-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
          {onApplyToClip && (
            <button
              type="button"
              onClick={() => onApplyToClip(def.id)}
              aria-label={`Apply ${def.name} to the selected clip`}
              title="Apply to the selected clip only"
              className="grid size-6 place-items-center rounded-md bg-black/60 text-white backdrop-blur hover:bg-fuchsia-500"
            >
              <WandSparkles className="size-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onAdd(def.id)}
            aria-label={`Add ${def.name} at the playhead`}
            title="Add at the playhead"
            className="grid size-6 place-items-center rounded-md bg-black/60 text-white backdrop-blur hover:bg-purple-500"
          >
            <Plus className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <p className="truncate px-2 py-1 text-[11px] font-semibold">{def.name}</p>
    </li>
  )
}
