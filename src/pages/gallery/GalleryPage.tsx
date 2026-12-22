import {
  Check,
  CheckSquare,
  CircleAlert,
  CornerDownRight,
  Download,
  Folder,
  FolderInput,
  FolderPlus,
  Images,
  Inbox,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, useParams, useSearchParams } from 'react-router'
import { useFalConnection } from '@/ai/fal/connection'
import { Button } from '@/components/ui/Button'
import { openLightbox } from '@/components/ui/Lightbox'
import { Modal } from '@/components/ui/Modal'
import { CategoryPicker } from '@/gallery/CategoryPicker'
import {
  type CategoryNode,
  canMoveCategory,
  canNestUnder,
  categoryPath,
  categoryTree,
  type GalleryCategory,
  type GalleryKind,
  galleries,
  galleryOrder,
  isGalleryKind,
  itemsIn,
  withDescendants,
} from '@/gallery/model'
import {
  addItems,
  createCategory,
  deleteCategory,
  type GalleryItem,
  moveCategory,
  moveItems,
  removeItems,
  renameCategory,
  useGallery,
} from '@/gallery/store'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'
import { formatBytes } from '@/lib/format'
import { useSyncMark } from '@/sync/engine'
import { SyncMark } from '@/sync/SyncMark'
import { getTool } from '@/tools/registry'

