import { Check, CircleAlert, ImagePlus, LoaderCircle, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useDropZone } from '@/components/tool/FileDropArea'
import { cn } from '@/lib/cn'
import { prepareReference, REFERENCE_MAX_BYTES, referenceAccept } from '../prompt/references'
import type { BodyGender } from '../remix/body'
import { REMIX_REFERENCE_SIDE } from '../remix/recipe'
import {
  addCustomRef,
  deleteCustomRef,
  type LoadedRef,
  updateCustomRef,
  useCustomRefs,
} from './customRefs'
import { looksLikeImage } from './ObjectPicker'
import { RefInfo } from './RefInfo'
import { labelFrom, MAX_LABEL, type RefKind, type RefPick, type Seat } from './refs'
import { DETAIL_EXAMPLE } from './refWords'

const seats: { value: Seat; label: string }[] = [
  { value: 'none', label: 'Standing' },
  { value: 'chair', label: 'On a chair' },
  { value: 'block', label: 'On a seat' },
  { value: 'floor', label: 'On the floor' },
]

/**
 * The user's own pose or expression images for one gender: added from files,
 * a drop or a paste, kept in this browser, renamed in place and deleted with
 * a confirmation. A click on an image picks it.
 */
export function CustomRefTab({
  kind,
  gender,
  value,
  onPick,
  onChanged,
  onRemoved,
}: {
  kind: RefKind
  gender: BodyGender
  value: RefPick | undefined
  onPick: (item: LoadedRef) => void
  /** The picked image was renamed or got another seat. */
  onChanged: (item: LoadedRef) => void
  /** The picked image was deleted. */
  onRemoved: () => void
}) {
  const { items, error } = useCustomRefs(kind, gender)
  // Newest first, after the tile that adds one: an image just added shows where it was added.
  const newestFirst = [...items].sort((a, b) => b.createdAt - a.createdAt)
  const [pending, setPending] = useState(0)
  const [failed, setFailed] = useState<string[]>([])
  const input = useRef<HTMLInputElement>(null)
  const what = kind === 'pose' ? 'pose' : 'expression'

  async function add(files: File[]) {
    const images = files.filter(looksLikeImage)
    if (!images.length) return
    setFailed([])
    setPending((n) => n + images.length)
    await Promise.all(
      images.map(async (file) => {
        try {
          if (file.size > REFERENCE_MAX_BYTES) throw new Error('Over 50 MB')
          const prepared = await prepareReference(file, REMIX_REFERENCE_SIDE)
          await addCustomRef(kind, gender, prepared, labelFrom(file.name))
        } catch {
          setFailed((list) => [...list, file.name])
        } finally {
          setPending((n) => n - 1)
        }
      }),
    )
  }

  const drop = useDropZone(add)

  async function change(item: LoadedRef, patch: { label?: string; seat?: Seat; detail?: string }) {
    const next = await updateCustomRef(item.id, patch)
    if (next && value?.custom?.id === item.id) onChanged(next)
  }

  async function remove(item: LoadedRef) {
    const question = `Delete “${item.label}” from your ${what}s? Saved runs keep their copy.`
    if (!window.confirm(question)) return
    await deleteCustomRef(item.id)
    if (value?.custom?.id === item.id) onRemoved()
  }

  return (
    <div
      role="tabpanel"
      aria-label="Custom"
      {...drop.props}
      onPaste={(event) => {
        const files = [...event.clipboardData.files].filter(looksLikeImage)
        if (!files.length) return
        event.preventDefault()
        add(files)
      }}
      className={cn('rounded-2xl', drop.over && 'outline-2 outline-offset-4 outline-purple-500')}
    >
      <p className="mb-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
        Your own {what} images for the {gender === 'female' ? 'women’s' : 'men’s'} list: a photo, a
        drawing, a 3D render or a mannequin. The model copies only the {what}
        {kind === 'pose' ? '' : ' (not the face itself)'}. They are kept in this browser; drop or
        paste images here.
      </p>
      <input
        ref={input}
        type="file"
        multiple
        accept={referenceAccept}
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          add([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5">
        <li>
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="grid aspect-[480/538] w-full place-items-center rounded-2xl border-2 border-dashed border-zinc-300 text-zinc-500 transition hover:border-purple-400 hover:text-purple-600 focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none dark:border-white/15 dark:text-zinc-400"
          >
            <span className="flex flex-col items-center gap-1.5 px-2 text-center text-xs font-medium">
              <ImagePlus className="size-6" aria-hidden="true" />
              Add your own
            </span>
          </button>
        </li>
        {Array.from({ length: pending }, (_, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders while images are prepared
            key={`pending-${i}`}
            className="grid aspect-[480/538] place-items-center rounded-2xl bg-zinc-900/5 dark:bg-white/5"
          >
            <LoaderCircle className="size-6 animate-spin text-purple-500" aria-label="Adding" />
          </li>
        ))}
        {newestFirst.map((item) => {
          const checked = value?.custom?.id === item.id
          return (
            <li key={item.id} className="min-w-0">
              <div
                data-ref-card
                className={cn(
                  'group relative overflow-hidden rounded-2xl border-2 transition',
                  checked
                    ? 'border-fuchsia-500 shadow-lg shadow-fuchsia-500/25'
                    : 'border-transparent hover:border-purple-300 dark:hover:border-purple-400/50',
                )}
              >
                <button
                  type="button"
                  onClick={() => onPick(item)}
                  aria-pressed={checked}
                  aria-label={`Use ${item.label}`}
                  className="block w-full focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none focus-visible:ring-inset"
                >
                  <img
                    src={item.url}
                    alt=""
                    className="aspect-[480/538] w-full bg-zinc-800 object-cover"
                  />
                </button>
                {checked && (
                  <span className="pointer-events-none absolute top-1.5 left-1.5 grid size-6 place-items-center rounded-full bg-fuchsia-500 text-white">
                    <Check className="size-3.5" aria-hidden="true" />
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => remove(item)}
                  aria-label={`Delete ${item.label}`}
                  title="Delete"
                  className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white opacity-0 transition group-hover:opacity-100 hover:bg-red-600 focus-visible:opacity-100"
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                </button>
                <RefInfo
                  title={item.label}
                  subtitle={
                    kind === 'pose'
                      ? `Your own · ${(seats.find((s) => s.value === (item.seat ?? 'none'))?.label ?? 'Standing').toLowerCase()}`
                      : 'Your own'
                  }
                  detail={item.detail}
                  empty={`No description yet. ${kind === 'pose' ? 'Poses saved from Clone Pose' : 'Expressions saved from Clone Expression'} get one automatically, or write one.`}
                  image={item.url}
                  onSave={(detail) => change(item, { detail })}
                  placeholder={DETAIL_EXAMPLE[kind]}
                  use={{
                    label: `Use this ${what}`,
                    inUse: checked,
                    onUse: () => onPick(item),
                  }}
                  className="absolute right-1.5 bottom-1.5"
                />
              </div>
              <input
                defaultValue={item.label}
                maxLength={MAX_LABEL}
                aria-label="Name"
                onBlur={(event) => {
                  const label = event.target.value.trim()
                  if (label && label !== item.label) change(item, { label })
                  else event.target.value = item.label
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                }}
                className="mt-1.5 h-8 w-full rounded-lg border border-transparent bg-transparent px-1.5 text-xs font-medium outline-none hover:border-zinc-200 focus:border-purple-400 dark:hover:border-white/10"
              />
              {kind === 'pose' && (
                <select
                  value={item.seat ?? 'none'}
                  aria-label="What the pose rests on"
                  onChange={(event) => change(item, { seat: event.target.value as Seat })}
                  className="mt-1 h-8 w-full rounded-lg border border-zinc-200 bg-white/70 px-1.5 text-xs outline-none focus:border-purple-400 dark:border-white/10 dark:bg-black/30"
                >
                  {seats.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
            </li>
          )
        })}
      </ul>
      {(failed.length > 0 || error) && (
        <p
          role="alert"
          className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            {failed.length > 0 ? `Could not add: ${failed.join(', ')}. ` : ''}
            {error ?? ''}
          </span>
        </p>
      )}
    </div>
  )
}
