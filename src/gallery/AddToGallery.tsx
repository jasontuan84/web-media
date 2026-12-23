import { CircleAlert, LoaderCircle } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { useFalConnection } from '@/ai/fal/connection'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { showToast } from '@/components/ui/Toast'
import { cn } from '@/lib/cn'
import { CategoryPicker } from './CategoryPicker'
import { categoryPath, type GalleryKind, galleries, galleryForTool } from './model'
import { addItems, type NewItem, useGallery } from './store'

/*
 * "Add to gallery", from anywhere: openAddToGallery() shows one dialog,
 * mounted once in the root layout, to pick the gallery and category.
 */

export interface AddRequest {
  items: NewItem[]
  /** The gallery picked at first; the dialog can change it. */
  gallery: GalleryKind
}

let request: AddRequest | null = null
const listeners = new Set<() => void>()
const emit = () => {
  for (const listener of listeners) listener()
}

export function openAddToGallery(next: AddRequest) {
  if (!next.items.length) return
  request = next
  emit()
}

/** Opens the dialog for one result of a tool, in the tool's own gallery. */
export function addResultToGallery(blob: Blob, fileName: string, tool: string) {
  openAddToGallery({
    items: [{ blob, name: fileName.replace(/\.[a-z0-9]{2,5}$/i, ''), source: tool }],
    gallery: galleryForTool(tool),
  })
}

function close() {
  request = null
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The last category picked in each gallery, so adding many images is quick. */
const lastCategory: Partial<Record<GalleryKind, string | null>> = {}

/** Mounted once, in the root layout. */
export function AddToGalleryHost() {
  const current = useSyncExternalStore(subscribe, () => request)
  // The Gallery is part of the AI tools: shown only with an AI service connected.
  const connected = !!useFalConnection()
  if (!current || !connected) return null
  return <AddDialog key={current.items[0].name + current.gallery} request={current} />
}

function AddDialog({ request }: { request: AddRequest }) {
  const state = useGallery()
  const [gallery, setGallery] = useState(request.gallery)
  const [categoryId, setCategoryId] = useState<string | null>(lastCategory[request.gallery] ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const count = request.items.length
  // A remembered category deleted since: none.
  const known =
    categoryId === null ||
    state.categories.some((c) => c.id === categoryId && c.gallery === gallery)
  const target = known ? categoryId : null

  async function add() {
    setBusy(true)
    setError(null)
    try {
      await addItems(gallery, target, request.items)
      lastCategory[gallery] = target
      // No second screen: the dialog closes and a toast says where it went.
      close()
      showToast(
        `Added ${count === 1 ? 'the image' : `${count} images`} to ${galleries[gallery].name} / ${categoryPath(state.categories, target)}.`,
        { label: `Open ${galleries[gallery].name}`, to: `/gallery/${gallery}` },
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <Modal
      title={count === 1 ? 'Add to gallery' : `Add ${count} images to gallery`}
      subtitle={count === 1 ? request.items[0].name : undefined}
      onClose={close}
      className="w-[min(920px,94vw)]"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void add()}
            disabled={busy || state.status !== 'ready'}
          >
            {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
            Add
          </Button>
        </>
      }
    >
      {state.status === 'error' ? (
        <p role="alert" className="flex items-start gap-2 text-sm text-red-700 dark:text-red-300">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          The Gallery can’t be opened in this browser ({state.error}).
        </p>
      ) : (
        // Two halves: what is added on the left, where it goes on the right.
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="grid min-h-40 place-items-center rounded-2xl bg-zinc-900/5 p-3 sm:min-h-[26rem] dark:bg-black/25">
            {count === 1 ? (
              <Preview blob={request.items[0].blob} className="max-h-48 sm:max-h-[26rem]" />
            ) : (
              <div className="grid w-full grid-cols-3 gap-2 self-start">
                {request.items.slice(0, MANY_SHOWN).map((item, index) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: the list never changes while the dialog is open
                    key={index}
                    className="relative grid aspect-square place-items-center overflow-hidden rounded-xl bg-zinc-900/5 dark:bg-white/5"
                  >
                    <Preview blob={item.blob} className="size-full object-cover" />
                    {index === MANY_SHOWN - 1 && count > MANY_SHOWN && (
                      <span className="absolute inset-0 grid place-items-center bg-black/60 text-sm font-semibold text-white">
                        +{count - MANY_SHOWN + 1}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="min-w-0 space-y-4">
            <CategoryPicker
              categories={state.categories}
              gallery={gallery}
              categoryId={target}
              onChange={(g, c) => {
                setGallery(g)
                setCategoryId(g === gallery ? c : (c ?? lastCategory[g] ?? null))
              }}
            />
            {error && (
              <p role="alert" className="text-sm text-red-700 dark:text-red-300">
                {error}
              </p>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

/** With many images, the left half shows this many of them at most. */
const MANY_SHOWN = 9

function Preview({ blob, className }: { blob: Blob; className?: string }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const made = URL.createObjectURL(blob)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [blob])
  return url ? (
    <img src={url} alt="" className={cn('rounded-xl object-contain', className)} />
  ) : null
}
