import {
  AudioLines,
  FilePlus2,
  Film,
  Image as ImageIcon,
  Images,
  LoaderCircle,
  Music,
  Plus,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { formatDuration } from '@/lib/format'
import { endDrag, startDrag } from './dnd'
import type { MediaItem, MediaKind } from './media'

type Filter = 'all' | MediaKind

interface Props {
  items: MediaItem[]
  loading: string[]
  onBrowse: () => void
  /** Adds the item at the playhead, on a fitting channel. */
  onPlace: (item: MediaItem) => void
  onRemove: (item: MediaItem) => void
  onExtractAudio: (item: MediaItem) => void
  onExtractFrames: (item: MediaItem) => void
}

const kindIcon = { video: Film, image: ImageIcon, audio: Music }

/**
 * Imported media. Drag an item onto a channel (or the footer, for a new
 * channel), or press + to drop it at the playhead. Videos also offer their
 * sound and their frames as new media.
 */
export function MediaBin({
  items,
  loading,
  onBrowse,
  onPlace,
  onRemove,
  onExtractAudio,
  onExtractFrames,
}: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const shown = items.filter((i) => filter === 'all' || i.kind === filter)
  const count = (k: Filter) =>
    k === 'all' ? items.length : items.filter((i) => i.kind === k).length

  return (
    <aside aria-label="Media" className="glass flex min-h-0 flex-col rounded-3xl">
      <div className="space-y-3 border-b border-zinc-200/70 p-3 dark:border-white/10">
        <button
          type="button"
          onClick={onBrowse}
          className="btn-glow flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold"
        >
          <FilePlus2 className="size-4" aria-hidden="true" />
          Add media
        </button>
        <div
          role="tablist"
          aria-label="Media type"
          className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-900/5 p-1 dark:bg-white/5"
        >
          {(['all', 'video', 'image', 'audio'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={filter === k}
              onClick={() => setFilter(k)}
              className={cn(
                'rounded-lg py-1 text-[11px] font-semibold capitalize transition',
                filter === k
                  ? 'bg-white shadow dark:bg-white/15'
                  : 'text-zinc-500 dark:text-zinc-400',
              )}
            >
              {k} {count(k) > 0 && <span className="opacity-60">{count(k)}</span>}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 [scrollbar-width:thin] space-y-2 overflow-y-auto p-3">
        {loading.map((name) => (
          <div
            key={name}
            className="flex items-center gap-2 rounded-xl bg-purple-500/10 px-3 py-2 text-xs text-purple-700 dark:text-purple-200"
          >
            <LoaderCircle className="size-4 shrink-0 animate-spin" aria-hidden="true" />
            <span className="truncate">Opening {name}</span>
          </div>
        ))}
        {shown.length === 0 && loading.length === 0 && (
          <p className="px-2 py-8 text-center text-xs text-zinc-500 dark:text-zinc-400">
            {items.length
              ? 'Nothing of this type yet.'
              : 'Videos, images and audio you add wait here. Drag one onto a channel, or press + on it to place it at the playhead.'}
          </p>
        )}
        <ul className="grid grid-cols-2 gap-2">
          {shown.map((item) => {
            const Icon = kindIcon[item.kind]
            return (
              <li
                key={item.id}
                draggable
                onDragStart={(e) =>
                  startDrag(e, { type: 'media', mediaId: item.id, kind: item.kind })
                }
                onDragEnd={endDrag}
                className="group relative cursor-grab overflow-hidden rounded-xl border border-zinc-200/80 bg-white/60 active:cursor-grabbing dark:border-white/10 dark:bg-white/[0.04]"
                title={`${item.name}. Drag onto a channel.`}
              >
                <div className="relative aspect-video bg-zinc-900">
                  {item.thumb ? (
                    <img
                      src={item.thumb}
                      alt=""
                      draggable={false}
                      className="size-full object-cover"
                    />
                  ) : (
                    <div className="grid size-full place-items-center bg-gradient-to-br from-emerald-600/60 to-teal-800/60">
                      <AudioLines className="size-7 text-white/80" aria-hidden="true" />
                    </div>
                  )}
                  <span className="absolute bottom-1 left-1 flex items-center gap-1 rounded bg-black/60 px-1 font-mono text-[10px] text-white">
                    <Icon className="size-3" aria-hidden="true" />
                    {item.kind === 'image'
                      ? `${item.width}×${item.height}`
                      : formatDuration(item.duration)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Add ${item.name} at the playhead`}
                    title="Add at playhead"
                    onClick={() => onPlace(item)}
                    className="absolute top-1 right-1 grid size-6 place-items-center rounded-md bg-purple-600 text-white opacity-0 shadow transition group-hover:opacity-100 focus-visible:opacity-100"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${item.name}`}
                    title="Remove from project"
                    onClick={() => onRemove(item)}
                    className="absolute top-1 left-1 grid size-6 place-items-center rounded-md bg-black/60 text-white opacity-0 transition group-hover:opacity-100 hover:bg-red-600 focus-visible:opacity-100"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
                <p className="truncate px-2 py-1 text-[11px] font-medium">{item.name}</p>
                {item.kind === 'video' && (
                  <div className="grid grid-cols-2 border-t border-zinc-200/70 text-[10px] font-semibold dark:border-white/10">
                    <button
                      type="button"
                      disabled={!item.hasAudio}
                      title={
                        item.hasAudio
                          ? 'Put the sound of this video on an audio channel'
                          : 'This video has no sound'
                      }
                      onClick={() => onExtractAudio(item)}
                      className="flex items-center justify-center gap-1 py-1.5 text-emerald-700 hover:bg-emerald-500/10 disabled:opacity-30 dark:text-emerald-300"
                    >
                      <AudioLines className="size-3" aria-hidden="true" />
                      Audio
                    </button>
                    <button
                      type="button"
                      title="Pick frames of this video as images"
                      onClick={() => onExtractFrames(item)}
                      className="flex items-center justify-center gap-1 border-l border-zinc-200/70 py-1.5 text-sky-700 hover:bg-sky-500/10 dark:border-white/10 dark:text-sky-300"
                    >
                      <Images className="size-3" aria-hidden="true" />
                      Frames
                    </button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </aside>
  )
}
