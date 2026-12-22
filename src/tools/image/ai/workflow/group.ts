/**
 * Group frames: a node of type "group" drawn behind the others. A node
 * belongs to a group while its middle is inside the frame, so dragging a
 * node in or out adds or takes it away. The group a node is in is stored on
 * it, so where two frames overlap a node keeps its own group (see parentsOf).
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

const area = (r: Rect) => r.w * r.h

const holds = (frame: Rect, r: Rect) =>
  r.x >= frame.x &&
  r.y >= frame.y &&
  r.x + r.w <= frame.x + frame.w &&
  r.y + r.h <= frame.y + frame.h

const holdsMiddle = (frame: Rect, r: Rect) => {
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  return cx > frame.x && cx < frame.x + frame.w && cy > frame.y && cy < frame.y + frame.h
}

/** A group can hold a node: its middle is inside; a group only when all of it is, and it is smaller. */
function canHold(frame: Rect, r: Rect, node: WorkflowNode) {
  return isGroup(node) ? holds(frame, r) && area(frame) > area(r) : holdsMiddle(frame, r)
}

/**
 * The group each node and group belongs to, directly: none when it is in no
 * group. A node stays in the group it was in (its stored parent) while that
 * group can still hold it, so a group dragged over another never takes its
 * nodes. Otherwise it goes to a group its middle is in (a group only to a
 * bigger group that holds all of it): the inner of nested frames, and where
 * frames only overlap, the one on top.
 */
export function parentsOf(
  workflow: Workflow,
  measure: Measure = guessSize,
): Map<string, string | undefined> {
  const rects = new Map(workflow.nodes.map((n) => [n.id, rectOf(n, measure)]))
  const groups = workflow.nodes.filter(isGroup)
  const byId = new Map(groups.map((g) => [g.id, g]))
  const top = new Map(workflow.nodes.map((n, i) => [n.id, i]))
  const parents = new Map<string, string | undefined>()
  for (const n of workflow.nodes) {
    const r = rects.get(n.id) as Rect
    const stored = n.parent ? byId.get(n.parent) : undefined
    if (stored && stored.id !== n.id && canHold(rects.get(stored.id) as Rect, r, n)) {
      parents.set(n.id, stored.id)
      continue
    }
    let best: WorkflowNode | undefined
    for (const g of groups) {
      if (g.id === n.id) continue
      const frame = rects.get(g.id) as Rect
      if (!canHold(frame, r, n)) continue
      if (!best) {
        best = g
        continue
      }
      const bestFrame = rects.get(best.id) as Rect
      const inner = holds(bestFrame, frame) && !holds(frame, bestFrame)
      const outer = holds(frame, bestFrame) && !holds(bestFrame, frame)
      if (inner || (!outer && (top.get(g.id) ?? 0) > (top.get(best.id) ?? 0))) best = g
    }
    parents.set(n.id, best?.id)
  }
  // A loop of stored parents (groups that hold each other) is broken where it closes.
  for (const n of workflow.nodes) {
    const seen = new Set<string>([n.id])
    let p = parents.get(n.id)
    while (p) {
      if (seen.has(p)) {
        parents.set(n.id, undefined)
        break
      }
      seen.add(p)
      p = parents.get(p)
    }
  }
  return parents
}

/**
 * Writes each node's group into it (see parentsOf), so it keeps it from now
 * on. The same workflow when nothing changed.
 */
export function settleParents(workflow: Workflow, measure: Measure = guessSize): Workflow {
  const parents = parentsOf(workflow, measure)
  let changed = false
  const nodes = workflow.nodes.map((n) => {
    const p = parents.get(n.id)
    if (p === n.parent) return n
    changed = true
    const { parent: _old, ...rest } = n
    return p ? { ...rest, parent: p } : rest
  })
  return changed ? { ...workflow, nodes } : workflow
}

/** Everything inside a group: the nodes and groups in it, and what those groups hold. */
export function membersOf(
  workflow: Workflow,
  group: WorkflowNode,
  measure: Measure = guessSize,
): Set<string> {
  const parents = parentsOf(workflow, measure)
  const ids = new Set<string>()
  for (const n of workflow.nodes) {
    // Up the chain of groups: a member when the group is on it.
    const seen = new Set<string>()
    let p = parents.get(n.id)
    while (p && !seen.has(p)) {
      if (p === group.id) {
        ids.add(n.id)
        break
      }
      seen.add(p)
      p = parents.get(p)
    }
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

/**
 * The order things are drawn in, back to front. The nodes' order in the
 * workflow is their stacking order (later is on top, see raise), and a group
 * is drawn just below what it holds: a group and its nodes move up and down
 * the stack together, so one group never splits another's nodes.
 */
export function stackOrder(
  nodes: WorkflowNode[],
  parents: Map<string, string | undefined>,
): WorkflowNode[] {
  const children = new Map<string | undefined, WorkflowNode[]>()
  for (const n of nodes) {
    const p = parents.get(n.id)
    const list = children.get(p) ?? []
    list.push(n)
    children.set(p, list)
  }
  const out: WorkflowNode[] = []
  const seen = new Set<string>()
  const visit = (n: WorkflowNode) => {
    if (seen.has(n.id)) return
    seen.add(n.id)
    out.push(n)
    for (const c of children.get(n.id) ?? []) visit(c)
  }
  for (const n of children.get(undefined) ?? []) visit(n)
  // Anything a broken chain of groups left out still shows.
  for (const n of nodes) visit(n)
  return out
}

/**
 * Brings nodes to the top of the stack, with the groups they are in, keeping
 * their order among themselves. The same array when they are already on top.
 */
export function raise(
  nodes: WorkflowNode[],
  ids: Set<string>,
  parents: Map<string, string | undefined>,
): WorkflowNode[] {
  const up = new Set<string>()
  for (const id of ids) {
    let p: string | undefined = id
    while (p && !up.has(p)) {
      up.add(p)
      p = parents.get(p)
    }
  }
  const moved = nodes.filter((n) => up.has(n.id))
  if (!moved.length) return nodes
  const tail = nodes.slice(nodes.length - moved.length)
  if (tail.every((n, i) => n === moved[i])) return nodes
  return [...nodes.filter((n) => !up.has(n.id)), ...moved]
}
