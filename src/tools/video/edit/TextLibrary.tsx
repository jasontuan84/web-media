import { Captions, Download, FileUp, Plus, Search, Sparkles, Trash2, Type } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { formatTime } from '../../audio/split/split'
import { endDrag, startDrag } from './dnd'
import { useFontsVersion } from './fonts'
import type { VClip } from './project'
import { drawText, textLayout } from './render/textRaster'
import { newTextData, type TextPreset, textPresetGroups, textPresets } from './text'

/** A style kept by the user, shown under "My styles". */
export type SavedStyle = TextPreset

export interface CaptionTrack {
  id: string
  name: string
  clips: VClip[]
}

interface Props {
  saved: SavedStyle[]
  onDeleteSaved: (id: string) => void
  /** Adds a text in this style at the playhead and starts typing. */
  onAdd: (preset: TextPreset) => void
  /** Tries a style on the preview while hovered (null when the pointer leaves). */
  onHover: (preset: TextPreset | null) => void
  /** Captions. */
  tracks: CaptionTrack[]
  time: number
  onImport: () => void
  onAuto: () => void
  onExport: (channelId: string) => void
  onSeekTo: (clip: VClip) => void
  onEditCaption: (clipId: string, content: string, live: boolean) => void
  /** Opens the Captions view (e.g. after an import). */
  view: 'styles' | 'captions'
  onView: (view: 'styles' | 'captions') => void
}

const TILE_FRAME = { width: 1920, height: 1080 }

/** A still of a style's sample text, drawn like the preview draws it. */
function useStyleThumb(preset: TextPreset): string | null {
  const fonts = useFontsVersion()
  const [url, setUrl] = useState<string | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: fonts is a trigger: redraw once a font arrives
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const data = newTextData(preset)
      const layout = textLayout(data, TILE_FRAME)
      const k = Math.min(1, 300 / layout.width, 150 / layout.height)
      const canvas = document.createElement('canvas')
      drawText(canvas, data, TILE_FRAME, k)
      setUrl(canvas.toDataURL())
    })
    return () => cancelAnimationFrame(id)
  }, [preset, fonts])
  return url
}

