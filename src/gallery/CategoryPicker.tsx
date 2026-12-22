import { CornerDownRight, Folder, FolderPlus, Inbox } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import {
  canNestUnder,
  categoryTree,
  type GalleryCategory,
  type GalleryKind,
  galleries,
  galleryOrder,
  MAX_CATEGORY_NAME,
} from './model'
import { createCategory } from './store'

/**
 * Pick a gallery and a category in it (or none), and make a new category on
 * the spot: under the picked top category, or at the top. Used by the add
 * dialog and by Move in the Gallery.
 */
export function CategoryPicker({
  categories,
  gallery,
  categoryId,
  onChange,
  lockGallery,
}: {
  categories: GalleryCategory[]
  gallery: GalleryKind
  categoryId: string | null
  onChange: (gallery: GalleryKind, categoryId: string | null) => void
  /** Hide the gallery choice: the category must be in this one. */
  lockGallery?: boolean
}) {
  const tree = categoryTree(categories, gallery)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // A new category goes under the picked one when it may hold one, else beside it.
  const picked = categories.find((c) => c.id === categoryId)
  const parentId = picked
    ? canNestUnder(categories, picked.id)
      ? picked.id
      : picked.parentId
    : null
  const parentName = parentId ? categories.find((c) => c.id === parentId)?.name : undefined

  async function create() {
    setBusy(true)
    setError(null)
    try {
      const category = await createCategory(gallery, parentId, name)
      setName('')
      onChange(gallery, category.id)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const row = (active: boolean) =>
    cn(
      'flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition',
      active
        ? 'bg-purple-500/15 font-semibold text-purple-800 ring-1 ring-purple-400/50 dark:text-purple-100'
        : 'hover:bg-purple-500/10',
    )

  return (
    <div className="space-y-4">
      {!lockGallery && (
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Gallery</legend>
          <div className="flex flex-wrap gap-1.5">
            {galleryOrder.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={kind === gallery}
                onClick={() => onChange(kind, null)}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-sm font-medium transition',
                  kind === gallery
                    ? 'border-purple-400 bg-purple-500/15 text-purple-800 dark:text-purple-100'
                    : 'border-zinc-200 hover:border-purple-300 dark:border-white/10',
                )}
              >
                {galleries[kind].name}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Category</legend>
        <ul className="max-h-64 space-y-0.5 overflow-y-auto rounded-2xl border border-zinc-200 p-1.5 dark:border-white/10">
          <li>
            <button
              type="button"
              aria-pressed={categoryId === null}
              onClick={() => onChange(gallery, null)}
              className={row(categoryId === null)}
            >
              <Inbox className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
              No category
            </button>
          </li>
          {tree.map((top) => (
            <li key={top.id}>
              <button
                type="button"
                aria-pressed={categoryId === top.id}
                onClick={() => onChange(gallery, top.id)}
                className={row(categoryId === top.id)}
              >
                <Folder className="size-4 shrink-0 text-purple-500" aria-hidden="true" />
                <span className="truncate">{top.name}</span>
              </button>
              {top.children.length > 0 && (
                <ul className="space-y-0.5 pl-5">
                  {top.children.map((child) => (
                    <li key={child.id}>
                      <button
                        type="button"
                        aria-pressed={categoryId === child.id}
                        onClick={() => onChange(gallery, child.id)}
                        className={row(categoryId === child.id)}
                      >
                        <CornerDownRight
                          className="size-3.5 shrink-0 text-zinc-400"
                          aria-hidden="true"
                        />
                        <span className="truncate">{child.name}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </fieldset>

      <form
        className="space-y-1.5"
        onSubmit={(event) => {
          event.preventDefault()
          if (name.trim() && !busy) void create()
        }}
      >
        <label htmlFor="new-gallery-category" className="block text-xs text-zinc-500">
          New category {parentName ? `in “${parentName}”` : 'at the top'}
        </label>
        <div className="flex gap-2">
          <input
            id="new-gallery-category"
            value={name}
            maxLength={MAX_CATEGORY_NAME}
            onChange={(event) => setName(event.target.value)}
            placeholder="Name"
            className="h-9 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white/70 px-3 text-sm outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 dark:border-white/10 dark:bg-black/20"
          />
          <button
            type="submit"
            disabled={!name.trim() || busy}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium text-purple-700 hover:bg-purple-500/10 disabled:opacity-40 dark:text-purple-200"
          >
            <FolderPlus className="size-4" aria-hidden="true" />
            Create
          </button>
        </div>
        {error && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-300">
            {error}
          </p>
        )}
      </form>
    </div>
  )
}
