/**
 * Image Workflow: the graph itself, free of React and network code. Nodes
 * have typed ports; a wire joins an output to an input of a type it fits.
 * Wires go one way only, so the graph never loops, and the order things run
 * in comes from the wires.
 */

/** What travels on a wire. */
export type PortType =
  'Image' | 'Text' | 'Recipe' | 'Images' | 'Size' | 'Camera' | 'Pose' | 'Expression'

export interface PortSpec {
  key: string
  type: PortType
  /** Run is refused until a required input is wired. */
  required?: boolean
  /** Takes several wires (all others take one: a new wire replaces the old). */
  many?: boolean
}

export interface WorkflowNode {
  id: string
  type: string
  x: number
  y: number
  /** Shown on the card; the node type's name when empty. */
  title?: string
  /** The node type's own settings, as saved. */
  params: Record<string, unknown>
  /**
   * The group it was last found in. It stays in that group while its middle
   * is inside the frame, even where another group overlaps (see parentsOf).
   */
  parent?: string
}

export interface Edge {
  id: string
  from: { node: string; port: string }
  to: { node: string; port: string }
  /** Switched off: kept and drawn dashed, but nothing travels on it. */
  disabled?: boolean
}

export interface Workflow {
  nodes: WorkflowNode[]
  edges: Edge[]
}

export const EMPTY_WORKFLOW: Workflow = { nodes: [], edges: [] }

/** An output of type `from` may go into an input of type `to`. */
export function fits(from: PortType, to: PortType): boolean {
  return from === to || (from === 'Image' && to === 'Images')
}

/** Whether `target` can be reached from `from` along the wires. */
export function reaches(edges: Edge[], from: string, target: string): boolean {
  const seen = new Set<string>()
  const stack = [from]
  while (stack.length) {
    const current = stack.pop() as string
    if (current === target) return true
    if (seen.has(current)) continue
    seen.add(current)
    for (const e of edges) if (e.from.node === current) stack.push(e.to.node)
  }
  return false
}

/** The node and every node that feeds it, directly or not. */
export function upstream(edges: Edge[], id: string): Set<string> {
  const out = new Set<string>()
  const stack = [id]
  while (stack.length) {
    const current = stack.pop() as string
    if (out.has(current)) continue
    out.add(current)
    for (const e of edges) if (e.to.node === current) stack.push(e.from.node)
  }
  return out
}

/** The node and every node it feeds, directly or not. */
export function downstream(edges: Edge[], id: string): Set<string> {
  const out = new Set<string>()
  const stack = [id]
  while (stack.length) {
    const current = stack.pop() as string
    if (out.has(current)) continue
    out.add(current)
    for (const e of edges) if (e.from.node === current) stack.push(e.to.node)
  }
  return out
}

/** Node ids in an order where each comes after everything that feeds it. */
export function topoOrder(workflow: Workflow): string[] {
  const indegree = new Map(workflow.nodes.map((n) => [n.id, 0]))
  for (const e of workflow.edges)
    if (indegree.has(e.to.node)) indegree.set(e.to.node, (indegree.get(e.to.node) ?? 0) + 1)
  const queue = workflow.nodes.filter((n) => indegree.get(n.id) === 0).map((n) => n.id)
  const order: string[] = []
  while (queue.length) {
    const current = queue.shift() as string
    order.push(current)
    for (const e of workflow.edges) {
      if (e.from.node !== current) continue
      const left = (indegree.get(e.to.node) ?? 0) - 1
      indegree.set(e.to.node, left)
      if (left === 0) queue.push(e.to.node)
    }
  }
  return order
}

/** The workflow as it runs: wires switched off are left out. */
export function liveWorkflow(workflow: Workflow): Workflow {
  return workflow.edges.some((e) => e.disabled)
    ? { ...workflow, edges: workflow.edges.filter((e) => !e.disabled) }
    : workflow
}

/** Switches one wire off, or back on. */
export function toggleEdge(workflow: Workflow, id: string): Workflow {
  return {
    ...workflow,
    edges: workflow.edges.map((e) =>
      e.id === id ? (e.disabled ? withoutDisabled(e) : { ...e, disabled: true }) : e,
    ),
  }
}

function withoutDisabled(edge: Edge): Edge {
  const { disabled: _, ...rest } = edge
  return rest
}

/** Removes one wire. */
export function removeEdge(workflow: Workflow, id: string): Workflow {
  return { ...workflow, edges: workflow.edges.filter((e) => e.id !== id) }
}

