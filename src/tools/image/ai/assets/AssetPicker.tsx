import { FolderOpen, LoaderCircle, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router'
import { cn } from '@/lib/cn'
import {
  type Asset,
  type AssetKind,
  assetFile,
  assetKindOrder,
  assetKinds,
  loadAssets,
} from './assets'

const PAGE = 60
const NONE: Asset[] = []

/** An image's top category: "Top" of "Top / Sub". */
const topOf = (a: Asset) => a.category?.split(' / ')[0]

/** Object URLs for the thumbnails shown, made and let go with them. */
function useUrls(assets: Asset[]): Map<string, string> {
  const [urls, setUrls] = useState(new Map<string, string>())
  useEffect(() => {
    const made = new Map(assets.map((a) => [a.id, URL.createObjectURL(a.blob)]))
    setUrls(made)
    return () => {
      for (const url of made.values()) URL.revokeObjectURL(url)
    }
  }, [assets])
  return urls
}

/**
 * Picks one saved image: one of the Gallery, by gallery and category, or one
 * of your poses and expressions. It comes back as a file,
 * to be prepared like one chosen from the computer.
 */
export function AssetPicker({
  open,
  onClose,
  onPick,
  title = 'Saved images',
  kind: opensOn,
}: {
  open: boolean
  onClose: () => void
  onPick: (file: File, asset: Asset) => void
  title?: string
  /** The group shown each time the picker opens, e.g. Outfit for an outfit photo; the last one looked at when left out. */
  kind?: AssetKind
}) {
  const [assets, setAssets] = useState<Asset[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [kind, setKind] = useState<AssetKind>(opensOn ?? 'photos')
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const dialog = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    setAssets(null)
    setProblem(null)
    setLimit(PAGE)
    if (opensOn) {
      setKind(opensOn)
      setCategory('all')
      setQuery('')
    }
    loadAssets()
      .then((list) => {
        if (alive) setAssets(list)
      })
      .catch((error: unknown) => {
        if (alive)
          setProblem(error instanceof Error ? error.message : 'Saved images could not be read.')
      })
    dialog.current?.focus()
    return () => {
      alive = false
    }
  }, [open, opensOn])

  const q = query.trim().toLowerCase()
  const ofKind = useMemo(() => (assets ?? []).filter((a) => a.kind === kind), [assets, kind])
  const categoriesHere = useMemo(
    () =>
      [...new Set(ofKind.flatMap((a) => (a.category ? [topOf(a) as string] : [])))].sort((x, y) =>
        x.localeCompare(y),
      ),
    [ofKind],
  )
  const matching = useMemo(
    () =>
      ofKind.filter(
        (a) =>
          (category === 'all' || topOf(a) === category) &&
          (!q || `${a.label} ${a.category ?? ''}`.toLowerCase().includes(q)),
      ),
    [ofKind, category, q],
  )
  const shown = useMemo(() => matching.slice(0, limit), [matching, limit])
  const urls = useUrls(open ? shown : NONE)

  if (!open) return null

  const count = (k: AssetKind) => (assets ?? []).filter((a) => a.kind === k).length

  return createPortal(
    // biome-ignore lint/a11y/noStaticElementInteractions: a click on the backdrop closes, as Escape does.
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape is handled on the dialog.
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-zinc-950/50 p-4 backdrop-blur-[2px]"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          }
        }}
        className="dark:bg-night-900 flex h-[min(680px,100%)] w-[min(980px,100%)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl outline-none dark:border-white/10"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-200 p-4 dark:border-white/10">
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-lg font-bold">
              <FolderOpen className="size-5 text-purple-500" aria-hidden="true" />
              {title}
            </h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{assetKinds[kind].hint}</p>
          </div>
          <label className="flex h-10 w-60 max-w-full items-center gap-2 rounded-xl border border-zinc-200 px-3 dark:border-white/10">
            <Search className="size-4 text-zinc-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setLimit(PAGE)
              }}
              placeholder="Search"
              aria-label="Search saved images"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-10 place-items-center rounded-xl border border-zinc-200 hover:bg-purple-500/10 dark:border-white/10"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav
            aria-label="Kinds"
            className="flex w-48 shrink-0 flex-col gap-0.5 border-r border-zinc-200 p-2.5 dark:border-white/10"
          >
            {assetKindOrder.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setKind(k)
                  setCategory('all')
                  setLimit(PAGE)
                }}
                aria-pressed={kind === k}
                className={cn(
                  'flex h-9 items-center gap-2 rounded-lg px-2.5 text-left text-sm',
                  kind === k
                    ? 'bg-purple-500/15 font-semibold'
                    : 'text-zinc-600 hover:bg-purple-500/5 dark:text-zinc-300',
                )}
              >
                {assetKinds[k].label}
                <span className="ml-auto text-xs text-zinc-400">{assets ? count(k) : ''}</span>
              </button>
            ))}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto p-3.5">
            {categoriesHere.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {['all', ...categoriesHere].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => {
                      setCategory(c)
                      setLimit(PAGE)
                    }}
                    aria-pressed={category === c}
                    className={cn(
                      'h-7 rounded-full border px-3 text-xs',
                      category === c
                        ? 'border-purple-400 bg-purple-500/15 font-semibold'
                        : 'border-zinc-200 hover:bg-purple-500/5 dark:border-white/10',
                    )}
                  >
                    {c === 'all' ? 'All categories' : c}
                  </button>
                ))}
              </div>
            )}
            {problem ? (
              <p className="text-sm text-rose-600">{problem}</p>
            ) : !assets ? (
              <p className="flex items-center gap-2 text-sm text-zinc-500">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Reading saved images…
              </p>
            ) : !matching.length ? (
              <p className="text-sm text-zinc-500">
                {q || category !== 'all' ? (
                  'No saved image matches.'
                ) : kind === 'my-pose' || kind === 'my-expression' ? (
                  `No ${kind === 'my-pose' ? 'poses' : 'expressions'} saved yet.`
                ) : (
                  <>
                    Nothing in {assetKinds[kind].label} yet. Add results with the gallery button of
                    an AI tool, or upload images in the{' '}
                    <Link
                      to={`/gallery/${kind}`}
                      className="underline decoration-dotted hover:text-purple-600"
                    >
                      Gallery
                    </Link>
                    .
                  </>
                )}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-[repeat(auto-fill,minmax(132px,1fr))] gap-2.5">
                  {shown.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => {
                        onPick(assetFile(a), a)
                        onClose()
                      }}
                      title={a.category ? `${a.label}\n${a.category}` : a.label}
                      className="group flex flex-col overflow-hidden rounded-xl border border-zinc-200 text-left hover:border-purple-400 focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none dark:border-white/10"
                    >
                      {/* A tall frame, the same for every card: the image fills it, cropped around its middle. */}
                      <span className="dark:bg-night-950 relative block aspect-[2/3] overflow-hidden bg-zinc-100">
                        {urls.get(a.id) && (
                          <img
                            src={urls.get(a.id)}
                            alt=""
                            loading="lazy"
                            className="absolute inset-0 size-full object-cover transition group-hover:scale-[1.03]"
                          />
                        )}
                      </span>
                      <span className="block px-2 py-1.5">
                        <span className="block truncate text-[11.5px] font-medium">{a.label}</span>
                        {a.category && (
                          <span className="block truncate text-[10.5px] text-zinc-500 dark:text-zinc-400">
                            {a.category}
                          </span>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
                {matching.length > shown.length && (
                  <button
                    type="button"
                    onClick={() => setLimit((n) => n + PAGE)}
                    className="mx-auto mt-4 block h-9 rounded-xl border border-zinc-200 px-4 text-sm hover:bg-purple-500/10 dark:border-white/10"
                  >
                    Show more ({matching.length - shown.length})
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
