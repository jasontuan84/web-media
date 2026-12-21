import { Search, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { MIME_NODE } from './Canvas'
import { groupOrder, groups, type NodeGroup, nodeTypes, portInfo } from './nodes'
import { groupColor, portColor } from './ui'

type Tab = 'all' | NodeGroup

interface Props {
  open: boolean
  onClose: () => void
  onAddNode: (type: string) => void
  /** Opens the Templates dialog. */
  onTemplates: () => void
}

/** The Node library: drag a card onto the canvas, or press Add. */
export function LibraryDialog({ open, onClose, onAddNode, onTemplates }: Props) {
  const [tab, setTab] = useState<Tab>('all')
  const [query, setQuery] = useState('')
  const [dragging, setDragging] = useState(false)
  const search = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setDragging(false)
      search.current?.focus()
    }
  }, [open])

  if (!open) return null

  const q = query.trim().toLowerCase()
  const types = Object.values(nodeTypes)
    .filter((t) => !q || `${t.name} ${t.description}`.toLowerCase().includes(q))
    .sort((a, b) => groupOrder.indexOf(a.group) - groupOrder.indexOf(b.group))
  const shownTypes = types.filter((t) => tab === 'all' || t.group === tab)

  const tabs: { id: Tab; label: string; color: string; count: number }[] = [
    { id: 'all', label: 'All', color: '#c4b5fd', count: types.length },
    ...groupOrder.map((g) => ({
      id: g as Tab,
      label: groups[g].label,
      color: groupColor[g],
      count: types.filter((t) => t.group === g).length,
    })),
  ]

  const startDrag = (event: React.DragEvent, mime: string, value: string) => {
    event.dataTransfer.setData(mime, value)
    event.dataTransfer.effectAllowed = 'copy'
    // After the browser has taken its drag image: then step aside for the drop.
    window.setTimeout(() => setDragging(true), 0)
  }

  return (
    <div
      className={cn(
        'absolute inset-0 z-30 grid place-items-center bg-zinc-950/40 p-4 backdrop-blur-[2px] transition-opacity dark:bg-black/55',
        dragging && 'pointer-events-none opacity-10',
      )}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Node library"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          }
        }}
        className="dark:bg-night-900 flex h-[min(640px,100%)] w-[min(940px,100%)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-200 p-4 dark:border-white/10">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">Node library</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Drag a card onto the canvas, or press Add. Ready workflows are in{' '}
              <button
                type="button"
                onClick={onTemplates}
                className="font-medium text-purple-700 underline-offset-2 hover:underline dark:text-purple-300"
              >
                Templates
              </button>
              .
            </p>
          </div>
          <label className="flex h-10 w-64 max-w-full items-center gap-2 rounded-xl border border-zinc-200 px-3 dark:border-white/10">
            <Search className="size-4 text-zinc-400" aria-hidden="true" />
            <input
              ref={search}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search nodes"
              aria-label="Search nodes"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close the library"
            className="grid size-10 place-items-center rounded-xl border border-zinc-200 hover:bg-purple-500/10 dark:border-white/10"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav
            aria-label="Groups"
            className="flex w-48 shrink-0 flex-col gap-0.5 border-r border-zinc-200 p-2.5 dark:border-white/10"
          >
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-pressed={tab === t.id}
                className={cn(
                  'flex h-9 items-center gap-2 rounded-lg px-2.5 text-left text-sm',
                  tab === t.id
                    ? 'bg-purple-500/15 font-semibold'
                    : 'text-zinc-600 hover:bg-purple-500/5 dark:text-zinc-300',
                )}
              >
                <span
                  className="size-2 rounded-[3px]"
                  style={{ background: t.color }}
                  aria-hidden="true"
                />
                {t.label}
                <span className="ml-auto text-xs text-zinc-400">{t.count}</span>
              </button>
            ))}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto p-3.5">
            {tab !== 'all' && (
              <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">{groups[tab].hint}</p>
            )}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-2.5">
              {shownTypes.map((t) => (
                // biome-ignore lint/a11y/noStaticElementInteractions: dragging is a shortcut; the Add button does the same from the keyboard.
                <div
                  key={t.type}
                  draggable
                  onDragStart={(event) => startDrag(event, MIME_NODE, t.type)}
                  onDragEnd={() => setDragging(false)}
                  className="flex cursor-grab flex-col gap-2 rounded-xl border border-zinc-200 p-3 hover:border-purple-300 dark:border-white/10 dark:hover:border-purple-400/40"
                >
                  <div className="flex items-center gap-2">
                    <span className="grid size-7 place-items-center rounded-lg bg-zinc-100 dark:bg-white/5">
                      <span
                        className="size-2.5 rounded-[3px]"
                        style={{ background: groupColor[t.group] }}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{t.name}</p>
                      <p className="text-[11px]" style={{ color: groupColor[t.group] }}>
                        {groups[t.group].label}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onAddNode(t.type)}
                      className="h-8 rounded-lg border border-purple-300/60 bg-purple-500/10 px-3 text-xs font-semibold hover:bg-purple-500/20"
                    >
                      Add
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {t.description}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {[
                      ...t.inputs.map((p) => ({ p, dir: 'in' })),
                      ...t.outputs.map((p) => ({ p, dir: 'out' })),
                    ].map(({ p, dir }) => (
                      <span
                        key={`${dir}-${p.key}`}
                        title={portInfo[p.type]}
                        className="rounded-md border px-1.5 py-0.5 text-[10.5px] text-zinc-600 dark:text-zinc-300"
                        style={{ borderColor: portColor[p.type] }}
                      >
                        {dir} {p.key}
                        {p.required ? '*' : ''}: {p.type}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            {!shownTypes.length && (
              <p className="text-sm text-zinc-500">No node matches that search.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
