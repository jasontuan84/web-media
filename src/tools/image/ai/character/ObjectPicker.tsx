import { AtSign, CircleAlert, ImagePlus, LoaderCircle, Package, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useDropZone } from '@/components/tool/FileDropArea'
import { cn } from '@/lib/cn'
import {
  type PreparedReference,
  prepareReference,
  REFERENCE_MAX_BYTES,
  referenceAccept,
} from '../prompt/references'
import { REMIX_REFERENCE_SIDE } from '../remix/recipe'
import { MAX_OBJECTS, MAX_TAG, tagName, uniqueTag } from './spec'

/** One object photo: a car, a motorbike, a guitar… and the @tag that names it. */
export interface ObjectItem {
  id: string
  tag: string
  status: 'preparing' | 'ready' | 'error'
  prepared?: PreparedReference
  thumbUrl?: string
  error?: string
}

export type ReadyObject = PreparedReference & { tag: string }

export function looksLikeImage(file: File) {
  return file.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(file.name)
}

/** The object photos of the form, each prepared (scaled, without metadata) as it is added. */
export function useObjects() {
  const [items, setItems] = useState<ObjectItem[]>([])
  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(
    () => () => {
      for (const item of itemsRef.current) if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
    },
    [],
  )

  const patch = useCallback((id: string, change: Partial<ObjectItem>) => {
    setItems((list) =>
      list.map((item) => {
        if (item.id !== id) return item
        if (change.thumbUrl && item.thumbUrl && change.thumbUrl !== item.thumbUrl)
          URL.revokeObjectURL(item.thumbUrl)
        return { ...item, ...change }
      }),
    )
  }, [])

  const add = useCallback(
    (files: File[]) => {
      const room = MAX_OBJECTS - itemsRef.current.length
      const taken = itemsRef.current.map((i) => i.tag)
      const added: ObjectItem[] = []
      for (const file of files.filter(looksLikeImage).slice(0, Math.max(0, room))) {
        const tag = uniqueTag(file.name, taken)
        taken.push(tag)
        const id = crypto.randomUUID()
        if (file.size > REFERENCE_MAX_BYTES) {
          added.push({ id, tag, status: 'error', error: 'Over 50 MB' })
          continue
        }
        added.push({ id, tag, status: 'preparing', thumbUrl: URL.createObjectURL(file) })
        prepareReference(file, REMIX_REFERENCE_SIDE)
          .then((prepared) =>
            patch(id, { status: 'ready', prepared, thumbUrl: URL.createObjectURL(prepared.blob) }),
          )
          .catch(() => patch(id, { status: 'error', error: 'Could not read this image' }))
      }
      if (added.length) setItems((list) => [...list, ...added])
    },
    [patch],
  )

  const remove = useCallback((id: string) => {
    setItems((list) => {
      const gone = list.find((i) => i.id === id)
      if (gone?.thumbUrl) URL.revokeObjectURL(gone.thumbUrl)
      return list.filter((i) => i.id !== id)
    })
  }, [])

  /** Sets a tag as typed: only allowed characters, possibly empty until committed. */
  const retag = useCallback((id: string, text: string) => {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, tag: tagName(text) } : i)))
  }, [])

  /** Makes a tag usable: not empty, not another object's. Returns the final tag. */
  const commitTag = useCallback((id: string): string => {
    const list = itemsRef.current
    const item = list.find((i) => i.id === id)
    if (!item) return ''
    const others = list.filter((i) => i.id !== id).map((i) => i.tag)
    const tag = uniqueTag(item.tag || 'object', others)
    if (tag !== item.tag) setItems((l) => l.map((i) => (i.id === id ? { ...i, tag } : i)))
    return tag
  }, [])

  /** Puts back the objects of an earlier run. */
  const restore = useCallback((objects: ReadyObject[]) => {
    for (const item of itemsRef.current) if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
    setItems(
      objects.slice(0, MAX_OBJECTS).map(({ tag, ...prepared }) => ({
        id: crypto.randomUUID(),
        tag,
        status: 'ready',
        prepared,
        thumbUrl: URL.createObjectURL(prepared.blob),
      })),
    )
  }, [])

  const ready: ReadyObject[] = items.flatMap((i) =>
    i.status === 'ready' && i.prepared ? [{ ...i.prepared, tag: i.tag }] : [],
  )
  const preparing = items.some((i) => i.status === 'preparing')
  const failed = items.some((i) => i.status === 'error')
  return { items, add, remove, retag, commitTag, restore, ready, preparing, failed }
}

export type Objects = ReturnType<typeof useObjects>

