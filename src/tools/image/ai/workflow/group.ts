/**
 * Group frames: a node of type "group" drawn behind the others. A node
 * belongs to a group while its middle is inside the frame, so dragging a
 * node in or out adds or takes it away; nothing else is stored.
 */

import type { Workflow, WorkflowNode } from './graph'
import { nodeTypes } from './nodes'

export const GROUP_HEADER = 36
const PADDING = 24
export const MIN_GROUP = { w: 180, h: 110 }

export const groupColors: Record<string, { label: string; tint: string; edge: string }> = {
  purple: { label: 'Purple', tint: 'rgb(168 85 247 / 0.08)', edge: 'rgb(168 85 247 / 0.55)' },
  blue: { label: 'Blue', tint: 'rgb(56 189 248 / 0.08)', edge: 'rgb(56 189 248 / 0.55)' },
  green: { label: 'Green', tint: 'rgb(52 211 153 / 0.08)', edge: 'rgb(52 211 153 / 0.55)' },
  amber: { label: 'Amber', tint: 'rgb(251 191 36 / 0.09)', edge: 'rgb(251 191 36 / 0.6)' },
  rose: { label: 'Rose', tint: 'rgb(251 113 133 / 0.08)', edge: 'rgb(251 113 133 / 0.55)' },
  slate: { label: 'Slate', tint: 'rgb(148 163 184 / 0.1)', edge: 'rgb(148 163 184 / 0.6)' },
}

export const isGroup = (node: WorkflowNode) => node.type === 'group'

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** A node's size as drawn, or a fair guess before it is. */
export type Measure = (node: WorkflowNode) => { w: number; h: number }

export const guessSize: Measure = (node) =>
  isGroup(node) ? groupSize(node) : { w: nodeTypes[node.type]?.width ?? 220, h: 140 }

/** The size of the drawn node, read from the page: canvas units, as offsets ignore the zoom. */
export const measureOnPage: Measure = (node) => {
  if (isGroup(node)) return groupSize(node)
  const el = document.querySelector<HTMLElement>(`[data-node="${CSS.escape(node.id)}"]`)
  return el ? { w: el.offsetWidth, h: el.offsetHeight } : guessSize(node)
}

export function groupSize(node: WorkflowNode): { w: number; h: number } {
  const n = (v: unknown, fallback: number, min: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.round(v)) : fallback
  return { w: n(node.params.w, 400, MIN_GROUP.w), h: n(node.params.h, 260, MIN_GROUP.h) }
}

export function rectOf(node: WorkflowNode, measure: Measure = guessSize): Rect {
  const { w, h } = measure(node)
  return { x: node.x, y: node.y, w, h }
}

/** The nodes (and smaller groups) inside a group: their middle is within its frame. */
export function membersOf(
  workflow: Workflow,
  group: WorkflowNode,
  measure: Measure = guessSize,
): Set<string> {
  const frame = rectOf(group, measure)
  const ids = new Set<string>()
  for (const n of workflow.nodes) {
    if (n.id === group.id) continue
    const r = rectOf(n, measure)
    // A group inside a group only when it fits inside it.
    if (isGroup(n) && (r.w >= frame.w || r.h >= frame.h)) continue
    const cx = r.x + r.w / 2
    const cy = r.y + r.h / 2
    if (cx > frame.x && cx < frame.x + frame.w && cy > frame.y && cy < frame.y + frame.h)
      ids.add(n.id)
  }
  return ids
}

/** The ids with every member of the groups among them, nested groups too. */
export function withMembers(
  workflow: Workflow,
  ids: Set<string>,
  measure: Measure = guessSize,
): Set<string> {
  const out = new Set(ids)
  const queue = [...ids]
  while (queue.length) {
    const id = queue.pop()
    const node = workflow.nodes.find((n) => n.id === id)
    if (!node || !isGroup(node)) continue
    for (const id of membersOf(workflow, node, measure))
      if (!out.has(id)) {
        out.add(id)
        queue.push(id)
      }
  }
  return out
}

/** A group frame around some nodes, with room for its title bar. */
export function frameAround(
  workflow: Workflow,
  ids: Set<string>,
  measure: Measure = guessSize,
): Rect | undefined {
  const rects = workflow.nodes.filter((n) => ids.has(n.id)).map((n) => rectOf(n, measure))
  if (!rects.length) return undefined
  const left = Math.min(...rects.map((r) => r.x)) - PADDING
  const top = Math.min(...rects.map((r) => r.y)) - PADDING - GROUP_HEADER
  const right = Math.max(...rects.map((r) => r.x + r.w)) + PADDING
  const bottom = Math.max(...rects.map((r) => r.y + r.h)) + PADDING
  return {
    x: Math.round(left),
    y: Math.round(top),
    w: Math.round(right - left),
    h: Math.round(bottom - top),
  }
}

/** Groups first: they are drawn behind, bigger ones further back. */
export function drawOrder(nodes: WorkflowNode[]): WorkflowNode[] {
  const groups = nodes.filter(isGroup)
  const area = (n: WorkflowNode) => groupSize(n).w * groupSize(n).h
  return [...groups.sort((a, b) => area(b) - area(a)), ...nodes.filter((n) => !isGroup(n))]
}
