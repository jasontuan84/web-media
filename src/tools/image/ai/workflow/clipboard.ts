/**
 * Copy and paste of nodes: kept in this tab, so a copy can be pasted into
 * the same workflow or another one opened after it. Images and settings come
 * along; only the wires between the copied nodes do.
 */

import { cloneNodes, type Workflow } from './graph'

let copied: Workflow | null = null

/** Keeps a copy of some nodes and the wires between them, placed from 0,0. */
export function copyNodes(workflow: Workflow, ids: Set<string>): number {
  const nodes = workflow.nodes.filter((n) => ids.has(n.id))
  if (!nodes.length) return 0
  const minX = Math.min(...nodes.map((n) => n.x))
  const minY = Math.min(...nodes.map((n) => n.y))
  let n = 0
  copied = cloneNodes(workflow, ids, { x: -minX, y: -minY }, () => `c${n++}`)
  return copied.nodes.length
}

export function hasCopy(): boolean {
  return !!copied?.nodes.length
}

/** The copy with fresh ids, its top left corner at a point of the canvas. */
export function pasteNodes(at: { x: number; y: number }, newId: () => string): Workflow | null {
  if (!copied) return null
  return cloneNodes(copied, new Set(copied.nodes.map((n) => n.id)), at, newId)
}

/** For tests. */
export function clearCopy() {
  copied = null
}
