import {
  CircleAlert,
  ContactRound,
  FolderOpen,
  ImagePlus,
  LoaderCircle,
  Plus,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { openLightbox } from '@/components/ui/Lightbox'
import { cn } from '@/lib/cn'
import { CharacterPicker } from '@/tools/personal/characters/CharacterPicker'
import { characterFile } from '@/tools/personal/characters/characters'
import { AssetPicker } from '../assets/AssetPicker'
import { MAX_REFERENCES, referencesLeft } from './options'
import {
  type PreparedReference,
  prepareReference,
  REFERENCE_MAX_BYTES,
  type Reference,
  referenceAccept,
} from './references'

/** One dot per allowed image, for the countdown. */
const DOTS = Array.from({ length: MAX_REFERENCES }, (_, i) => i)

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

function looksLikeImage(file: File) {
  return file.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(file.name)
}

/**
 * The images attached to the prompt. Each is prepared (decoded, scaled down,
 * re-encoded) as soon as it is added, so Generate never waits on it.
 */
export function useReferences() {
  const [items, setItems] = useState<Reference[]>([])
  const [notice, setNotice] = useState<string | null>(null)
  const itemsRef = useRef(items)
  itemsRef.current = items

  // Free the thumbnails when the tool closes.
  useEffect(
    () => () => {
      for (const item of itemsRef.current) if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
    },
    [],
  )

  const add = useCallback((files: File[]) => {
    const patch = (id: string, change: Partial<Reference>) =>
      setItems((list) => list.map((item) => (item.id === id ? { ...item, ...change } : item)))

    const images = files.filter(looksLikeImage)
    const room = referencesLeft(itemsRef.current.length)
    const tooBig = images.filter((f) => f.size > REFERENCE_MAX_BYTES)
    const usable = images.filter((f) => f.size <= REFERENCE_MAX_BYTES)
    const taken = usable.slice(0, room)
    const skipped = usable.length - taken.length

    const notes: string[] = []
    if (skipped > 0)
      notes.push(
        `Up to ${MAX_REFERENCES} images can be attached: ${skipped} ${skipped === 1 ? 'was' : 'were'} left out.`,
      )
    if (files.length > images.length) notes.push('Only images can be attached.')
    if (tooBig.length) notes.push(`${tooBig[0].name} is over 50 MB.`)
    setNotice(notes.length ? notes.join(' ') : null)
    if (!taken.length) return

    const added: Reference[] = taken.map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      status: 'preparing',
      thumbUrl: URL.createObjectURL(file),
    }))
    setItems((list) => [...list, ...added])

    added.forEach((item, i) => {
      prepareReference(taken[i])
        .then((prepared) => {
          // The original's URL may not render (HEIC): show the prepared copy.
          if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
          const thumbUrl = URL.createObjectURL(prepared.blob)
          if (!itemsRef.current.some((r) => r.id === item.id)) URL.revokeObjectURL(thumbUrl)
          else patch(item.id, { status: 'ready', prepared, thumbUrl })
        })
        .catch(() => patch(item.id, { status: 'error', error: 'Could not read this image' }))
    })
  }, [])

  const remove = useCallback((id: string) => {
    setItems((list) => {
      const item = list.find((r) => r.id === id)
      if (item?.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
      return list.filter((r) => r.id !== id)
    })
    setNotice(null)
  }, [])

  /** Puts back the references of an earlier run. */
  const replace = useCallback((prepared: PreparedReference[]) => {
    for (const item of itemsRef.current) if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl)
    setItems(
      prepared.slice(0, MAX_REFERENCES).map((p) => ({
        id: crypto.randomUUID(),
        name: p.name,
        status: 'ready',
        prepared: p,
        thumbUrl: URL.createObjectURL(p.blob),
      })),
    )
    setNotice(null)
  }, [])

  const ready = items.flatMap((item) => (item.prepared ? [item.prepared] : []))
  const preparing = items.some((item) => item.status === 'preparing')
  const failed = items.some((item) => item.status === 'error')

  return { items, add, remove, replace, ready, preparing, failed, notice, setNotice }
}

interface Props {
  references: ReturnType<typeof useReferences>
  disabled?: boolean
}