/** What the grid shows: the whole gallery, the images in no category, or one category. */
type View = null | 'none' | string

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`

/**
 * One gallery of the Gallery menu: its categories on the left (two levels,
 * made, renamed, moved and deleted here), its images on the right (uploaded,
 * moved, downloaded and deleted here, or added from the AI tools).
 */
export function GalleryPage() {
  const { kind = '' } = useParams()
  const connected = !!useFalConnection()
  if (!isGalleryKind(kind)) return <Navigate to="/gallery/photos" replace />
  return (
    <div className="mx-auto max-w-[1400px] px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-6">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          <span className="text-gradient">Gallery</span>
        </h1>
        <p className="mt-1 text-zinc-600 dark:text-zinc-300">
          Images you keep, sorted for reuse in the AI image tools. Saved in this browser only.
        </p>
      </header>
      <nav aria-label="Galleries" className="mb-6 flex flex-wrap gap-1.5">
        {galleryOrder.map((g) => (
          <NavLink
            key={g}
            to={`/gallery/${g}`}
            className={({ isActive }) =>
              cn(
                'rounded-full px-4 py-1.5 text-sm font-medium transition',
                isActive
                  ? 'bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-md shadow-purple-500/30'
                  : 'glass text-zinc-600 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200',
              )
            }
          >
            {galleries[g].name}
          </NavLink>
        ))}
      </nav>
      {connected ? <GalleryBody key={kind} gallery={kind} /> : <NotConnected />}
    </div>
  )
}

function NotConnected() {
  return (
    <div className="glass mx-auto flex max-w-xl flex-col items-center rounded-3xl px-6 py-12 text-center">
      <Sparkles className="size-8 text-purple-500" aria-hidden="true" />
      <h2 className="mt-4 text-xl font-semibold">The Gallery comes with the AI image tools</h2>
      <p className="mt-2 text-zinc-600 dark:text-zinc-300">
        Connect fal.ai in Settings to use it. Images already kept here stay saved.
      </p>
      <Link
        to="/settings#ai"
        className="btn-glow mt-6 inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold"
      >
        Connect in Settings
      </Link>
    </div>
  )
}

function GalleryBody({ gallery }: { gallery: GalleryKind }) {
  const state = useGallery()
  const [params, setParams] = useSearchParams()
  const asked = params.get('c')
  const view: View =
    asked === 'none'
      ? 'none'
      : asked && state.categories.some((c) => c.id === asked && c.gallery === gallery)
        ? asked
        : null
  const setView = (next: View) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev)
        if (next === null) p.delete('c')
        else p.set('c', next)
        return p
      },
      { replace: true },
    )

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [moving, setMoving] = useState<string[] | null>(null)
  const [movingCategory, setMovingCategory] = useState<GalleryCategory | null>(null)
  const [deleting, setDeleting] = useState<GalleryCategory | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const tree = categoryTree(state.categories, gallery)
  const shown = itemsIn(state.items, state.categories, gallery, view)
  const own = state.items.filter((i) => i.gallery === gallery)
  // Selections only ever hold images on screen.
  const picked = shown.filter((i) => selected.has(i.id))

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new view starts with nothing picked
  useEffect(() => setSelected(new Set()), [view])

  async function act(label: string, work: () => Promise<unknown>) {
    setBusy(label)
    setError(null)
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const uploadTarget = view === null || view === 'none' ? null : view

  function upload(files: FileList | File[] | null) {
    const images = [...(files ?? [])].filter((f) => f.type.startsWith('image/'))
    if (!images.length) {
      if (files?.length) setError('Only images can go in the Gallery.')
      return
    }
    void act('upload', () =>
      addItems(
        gallery,
        uploadTarget,
        images.map((f) => ({ blob: f, name: f.name.replace(/\.[a-z0-9]{2,5}$/i, '') })),
      ),
    )
    if (fileInput.current) fileInput.current.value = ''
  }

  function newCategory(parentId: string | null) {
    const parent = parentId ? state.categories.find((c) => c.id === parentId) : undefined
    const name = window.prompt(parent ? `New category in “${parent.name}”` : 'New category')
    if (!name?.trim()) return
    void act('category', async () => {
      const category = await createCategory(gallery, parentId, name)
      setView(category.id)
    })
  }

  function rename(category: GalleryCategory) {
    const name = window.prompt('Rename the category', category.name)
    if (name === null) return
    void act('category', () => renameCategory(category.id, name))
  }

  function askDelete(category: GalleryCategory) {
    const ids = withDescendants(state.categories, category.id)
    const count = own.filter((i) => i.categoryId && ids.has(i.categoryId)).length
    if (count) {
      setDeleting(category)
      return
    }
    const subs = ids.size - 1
    if (
      !window.confirm(
        `Delete the category “${category.name}”${subs ? ` and its ${plural(subs, 'sub-category')}` : ''}?`,
      )
    )
      return
    void act('category', async () => {
      await deleteCategory(category.id, true)
      if (view && ids.has(view)) setView(null)
    })
  }

  const title =
    view === null
      ? `All ${galleries[gallery].name.toLowerCase()}`
      : categoryPath(state.categories, view === 'none' ? null : view)

  if (state.status === 'error')
    return (
      <p className="glass flex items-start gap-2 rounded-2xl px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        The Gallery can’t be opened in this browser ({state.error}).
      </p>
    )

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside aria-label="Categories" className="glass rounded-3xl p-3 lg:sticky lg:top-20">
        <div className="mb-2 flex items-center justify-between gap-2 px-2">
          <h2 className="text-sm font-semibold">Categories</h2>
          <button
            type="button"
            onClick={() => newCategory(null)}
            title="New top category"
            className="grid size-8 place-items-center rounded-lg text-purple-700 hover:bg-purple-500/10 dark:text-purple-200"
          >
            <FolderPlus className="size-4" aria-hidden="true" />
            <span className="sr-only">New category</span>
          </button>
        </div>
        <ul className="space-y-0.5">
          <ViewRow
            active={view === null}
            onClick={() => setView(null)}
            icon={<Images className="size-4 text-zinc-400" aria-hidden="true" />}
            label="All images"
            count={own.length}
          />
          <ViewRow
            active={view === 'none'}
            onClick={() => setView('none')}
            icon={<Inbox className="size-4 text-zinc-400" aria-hidden="true" />}
            label="No category"
            count={own.filter((i) => i.categoryId === null).length}
          />
        </ul>
        <hr className="my-2 border-zinc-200/70 dark:border-white/10" />
        {tree.length ? (
          <ul className="space-y-0.5">
            {tree.map((top) => (
              <CategoryRow
                key={top.id}
                node={top}
                view={view}
                items={own}
                categories={state.categories}
                onView={setView}
                onNew={newCategory}
                onRename={rename}
                onMove={setMovingCategory}
                onDelete={askDelete}
              />
            ))}
          </ul>
        ) : (
          <p className="px-2 py-3 text-xs text-zinc-500 dark:text-zinc-400">
            No categories yet. Make one to sort your images; they can hold one more level.
          </p>
        )}
      </aside>

      <section
        aria-label={title}
        className={cn(
          'glass min-h-80 rounded-3xl p-4 transition sm:p-5',
          dragOver && 'ring-2 ring-purple-400',
        )}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return
          event.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragOver(false)
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return
          event.preventDefault()
          // The page's own drop handler must not open a tool with these files.
          event.stopPropagation()
          setDragOver(false)
          upload(event.dataTransfer.files)
        }}
      >
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <div className="mr-auto min-w-0">
            <h2 className="truncate text-lg font-semibold">{title}</h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {plural(shown.length, 'image')} · {galleries[gallery].hint}
            </p>
          </div>
          {picked.length > 0 ? (
            <>
              <span className="text-sm font-medium tabular-nums">{picked.length} picked</span>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
                <X className="size-4" aria-hidden="true" />
                <span className="max-sm:sr-only">Clear</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  for (const item of picked) downloadBlob(item.blob, fileName(item))
                }}
              >
                <Download className="size-4" aria-hidden="true" />
                <span className="max-sm:sr-only">Download</span>
              </Button>
              <Button size="sm" onClick={() => setMoving(picked.map((i) => i.id))}>
                <FolderInput className="size-4" aria-hidden="true" />
                Move
              </Button>
              <Button
                size="sm"
                disabled={busy !== null}
                className="text-red-700 dark:text-red-300"
                onClick={() => {
                  if (
                    !window.confirm(
                      `Delete ${plural(picked.length, 'image')} from the Gallery? This can’t be undone.`,
                    )
                  )
                    return
                  void act('delete', async () => {
                    await removeItems(picked.map((i) => i.id))
                    setSelected(new Set())
                  })
                }}
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Delete
              </Button>
            </>
          ) : (
            <>
              {shown.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelected(new Set(shown.map((i) => i.id)))}
                >
                  <CheckSquare className="size-4" aria-hidden="true" />
                  <span className="max-sm:sr-only">Select all</span>
                </Button>
              )}
              <Button
                size="sm"
                variant="primary"
                disabled={busy === 'upload' || state.status !== 'ready'}
                onClick={() => fileInput.current?.click()}
                title={`Add images from your device to ${categoryPath(state.categories, uploadTarget)}`}
              >
                {busy === 'upload' ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="size-4" aria-hidden="true" />
                )}
                Upload
              </Button>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => upload(event.target.files)}
              />
            </>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {state.status === 'loading' ? (
          <div className={CARD_GRID}>
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="glass aspect-[9/16] animate-pulse rounded-3xl" />
            ))}
          </div>
        ) : shown.length ? (
          <ul className={CARD_GRID}>
            {shown.map((item, index) => (
              <ItemCard
                key={item.id}
                item={item}
                picked={selected.has(item.id)}
                category={categoryPath(state.categories, item.categoryId)}
                onMove={() => setMoving([item.id])}
                onDelete={() => {
                  if (
                    !window.confirm(`Delete “${item.name}” from the Gallery? This can’t be undone.`)
                  )
                    return
                  void act('delete', () => removeItems([item.id]))
                }}
                onPick={() => {
                  const next = new Set(selected)
                  if (next.has(item.id)) next.delete(item.id)
                  else next.add(item.id)
                  setSelected(next)
                }}
                onView={() =>
                  openLightbox(
                    shown.map((i) => ({
                      src: i.url,
                      name: fileName(i),
                      blob: i.blob,
                      caption: `${i.width}×${i.height} · ${categoryPath(state.categories, i.categoryId)}`,
                    })),
                    index,
                  )
                }
              />
            ))}
          </ul>
        ) : (
          <div className="grid place-items-center rounded-2xl border-2 border-dashed border-zinc-200 px-6 py-16 text-center dark:border-white/10">
            <Upload className="size-8 text-zinc-400" aria-hidden="true" />
            <p className="mt-3 font-medium">Nothing here yet</p>
            <p className="mt-1 max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
              Drop images here or upload them, or add results from an AI tool with its gallery
              button.
            </p>
          </div>
        )}
      </section>

      {moving && (
        <MoveItemsDialog
          count={moving.length}
          gallery={gallery}
          categories={state.categories}
          start={view === null || view === 'none' ? null : view}
          onClose={() => setMoving(null)}
          onMove={(g, c) =>
            act('move', async () => {
              await moveItems(moving, g, c)
              setMoving(null)
              setSelected(new Set())
            })
          }
        />
      )}
      {movingCategory && (
        <MoveCategoryDialog
          category={movingCategory}
          categories={state.categories}
          onClose={() => setMovingCategory(null)}
          onMove={(parentId) =>
            act('category', async () => {
              await moveCategory(movingCategory.id, parentId)
              setMovingCategory(null)
            })
          }
        />
      )}
      {deleting && (
        <DeleteCategoryDialog
          category={deleting}
          categories={state.categories}
          count={
            own.filter((i) => {
              const ids = withDescendants(state.categories, deleting.id)
              return i.categoryId !== null && ids.has(i.categoryId)
            }).length
          }
          onClose={() => setDeleting(null)}
          onDelete={(keepItems) =>
            act('category', async () => {
              const ids = withDescendants(state.categories, deleting.id)
              await deleteCategory(deleting.id, keepItems)
              setDeleting(null)
              if (view && ids.has(view)) setView(null)
            })
          }
        />
      )}
    </div>
  )
}

function fileName(item: GalleryItem): string {
  const type = item.blob.type
  const extension = type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png'
  return /\.[a-z0-9]{2,5}$/i.test(item.name) ? item.name : `${item.name}.${extension}`
}

function ViewRow({
  active,
  onClick,
  icon,
  label,
  count,
}: {
  active: boolean
  onClick: () => void
  icon: ReactNode
  label: string
  count: number
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active}
        className={cn(
          'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm transition',
          active ? 'bg-purple-500/15 font-semibold' : 'hover:bg-purple-500/10',
        )}
      >
        {icon}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span className="text-xs text-zinc-500 tabular-nums">{count}</span>
      </button>
    </li>
  )
}

function CategoryRow({
  node,
  view,
  items,
  categories,
  onView,
  onNew,
  onRename,
  onMove,
  onDelete,
}: {
  node: CategoryNode | GalleryCategory
  view: View
  items: GalleryItem[]
  categories: GalleryCategory[]
  onView: (view: View) => void
  onNew: (parentId: string | null) => void
  onRename: (category: GalleryCategory) => void
  onMove: (category: GalleryCategory) => void
  onDelete: (category: GalleryCategory) => void
}) {
  const [menu, setMenu] = useState(false)
  const box = useRef<HTMLLIElement>(null)
  const children = 'children' in node ? node.children : []
  const ids = withDescendants(categories, node.id)
  const count = items.filter((i) => i.categoryId !== null && ids.has(i.categoryId)).length
  const sub = node.parentId !== null
  const mark = useSyncMark('gallery.categories', node.id)
  // Where it could go: a move is offered only when there is somewhere to go.
  const canMove = sub
    ? true
    : categories.some(
        (c) =>
          c.gallery === node.gallery &&
          c.parentId === null &&
          c.id !== node.id &&
          canMoveCategory(categories, node.id, c.id),
      )

  useEffect(() => {
    if (!menu) return
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setMenu(false)
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setMenu(false)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  const item =
    'flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-purple-500/10'

  return (
    <li ref={box} className="relative">
      <div
        className={cn(
          'group flex items-center rounded-xl transition',
          view === node.id ? 'bg-purple-500/15' : 'hover:bg-purple-500/10',
        )}
      >
        <button
          type="button"
          onClick={() => onView(node.id)}
          aria-current={view === node.id}
          className={cn(
            'flex min-w-0 flex-1 items-center gap-2 py-2 text-left text-sm',
            sub ? 'pl-7' : 'pl-2.5',
            view === node.id && 'font-semibold',
          )}
        >
          {sub ? (
            <CornerDownRight className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
          ) : (
            <Folder className="size-4 shrink-0 text-purple-500" aria-hidden="true" />
          )}
          <span className="min-w-0 flex-1 truncate">{node.name}</span>
          {/* Categories are many and small: only one that is not in Drive yet is marked. */}
          {mark !== 'synced' && <SyncMark mark={mark} />}
          <span className="text-xs text-zinc-500 tabular-nums">{count}</span>
        </button>
        <button
          type="button"
          onClick={() => setMenu(!menu)}
          aria-expanded={menu}
          aria-label={`Actions for ${node.name}`}
          className="mr-1 grid size-7 shrink-0 place-items-center rounded-lg text-zinc-500 opacity-60 group-hover:opacity-100 hover:bg-purple-500/10 focus-visible:opacity-100"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </div>
      {menu && (
        <div className="dark:bg-night-800 absolute top-full right-0 z-30 mt-1 w-52 rounded-xl border border-zinc-200 bg-white p-1 shadow-xl dark:border-white/10">
          {canNestUnder(categories, node.id) && (
            <button
              type="button"
              className={item}
              onClick={() => {
                setMenu(false)
                onNew(node.id)
              }}
            >
              <FolderPlus className="size-4" aria-hidden="true" />
              New sub-category
            </button>
          )}
          <button
            type="button"
            className={item}
            onClick={() => {
              setMenu(false)
              onRename(node)
            }}
          >
            <Pencil className="size-4" aria-hidden="true" />
            Rename
          </button>
          {canMove && (
            <button
              type="button"
              className={item}
              onClick={() => {
                setMenu(false)
                onMove(node)
              }}
            >
              <FolderInput className="size-4" aria-hidden="true" />
              Move
            </button>
          )}
          <button
            type="button"
            className={cn(item, 'text-red-700 dark:text-red-300')}
            onClick={() => {
              setMenu(false)
              onDelete(node)
            }}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Delete
          </button>
        </div>
      )}
      {children.length > 0 && (
        <ul className="mt-0.5 space-y-0.5">
          {children.map((child) => (
            <CategoryRow
              key={child.id}
              node={child}
              view={view}
              items={items}
              categories={categories}
              onView={onView}
              onNew={onNew}
              onRename={onRename}
              onMove={onMove}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

const CARD_GRID = 'grid grid-cols-2 gap-4 md:grid-cols-3 2xl:grid-cols-4'

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** One image as a 9:16 card: the picture fills the frame, its details and actions below. */
function ItemCard({
  item,
  picked,
  category,
  onPick,
  onView,
  onMove,
  onDelete,
}: {
  item: GalleryItem
  picked: boolean
  category: string
  onPick: () => void
  onView: () => void
  onMove: () => void
  onDelete: () => void
}) {
  const tool = item.source ? getTool(item.source) : undefined
  const mark = useSyncMark('gallery.items', item.id)
  const Icon = tool?.icon
  return (
    <li>
      <article
        className={cn(
          'glass group flex h-full flex-col overflow-hidden rounded-3xl transition',
          picked && 'ring-2 ring-purple-500',
        )}
      >
        <div className="relative aspect-[9/16] overflow-hidden bg-zinc-900/5 dark:bg-black/30">
          <button
            type="button"
            onClick={onView}
            title="View, zoom and download"
            className="absolute inset-0 block size-full cursor-zoom-in"
          >
            <img
              src={item.url}
              alt={item.name}
              loading="lazy"
              draggable={false}
              className="absolute inset-0 size-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
          </button>
          {tool && Icon && (
            <span className="pointer-events-none absolute top-3 left-3 inline-flex max-w-[calc(100%-3.5rem)] items-center gap-1.5 truncate rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{tool.name}</span>
            </span>
          )}
          <button
            type="button"
            onClick={onPick}
            aria-pressed={picked}
            aria-label={picked ? `Unpick ${item.name}` : `Pick ${item.name}`}
            title={picked ? 'Picked' : 'Pick, to move, download or delete several'}
            className={cn(
              'absolute top-3 right-3 grid size-7 place-items-center rounded-lg border backdrop-blur transition',
              picked
                ? 'border-purple-400 bg-purple-500 text-white'
                : 'border-white/80 bg-black/40 text-white/0 opacity-0 group-hover:opacity-100 hover:text-white/70 focus-visible:opacity-100 max-sm:opacity-100',
            )}
          >
            <Check className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-1 p-4">
          <div className="flex items-center gap-1.5">
            <h3 className="min-w-0 flex-1 truncate font-semibold" title={item.name}>
              {item.name}
            </h3>
            <SyncMark mark={mark} />
          </div>
          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400" title={category}>
            {category}
          </p>
          <p className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
            {item.width}×{item.height} · {formatBytes(item.blob.size)} ·{' '}
            {dateFormat.format(item.createdAt)}
          </p>
          <div className="mt-auto flex items-center gap-1 pt-3">
            <Button
              size="sm"
              variant="ghost"
              onClick={() => downloadBlob(item.blob, fileName(item))}
              title="Download"
            >
              <Download className="size-4" aria-hidden="true" />
              <span className="sr-only">Download</span>
            </Button>
            <Button size="sm" variant="ghost" onClick={onMove} title="Move to another category">
              <FolderInput className="size-4" aria-hidden="true" />
              <span className="sr-only">Move</span>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto hover:bg-rose-500/10 hover:text-rose-600"
              onClick={onDelete}
              title="Delete from the Gallery"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              <span className="sr-only">Delete</span>
            </Button>
          </div>
        </div>
      </article>
    </li>
  )
}

function MoveItemsDialog({
  count,
  gallery,
  categories,
  start,
  onClose,
  onMove,
}: {
  count: number
  gallery: GalleryKind
  categories: GalleryCategory[]
  start: string | null
  onClose: () => void
  onMove: (gallery: GalleryKind, categoryId: string | null) => Promise<void>
}) {
  const [target, setTarget] = useState<{ gallery: GalleryKind; categoryId: string | null }>({
    gallery,
    categoryId: start,
  })
  const [busy, setBusy] = useState(false)
  return (
    <Modal
      title={`Move ${plural(count, 'image')}`}
      onClose={onClose}
      className="w-[min(520px,94vw)]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void onMove(target.gallery, target.categoryId).finally(() => setBusy(false))
            }}
          >
            Move here
          </Button>
        </>
      }
    >
      <CategoryPicker
        categories={categories}
        gallery={target.gallery}
        categoryId={target.categoryId}
        onChange={(g, c) => setTarget({ gallery: g, categoryId: c })}
      />
    </Modal>
  )
}

function MoveCategoryDialog({
  category,
  categories,
  onClose,
  onMove,
}: {
  category: GalleryCategory
  categories: GalleryCategory[]
  onClose: () => void
  onMove: (parentId: string | null) => Promise<void>
}) {
  const places = [
    ...(category.parentId !== null ? [{ id: null, name: 'Top level' }] : []),
    ...categoryTree(categories, category.gallery)
      .filter((c) => c.id !== category.parentId && canMoveCategory(categories, category.id, c.id))
      .map((c) => ({ id: c.id as string | null, name: c.name })),
  ]
  return (
    <Modal
      title={`Move “${category.name}”`}
      subtitle="Categories go two levels deep: a category can go under a top category, or to the top."
      onClose={onClose}
      className="w-[min(460px,94vw)]"
    >
      <ul className="space-y-0.5">
        {places.map((place) => (
          <li key={place.id ?? 'top'}>
            <button
              type="button"
              onClick={() => void onMove(place.id)}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm hover:bg-purple-500/10"
            >
              <Folder className="size-4 text-purple-500" aria-hidden="true" />
              {place.name}
            </button>
          </li>
        ))}
        {!places.length && (
          <li className="text-sm text-zinc-500">There is nowhere else it can go.</li>
        )}
      </ul>
    </Modal>
  )
}

function DeleteCategoryDialog({
  category,
  categories,
  count,
  onClose,
  onDelete,
}: {
  category: GalleryCategory
  categories: GalleryCategory[]
  count: number
  onClose: () => void
  onDelete: (keepItems: boolean) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const subs = withDescendants(categories, category.id).size - 1
  const above = category.parentId ? categoryPath(categories, category.parentId) : 'No category'
  const run = (keep: boolean) => {
    setBusy(true)
    void onDelete(keep).finally(() => setBusy(false))
  }
  return (
    <Modal
      title={`Delete “${category.name}”?`}
      onClose={onClose}
      className="w-[min(480px,94vw)]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={busy} onClick={() => run(true)}>
            Keep images
          </Button>
          <Button
            disabled={busy}
            className="text-red-700 dark:text-red-300"
            onClick={() => run(false)}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Delete images too
          </Button>
        </>
      }
    >
      <p className="text-sm">
        It holds {plural(count, 'image')}
        {subs ? ` in it and its ${plural(subs, 'sub-category')}` : ''}. Keep them (they move to “
        {above}”), or delete them for good.
      </p>
    </Modal>
  )
}
