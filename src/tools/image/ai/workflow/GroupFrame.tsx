import { memo } from 'react'
import { cn } from '@/lib/cn'
import type { WorkflowNode } from './graph'
import { GROUP_HEADER, groupColors, groupSize } from './group'
import { titleOf } from './nodes'

interface Props {
  node: WorkflowNode
  selected: boolean
  /** Nodes inside, shown on the title bar. */
  count: number
  onHeaderPointerDown: (event: React.PointerEvent, node: WorkflowNode) => void
  onResizePointerDown: (event: React.PointerEvent, node: WorkflowNode) => void
}

/**
 * A group drawn behind the nodes. Only its title bar and its corner take the
 * pointer: inside the frame the canvas is still the canvas, for selecting
 * and for the nodes in it.
 */
function GroupFrameImpl({
  node,
  selected,
  count,
  onHeaderPointerDown,
  onResizePointerDown,
}: Props) {
  const { w, h } = groupSize(node)
  const color = groupColors[String(node.params.color)] ?? groupColors.purple
  return (
    <div
      data-node={node.id}
      className={cn(
        'pointer-events-none absolute rounded-2xl border-2',
        selected && 'ring-4 ring-purple-500/25',
      )}
      style={{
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
        title="Drag to move the group and the nodes inside it"
      >
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: color.edge }} />
        <span className="min-w-0 truncate text-sm font-bold">{titleOf(node)}</span>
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