export function ReferencePicker({ references, disabled }: Props) {
  const { items, add, remove, notice, setNotice } = references
  const input = useRef<HTMLInputElement>(null)
  const left = referencesLeft(items.length)
  const [saved, setSaved] = useState(false)
  const [picking, setPicking] = useState(false)

  return (
    <div className="mt-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-sm font-semibold">
          <ImagePlus className="size-4 text-purple-500" aria-hidden="true" />
          Reference images
          {items.length === 0 && (
            <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">Optional</span>
          )}
        </p>
        {/* The countdown: dots fill as images are attached. */}
        <p
          aria-live="polite"
          className={cn(
            'flex items-center gap-2 text-xs tabular-nums',
            left === 0 ? 'text-amber-600 dark:text-amber-300' : 'text-zinc-500 dark:text-zinc-400',
          )}
        >
          <span className="flex gap-1" aria-hidden="true">
            {DOTS.map((dot) => (
              <span
                key={dot}
                className={cn(
                  'size-1.5 rounded-full transition-colors',
                  dot < items.length
                    ? 'bg-gradient-to-br from-violet-500 to-fuchsia-500'
                    : 'bg-zinc-300 dark:bg-white/15',
                )}
              />
            ))}
          </span>
          <span className="font-semibold text-zinc-700 dark:text-zinc-200">
            {items.length}/{MAX_REFERENCES}
          </span>
          {left === 0 ? 'limit reached' : `${left} more`}
        </p>
      </div>

      <ul className="flex flex-wrap gap-2.5">
        {items.map((item, index) => (
          <li
            key={item.id}
            title={
              item.prepared
                ? `${item.name}: sent as ${item.prepared.width}×${item.prepared.height}`
                : item.name
            }
            className={cn(
              'group relative size-[4.5rem] overflow-hidden rounded-xl border bg-zinc-900/5 dark:bg-black/30',
              item.status === 'error'
                ? 'border-red-500/60'
                : 'border-zinc-200 dark:border-white/10',
            )}
          >
            {item.thumbUrl && item.status !== 'error' && (
              <button
                type="button"
                onClick={() => {
                  const ready = items.filter((r) => r.status === 'ready' && r.thumbUrl)
                  openLightbox(
                    ready.map((r) => ({
                      src: r.thumbUrl as string,
                      name: r.name,
                      blob: r.prepared?.blob,
                      caption: `Image ${items.indexOf(r) + 1}${r.prepared ? ` · sent as ${r.prepared.width}×${r.prepared.height}` : ''}`,
                    })),
                    ready.indexOf(item),
                  )
                }}
                disabled={item.status !== 'ready'}
                title="View, zoom and download"
                className="block size-full cursor-zoom-in"
              >
                <img src={item.thumbUrl} alt={item.name} className="size-full object-cover" />
              </button>
            )}
            <span className="pointer-events-none absolute top-1 left-1 grid size-5 place-items-center rounded-md bg-black/60 text-[10px] font-bold text-white backdrop-blur">
              {index + 1}
            </span>
            {item.status === 'preparing' && (
              <span className="absolute inset-0 grid place-items-center bg-black/40 text-white">
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                <span className="sr-only">Preparing {item.name}</span>
              </span>
            )}
            {item.status === 'error' && (
              <span className="absolute inset-0 grid place-items-center p-1 text-center text-[10px] leading-tight text-red-600 dark:text-red-300">
                <CircleAlert className="size-4" aria-hidden="true" />
                Can’t read
              </span>
            )}
            <button
              type="button"
              onClick={() => remove(item.id)}
              disabled={disabled}
              className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-black/60 text-white opacity-100 backdrop-blur transition hover:bg-red-500 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
            >
              <X className="size-3" aria-hidden="true" />
              <span className="sr-only">Remove image {index + 1}</span>
            </button>
          </li>
        ))}

        {left > 0 && (
          <li>
            <button
              type="button"
              disabled={disabled}
              onClick={() => input.current?.click()}
              className="flex size-[4.5rem] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-zinc-300 text-zinc-500 transition hover:border-purple-400 hover:bg-purple-500/5 hover:text-purple-600 disabled:opacity-50 dark:border-white/15 dark:text-zinc-400 dark:hover:border-purple-400/60 dark:hover:text-purple-300"
            >
              <Plus className="size-5" aria-hidden="true" />
              <span className="text-[11px] font-medium">Add</span>
            </button>
          </li>
        )}
        {left > 0 && (
          <li>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setSaved(true)}
              title="A result of any AI image tool, a photo used before, or one of your poses and expressions"
              className="flex size-[4.5rem] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-zinc-300 text-zinc-500 transition hover:border-purple-400 hover:bg-purple-500/5 hover:text-purple-600 disabled:opacity-50 dark:border-white/15 dark:text-zinc-400 dark:hover:border-purple-400/60 dark:hover:text-purple-300"
            >
              <FolderOpen className="size-5" aria-hidden="true" />
              <span className="text-[11px] font-medium">Saved</span>
            </button>
            <AssetPicker
              open={saved}
              onClose={() => setSaved(false)}
              onPick={(file) => add([file])}
              title="Saved images: reference"
            />
          </li>
        )}
        {left > 0 && (
          <li>
            <button
              type="button"
              disabled={disabled}
              onClick={() => setPicking(true)}
              title="One of your characters: their photo is added as a reference"
              className="flex size-[4.5rem] flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-zinc-300 text-zinc-500 transition hover:border-pink-400 hover:bg-pink-500/5 hover:text-pink-600 disabled:opacity-50 dark:border-white/15 dark:text-zinc-400 dark:hover:border-pink-400/60 dark:hover:text-pink-300"
            >
              <ContactRound className="size-5" aria-hidden="true" />
              <span className="text-[11px] font-medium">Character</span>
            </button>
            {picking && (
              <CharacterPicker
                fills="Adds their photo as a reference image. Say in the prompt what they should do: “the woman from the reference, reading in a café”."
                onClose={() => setPicking(false)}
                onPick={(character) => {
                  const file = characterFile(character)
                  if (file) add([file])
                }}
              />
            )}
            <input
              ref={input}
              type="file"
              multiple
              accept={referenceAccept}
              className="sr-only"
              tabIndex={-1}
              onChange={(event) => {
                add([...(event.target.files ?? [])])
                event.target.value = ''
              }}
            />
          </li>
        )}
      </ul>

      {notice ? (
        <p
          role="alert"
          className="mt-2 flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span className="flex-1">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="size-3.5" aria-hidden="true" />
            <span className="sr-only">Dismiss</span>
          </button>
        </p>
      ) : (
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {items.length === 0
            ? `Drop, paste (${isMac ? '⌘' : 'Ctrl'}+V) or add up to ${MAX_REFERENCES} images to edit, restyle or combine them.`
            : 'Refer to them in the prompt as “image 1”, “image 2”…'}
        </p>
      )}
    </div>
  )
}