function StyleTile({
  preset,
  onAdd,
  onHover,
  onDelete,
}: {
  preset: TextPreset
  onAdd: Props['onAdd']
  onHover: Props['onHover']
  onDelete?: () => void
}) {
  const thumb = useStyleThumb(preset)
  return (
    <li
      draggable
      onDragStart={(e) => {
        onHover(null)
        startDrag(e, { type: 'text', preset: preset.id })
      }}
      onDragEnd={endDrag}
      onPointerEnter={() => onHover(preset)}
      onPointerLeave={() => onHover(null)}
      title={`${preset.name}. Drag onto the timeline, or press + to add at the playhead.`}
      className="group relative cursor-grab overflow-hidden rounded-xl border border-zinc-200/80 bg-white/50 transition hover:border-purple-400 hover:shadow-lg hover:shadow-purple-500/20 active:cursor-grabbing dark:border-white/10 dark:bg-white/[0.03]"
    >
      <div className="grid aspect-video place-items-center bg-[radial-gradient(circle_at_30%_20%,#4c1d95,#111827_70%)] p-1.5">
        {thumb && (
          <img
            src={thumb}
            alt=""
            draggable={false}
            className="max-h-full max-w-full object-contain"
          />
        )}
      </div>
      <div className="absolute top-1 right-1 flex gap-1 opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100">
        {onDelete && (
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete the style ${preset.name}`}
            title="Delete this style"
            className="grid size-6 place-items-center rounded-md bg-black/60 text-white backdrop-blur hover:bg-red-500"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          onClick={() => onAdd(preset)}
          aria-label={`Add ${preset.name} at the playhead`}
          title="Add at the playhead"
          className="grid size-6 place-items-center rounded-md bg-black/60 text-white backdrop-blur hover:bg-purple-500"
        >
          <Plus className="size-3.5" aria-hidden="true" />
        </button>
      </div>
      <p className="truncate px-2 py-1 text-[11px] font-semibold">{preset.name}</p>
    </li>
  )
}

/**
 * The Text tab of the library: styles to add (drag, or + at the playhead)
 * and the captions of the project (import, AI, edit, export).
 */
export function TextLibrary(props: Props) {
  const { view, onView } = props
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        role="tablist"
        aria-label="Text"
        className="mx-2 mt-2 grid grid-cols-2 gap-1 rounded-lg border border-zinc-200/70 p-0.5 dark:border-white/10"
      >
        {(
          [
            ['styles', 'Styles', Type],
            ['captions', 'Captions', Captions],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={view === id}
            onClick={() => onView(id)}
            className={cn(
              'flex items-center justify-center gap-1.5 rounded-md py-1 text-[11px] font-semibold transition',
              view === id
                ? 'bg-purple-500/15 text-purple-700 dark:text-purple-200'
                : 'text-zinc-500 hover:text-purple-600 dark:text-zinc-400',
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>
      {view === 'styles' ? <Styles {...props} /> : <CaptionList {...props} />}
    </div>
  )
}

function Styles({ saved, onDeleteSaved, onAdd, onHover }: Props) {
  const [group, setGroup] = useState<string>('All')
  const [query, setQuery] = useState('')
  const groups = ['All', ...(saved.length ? ['My styles'] : []), ...textPresetGroups]
  const all = useMemo(() => [...saved, ...textPresets], [saved])
  const q = query.trim().toLowerCase()
  const shown = all.filter(
    (p) =>
      (group === 'All' || p.group === group) &&
      (!q || p.name.toLowerCase().includes(q) || p.group.toLowerCase().includes(q)),
  )
  const basic = textPresets[0]
  return (
    <>
      <div className="space-y-2 border-b border-zinc-200/70 p-2 dark:border-white/10">
        <button
          type="button"
          onClick={() => onAdd(basic)}
          className="btn-glow flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-semibold pointer-coarse:h-10"
        >
          <Type className="size-4" aria-hidden="true" />
          Add text
          <kbd className="rounded bg-white/20 px-1.5 font-mono text-xs">T</kbd>
        </button>
        <label className="flex items-center gap-2 rounded-xl border border-zinc-200 bg-white/60 px-2.5 py-1.5 text-xs dark:border-white/10 dark:bg-white/[0.04]">
          <Search className="size-3.5 text-zinc-400" aria-hidden="true" />
          <span className="sr-only">Search styles</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search styles…"
            className="w-full min-w-0 bg-transparent outline-none"
          />
        </label>
        <div role="tablist" aria-label="Style group" className="flex flex-wrap gap-1">
          {groups.map((g) => (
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
        {shown.length === 0 ? (
          <p className="py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            No style matches “{query}”.
          </p>
        ) : (
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-1.5">
            {shown.map((p) => (
              <StyleTile
                key={p.id}
                preset={p}
                onAdd={onAdd}
                onHover={onHover}
                onDelete={p.group === 'My styles' ? () => onDeleteSaved(p.id) : undefined}
              />
            ))}
          </ul>
        )}
        <p className="mt-3 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          Drag a style onto the timeline, or press <strong>T</strong>. Double click a text on the
          preview to type.
        </p>
      </div>
    </>
  )
}

function CaptionList({ tracks, time, onImport, onAuto, onExport, onSeekTo, onEditCaption }: Props) {
  const [trackId, setTrackId] = useState<string | null>(null)
  const track = tracks.find((t) => t.id === trackId) ?? tracks[0]
  const rows = useRef(new Map<string, HTMLInputElement>())
  const activeId = track?.clips.find((c) => time >= c.start && time < c.start + c.duration)?.id
  // Keep the caption under the playhead in view.
  useEffect(() => {
    if (activeId) rows.current.get(activeId)?.scrollIntoView({ block: 'nearest' })
  }, [activeId])
  return (
    <>
      <div className="space-y-2 border-b border-zinc-200/70 p-2 dark:border-white/10">
        <button
          type="button"
          onClick={onAuto}
          className="btn-glow flex h-8 w-full items-center justify-center gap-1.5 rounded-lg text-xs font-semibold pointer-coarse:h-10"
        >
          <Sparkles className="size-4" aria-hidden="true" />
          Auto captions (AI)
        </button>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onImport}
            title="Import an SRT or VTT subtitle file"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 py-1.5 text-xs font-semibold hover:border-purple-300 hover:bg-purple-500/5 dark:border-white/10"
          >
            <FileUp className="size-3.5" aria-hidden="true" />
            Import
          </button>
          <button
            type="button"
            disabled={!track}
            onClick={() => track && onExport(track.id)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 py-1.5 text-xs font-semibold hover:border-purple-300 hover:bg-purple-500/5 disabled:opacity-40 dark:border-white/10"
          >
            <Download className="size-3.5" aria-hidden="true" />
            Export SRT
          </button>
        </div>
        {tracks.length > 1 && (
          <label className="block">
            <span className="sr-only">Caption channel</span>
            <select
              value={track?.id}
              onChange={(e) => setTrackId(e.target.value)}
              className="w-full rounded-lg border border-zinc-200 bg-white/70 px-2 py-1.5 text-xs dark:border-white/10 dark:bg-white/[0.06]"
            >
              {tracks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {t.clips.length}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {!track ? (
          <p className="px-3 py-8 text-center text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            No captions yet. Let the AI write them from the speech, or import an SRT or VTT file.
          </p>
        ) : (
          <ol className="space-y-1">
            {track.clips.map((clip, i) => (
              <li
                key={clip.id}
                className={cn(
                  'flex items-center gap-1.5 rounded-lg px-1.5 py-1',
                  clip.id === activeId
                    ? 'bg-purple-500/15'
                    : 'hover:bg-zinc-900/5 dark:hover:bg-white/5',
                )}
              >
                <button
                  type="button"
                  onClick={() => onSeekTo(clip)}
                  title="Go to this caption"
                  className="w-12 shrink-0 text-left font-mono text-[10px] text-zinc-500 tabular-nums hover:text-purple-600 dark:text-zinc-400"
                >
                  {formatTime(clip.start)}
                </button>
                <input
                  ref={(el) => {
                    if (el) rows.current.set(clip.id, el)
                    else rows.current.delete(clip.id)
                  }}
                  aria-label={`Caption ${i + 1}`}
                  value={clip.text?.content ?? ''}
                  onFocus={() => onSeekTo(clip)}
                  onChange={(e) => onEditCaption(clip.id, e.target.value, true)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    const next = track.clips[i + (e.shiftKey ? -1 : 1)]
                    if (next) rows.current.get(next.id)?.focus()
                  }}
                  className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-xs outline-none focus:bg-white focus:ring-1 focus:ring-purple-400 dark:focus:bg-white/10"
                />
              </li>
            ))}
          </ol>
        )}
        {track && (
          <p className="px-2 pt-3 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
            Enter goes to the next caption, Shift+Enter to the previous. Style one caption in the
            Text tab and the linked ones follow.
          </p>
        )}
      </div>
    </>
  )
}