/** The wires into one input, switched off ones too. */
export function wiresInto(workflow: Workflow, node: string, port: string): Edge[] {
  return workflow.edges.filter((e) => e.to.node === node && e.to.port === port)
}

export type ConnectResult =
  | { ok: true; workflow: Workflow }
  | { ok: false; reason: 'self' | 'type' | 'loop'; message: string }

/**
 * Adds a wire, if it is allowed: not into the same node, matching types, no
 * loop. Into an input that takes one wire, it replaces the wire already there.
 */
export function connect(
  workflow: Workflow,
  from: { node: string; port: string; type: PortType },
  to: { node: string; port: PortSpec },
  id: string,
): ConnectResult {
  if (from.node === to.node)
    return { ok: false, reason: 'self', message: 'A node cannot feed itself.' }
  if (!fits(from.type, to.port.type)) {
    const hint =
      from.type === 'Images' && to.port.type === 'Image'
        ? ' Wire it through an Output node and pick one image.'
        : ''
    return {
      ok: false,
      reason: 'type',
      message: `${from.type} cannot go into ${to.port.key} (${to.port.type}).${hint}`,
    }
  }
  if (reaches(workflow.edges, to.node, from.node))
    return {
      ok: false,
      reason: 'loop',
      message: 'That would make a loop. A workflow runs one way.',
    }
  const kept = to.port.many
    ? workflow.edges.filter(
        (e) =>
          !(
            e.to.node === to.node &&
            e.to.port === to.port.key &&
            e.from.node === from.node &&
            e.from.port === from.port
          ),
      )
    : workflow.edges.filter((e) => !(e.to.node === to.node && e.to.port === to.port.key))
  return {
    ok: true,
    workflow: {
      ...workflow,
      edges: [
        ...kept,
        {
          id,
          from: { node: from.node, port: from.port },
          to: { node: to.node, port: to.port.key },
        },
      ],
    },
  }
}

/** Removes nodes and every wire that touches them. */
export function removeNodes(workflow: Workflow, ids: Set<string>): Workflow {
  return {
    nodes: workflow.nodes.filter((n) => !ids.has(n.id)),
    edges: workflow.edges.filter((e) => !ids.has(e.from.node) && !ids.has(e.to.node)),
  }
}

/**
 * Copies nodes (and the wires between them) with fresh ids, moved by an
 * offset: for Duplicate and for templates.
 */
export function cloneNodes(
  source: Workflow,
  ids: Set<string>,
  offset: { x: number; y: number },
  newId: () => string,
): Workflow {
  const map = new Map<string, string>()
  const nodes = source.nodes
    .filter((n) => ids.has(n.id))
    .map((n) => {
      const id = newId()
      map.set(n.id, id)
      return { ...n, id, x: Math.round(n.x + offset.x), y: Math.round(n.y + offset.y) }
    })
    // A group copied along keeps its nodes; one left behind lets them go.
    .map((n) => {
      const { parent, ...rest } = n
      const to = parent ? map.get(parent) : undefined
      return to ? { ...rest, parent: to } : rest
    })
  const edges = source.edges
    .filter((e) => map.has(e.from.node) && map.has(e.to.node))
    .map((e) => ({
      id: newId(),
      from: { node: map.get(e.from.node) as string, port: e.from.port },
      to: { node: map.get(e.to.node) as string, port: e.to.port },
      ...(e.disabled ? { disabled: true } : {}),
    }))
  return { nodes, edges }
}

/** A workflow read from storage: anything malformed is dropped, never thrown. */
export function sanitizeWorkflow(value: unknown, knownTypes: Set<string>): Workflow {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<Workflow>
  const nodes = (Array.isArray(v.nodes) ? v.nodes : []).filter(
    (n): n is WorkflowNode =>
      !!n &&
      typeof n.id === 'string' &&
      typeof n.type === 'string' &&
      knownTypes.has(n.type) &&
      Number.isFinite(n.x) &&
      Number.isFinite(n.y),
  )
  const ids = new Set(nodes.map((n) => n.id))
  const edges = (Array.isArray(v.edges) ? v.edges : []).filter(
    (e): e is Edge =>
      !!e &&
      typeof e.id === 'string' &&
      ids.has(e.from?.node) &&
      ids.has(e.to?.node) &&
      typeof e.from.port === 'string' &&
      typeof e.to.port === 'string',
  )
  return {
    nodes: nodes.map((n) => {
      const { parent, ...rest } = n
      return {
        ...rest,
        params: n.params && typeof n.params === 'object' ? n.params : {},
        ...(typeof parent === 'string' && ids.has(parent) ? { parent } : {}),
      }
    }),
    edges,
  }
}
