import { memo, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import type { WorkflowNode } from './graph'
import { GROUP_HEADER, groupColors, groupSize } from './group'
import { titleOf } from './nodes'

interface Props {
  node: WorkflowNode
  /** Place in the stack: higher is drawn on top. */
  z: number
  selected: boolean
  /** Nodes inside, shown on the title bar. */
  count: number
  onHeaderPointerDown: (event: React.PointerEvent, node: WorkflowNode) => void
  onResizePointerDown: (event: React.PointerEvent, node: WorkflowNode) => void
  /** A new title, from editing it on the title bar. Empty goes back to the default. */
  onRename: (id: string, title: string) => void
}

/**
 * A group drawn behind the nodes. Only its title bar and its corner take the
 * pointer: inside the frame the canvas is still the canvas, for selecting
 * and for the nodes in it.
 */
function GroupFrameImpl({
  node,
  z,
  selected,
  count,
  onHeaderPointerDown,
  onResizePointerDown,
  onRename,
}: Props) {
  const { w, h } = groupSize(node)
  /** The title being typed, while the title bar is in edit mode. */
  const [draft, setDraft] = useState<string | null>(null)
  /** Set once the edit ended, so the blur of the field going away does nothing. */
  const done = useRef(false)
  const begin = () => {
    done.current = false
    setDraft(node.title ?? titleOf(node))
  }
  const finish = (save: boolean) => {
    if (done.current) return
    done.current = true
    if (save && draft !== null && draft.trim() !== (node.title ?? ''))
      onRename(node.id, draft.trim())
    setDraft(null)
  }
  const color = groupColors[String(node.params.color)] ?? groupColors.purple
  return (
    <div
      data-node={node.id}
      className={cn(
        'pointer-events-none absolute rounded-2xl border-2',
        selected && 'ring-4 ring-purple-500/25',
      )}
      style={{
        zIndex: z,
        left: node.x,
        top: node.y,
        width: w,
        height: h,
        background: color.tint,
        borderColor: color.edge,
      }}
    >
      <div
        onPointerDown={(event) => onHeaderPointerDown(event, node)}
        className="pointer-events-auto flex cursor-grab touch-none items-center gap-2 rounded-t-[14px] px-3 select-none active:cursor-grabbing"
        style={{ height: GROUP_HEADER, background: color.tint }}
        title="Drag to move the group and the nodes inside it, double click the title to rename it"
      >
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: color.edge }} />
        {draft === null ? (
          <button
            type="button"
            onDoubleClick={(event) => {
              event.stopPropagation()
              begin()
            }}
            onKeyDown={(event) => {
              if (event.key === 'F2' || event.key === 'Enter') {
                event.preventDefault()
                begin()
              }
            }}
            aria-label={`${titleOf(node)}: double click, F2 or Enter to rename`}
            className="min-w-0 cursor-grab truncate text-left text-sm font-bold"
          >
            {titleOf(node)}
          </button>
        ) : (
          <input
            // biome-ignore lint/a11y/noAutofocus: it opens on a double click to type the new title.
            autoFocus
            value={draft}
            aria-label="Group title"
            maxLength={80}
            onChange={(event) => setDraft(event.target.value)}
            onPointerDown={(event) => event.stopPropagation()}
            onFocus={(event) => event.currentTarget.select()}
            onBlur={() => finish(true)}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Enter') finish(true)
              else if (event.key === 'Escape') finish(false)
            }}
            className="dark:bg-night-800 h-7 min-w-0 flex-1 rounded-md border border-purple-400 bg-white px-1.5 text-sm font-bold outline-none"
          />
        )}
        <span className="shrink-0 text-[11px] text-zinc-500 dark:text-zinc-400">
          {count} {count === 1 ? 'node' : 'nodes'}
        </span>
      </div>
      <button
        type="button"
        aria-label={`Resize ${titleOf(node)}`}
        onPointerDown={(event) => onResizePointerDown(event, node)}
        className="pointer-events-auto absolute right-0 bottom-0 size-5 cursor-nwse-resize touch-none"
      >
        <svg viewBox="0 0 20 20" className="size-full" aria-hidden="true">
          <path
            d="M18 8 L8 18 M18 13 L13 18"
            stroke={color.edge}
            strokeWidth={2}
            strokeLinecap="round"
          />
        </svg>
      </button>
    </div>
  )
}

export const GroupFrame = memo(GroupFrameImpl)
