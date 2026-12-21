import { LayoutTemplate, Search, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { MIME_TEMPLATE } from './Canvas'
import { guessSize } from './group'
import { nodeTypes, titleOf } from './nodes'
import { type Template, type TemplateKind, templateKindOrder, templateKinds } from './templates'
import { groupColor } from './ui'

type Tab = 'all' | TemplateKind | 'mine'

interface Props {
  open: boolean
  onClose: () => void
  templates: Template[]
  onAdd: (template: Template) => void
  onDelete: (template: Template) => void
}

/** A small map of a template's nodes and wires, coloured by node group. */
function TemplateMap({ template }: { template: Template }) {
  const nodes = template.workflow.nodes.filter((n) => n.type !== 'group' && n.type !== 'note')
  if (!nodes.length) return null
  const boxes = new Map(
    nodes.map((n) => {
      const size = guessSize(n)
      return [n.id, { x: n.x, y: n.y, w: size.w, h: Math.min(size.h, 110), node: n }] as const
    }),
  )
  const all = [...boxes.values()]
  const minX = Math.min(...all.map((b) => b.x))
  const minY = Math.min(...all.map((b) => b.y))
  const maxX = Math.max(...all.map((b) => b.x + b.w))
  const maxY = Math.max(...all.map((b) => b.y + b.h))
  const pad = 30
  return (
    <svg
      viewBox={`${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`}
      className="h-28 w-full rounded-lg bg-zinc-50 dark:bg-black/20"
      role="img"
      aria-label={`${nodes.length} nodes: ${nodes.map((n) => titleOf(n)).join(', ')}`}
    >
      {template.workflow.edges.map((e) => {
        const a = boxes.get(e.from.node)
        const b = boxes.get(e.to.node)
        if (!a || !b) return null
        const x1 = a.x + a.w
        const y1 = a.y + a.h / 2
        const x2 = b.x
        const y2 = b.y + b.h / 2
        const mid = (x1 + x2) / 2
        return (
          <path
            key={e.id}
            d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`}
            fill="none"
            stroke="rgb(161 161 170 / 0.7)"
            strokeWidth={6}
          />
        )
      })}
      {all.map((b) => {
        const color = groupColor[nodeTypes[b.node.type]?.group ?? 'utility']
        return (
          <g key={b.node.id}>
            <rect
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx={18}
              fill={color}
              fillOpacity={0.16}
              stroke={color}
              strokeWidth={5}
            />
            <text
              x={b.x + 18}
              y={b.y + 44}
              fontSize={34}
              fontWeight={600}
              className="fill-zinc-700 dark:fill-zinc-200"
            >
              {titleOf(b.node).slice(0, 14)}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/** Templates: ready workflows for each AI image tool, and your own. */
export function TemplatesDialog({ open, onClose, templates, onAdd, onDelete }: Props) {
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
  const matching = templates.filter(
    (t) => !q || `${t.name} ${t.description ?? ''}`.toLowerCase().includes(q),
  )
  const inTab = (t: Template, id: Tab) =>
    id === 'all' || (id === 'mine' ? !t.builtIn : t.builtIn && t.kind === id)
  const shown = matching.filter((t) => inTab(t, tab))

  const tabs: { id: Tab; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: matching.length },
    ...templateKindOrder.map((k) => ({
      id: k as Tab,
      label: templateKinds[k].label,
      count: matching.filter((t) => inTab(t, k)).length,
    })),
    { id: 'mine', label: 'My templates', count: matching.filter((t) => !t.builtIn).length },
  ]

  const label = (t: Template) =>
    t.builtIn ? (t.kind ? templateKinds[t.kind].label : 'Template') : 'My template'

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
        aria-label="Templates"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onClose()
          }
        }}
        className="dark:bg-night-900 flex h-[min(680px,100%)] w-[min(1000px,100%)] flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10"
      >
        <div className="flex flex-wrap items-center gap-3 border-b border-zinc-200 p-4 dark:border-white/10">
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold">Templates</h2>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Ready workflows for each AI image tool, added already wired. Drag one onto the canvas,
              or press Add.
            </p>
          </div>
          <label className="flex h-10 w-64 max-w-full items-center gap-2 rounded-xl border border-zinc-200 px-3 dark:border-white/10">
            <Search className="size-4 text-zinc-400" aria-hidden="true" />
            <input
              ref={search}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search templates"
              aria-label="Search templates"
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close templates"
            className="grid size-10 place-items-center rounded-xl border border-zinc-200 hover:bg-purple-500/10 dark:border-white/10"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <div className="flex min-h-0 flex-1">
          <nav
            aria-label="Tools"
            className="flex w-52 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-zinc-200 p-2.5 dark:border-white/10"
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
                  t.id === 'mine' && 'mt-2',
                )}
              >
                {t.label}
                <span className="ml-auto text-xs text-zinc-400">{t.count}</span>
              </button>
            ))}
          </nav>
          <div className="min-w-0 flex-1 overflow-y-auto p-3.5">
            {tab !== 'all' && (
              <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
                {tab === 'mine'
                  ? 'Saved in this browser from selected nodes, without their images.'
                  : templateKinds[tab].hint}
              </p>
            )}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(270px,1fr))] gap-2.5">
              {shown.map((t) => (
                // biome-ignore lint/a11y/noStaticElementInteractions: dragging is a shortcut; the Add button does the same from the keyboard.
                <div
                  key={t.id}
                  draggable
                  onDragStart={(event) => {
                    event.dataTransfer.setData(MIME_TEMPLATE, t.id)
                    event.dataTransfer.effectAllowed = 'copy'
                    // After the browser has taken its drag image: then step aside for the drop.
                    window.setTimeout(() => setDragging(true), 0)
                  }}
                  onDragEnd={() => setDragging(false)}
                  className="flex cursor-grab flex-col gap-2.5 rounded-xl border border-zinc-200 p-3 hover:border-purple-300 dark:border-white/10 dark:hover:border-purple-400/40"
                >
                  <TemplateMap template={t} />
                  <div className="flex items-start gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-pink-500/10 text-pink-500">
                      <LayoutTemplate className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{t.name}</p>
                      <p className="text-[11px] text-pink-500">{label(t)}</p>
                    </div>
                    {!t.builtIn && (
                      <button
                        type="button"
                        onClick={() => onDelete(t)}
                        aria-label={`Delete the template ${t.name}`}
                        className="grid size-8 place-items-center rounded-lg text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onAdd(t)}
                      className="h-8 rounded-lg border border-purple-300/60 bg-purple-500/10 px-3 text-xs font-semibold hover:bg-purple-500/20"
                    >
                      Add
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {t.description ??
                      `${t.workflow.nodes.length} nodes and ${t.workflow.edges.length} wires.`}
                  </p>
                </div>
              ))}
            </div>
            {!shown.length && (
              <p className="text-sm text-zinc-500">
                {tab === 'mine' && !q
                  ? 'No templates of your own yet. Select nodes on the canvas and press Save as template.'
                  : 'No template matches that search.'}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