interface Props {
  objects: Objects
  /** Image number of each ready object, as fal receives it. */
  numbers: Map<string, number>
  disabled?: boolean
  /** A tag changed: the description's @tags follow it. */
  onRetag: (from: string, to: string) => void
  onView: (id: string) => void
}

/** Up to MAX_OBJECTS photos of things to put in the picture, each with its @tag. */
export function ObjectPicker({ objects, numbers, disabled, onRetag, onView }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const { items } = objects
  const full = items.length >= MAX_OBJECTS
  const drop = useDropZone(objects.add, { disabled: disabled || full })
  // The tag as it was when the field got focus, to rename the description's tags on blur.
  const before = useRef('')

  return (
    <div
      {...drop.props}
      onPaste={(event) => {
        if (disabled || full) return
        const files = [...event.clipboardData.files].filter(looksLikeImage)
        if (!files.length) return
        event.preventDefault()
        objects.add(files)
      }}
      className={cn(
        'rounded-2xl transition',
        drop.over && 'outline-2 outline-offset-2 outline-purple-500',
        !drop.over &&
          drop.armed &&
          !full &&
          'outline-2 outline-offset-2 outline-purple-400/70 outline-dashed',
      )}
    >
      <input
        ref={input}
        type="file"
        multiple
        accept={referenceAccept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          objects.add([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-6">
        {items.map((item) => {
          const n = numbers.get(item.id)
          return (
            <li key={item.id} className="min-w-0">
              <div className="group relative aspect-square overflow-hidden rounded-xl bg-zinc-900/5 ring-1 ring-zinc-200 dark:bg-black/30 dark:ring-white/10">
                {item.thumbUrl ? (
                  <button
                    type="button"
                    disabled={item.status !== 'ready'}
                    onClick={() => onView(item.id)}
                    className="block size-full cursor-zoom-in disabled:cursor-default"
                    aria-label={`View @${item.tag}`}
                  >
                    <img
                      src={item.thumbUrl}
                      alt=""
                      className={cn(
                        'size-full object-cover',
                        item.status === 'preparing' && 'opacity-60',
                      )}
                    />
                  </button>
                ) : (
                  <span className="grid size-full place-items-center text-red-500">
                    <CircleAlert className="size-6" aria-hidden="true" />
                  </span>
                )}
                {item.status === 'preparing' && (
                  <LoaderCircle
                    className="absolute inset-0 m-auto size-6 animate-spin text-white drop-shadow"
                    aria-label="Preparing"
                  />
                )}
                {n !== undefined && (
                  <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1.5 text-[10px] font-bold text-white">
                    {n}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => objects.remove(item.id)}
                  disabled={disabled}
                  title={`Remove @${item.tag}`}
                  className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/60 text-white opacity-100 transition hover:bg-black/80 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  <span className="sr-only">Remove</span>
                </button>
              </div>
              {item.status === 'error' ? (
                <p className="mt-1 truncate text-[11px] text-red-600 dark:text-red-300">
                  {item.error}
                </p>
              ) : (
                <label className="mt-1 flex items-center rounded-lg border border-zinc-200 bg-white/70 px-1.5 focus-within:border-purple-400 dark:border-white/10 dark:bg-black/20">
                  <AtSign className="size-3 shrink-0 text-purple-500" aria-hidden="true" />
                  <span className="sr-only">Tag of this object</span>
                  <input
                    value={item.tag}
                    maxLength={MAX_TAG}
                    disabled={disabled}
                    onFocus={() => {
                      before.current = item.tag
                    }}
                    onChange={(event) => objects.retag(item.id, event.target.value)}
                    onBlur={() => {
                      const tag = objects.commitTag(item.id)
                      if (before.current && tag && before.current !== tag)
                        onRetag(before.current, tag)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur()
                    }}
                    className="h-7 min-w-0 flex-1 bg-transparent px-1 text-xs font-medium outline-none"
                  />
                </label>
              )}
            </li>
          )
        })}
        {!full && (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              disabled={disabled}
              className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-purple-300/80 bg-purple-500/[0.04] p-2 text-center text-xs text-zinc-500 transition hover:border-purple-400 hover:bg-purple-500/[0.08] disabled:cursor-not-allowed dark:border-purple-400/30 dark:text-zinc-400"
            >
              {items.length ? (
                <ImagePlus className="size-5 text-purple-500" aria-hidden="true" />
              ) : (
                <Package className="size-5 text-purple-500" aria-hidden="true" />
              )}
              <span className="font-medium text-purple-700 dark:text-purple-200">
                {items.length ? 'Add' : 'Add objects'}
              </span>
              <span className="text-[10px] leading-tight">
                {MAX_OBJECTS - items.length} more
              </span>
            </button>
          </li>
        )}
      </ul>
    </div>
  )
}
