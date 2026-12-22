import { describe, expect, it } from 'vitest'
import type { Workflow } from './graph'
import {
  frameAround,
  membersOf,
  parentsOf,
  raise,
  settleParents,
  stackOrder,
  withMembers,
} from './group'
import { makeNode } from './nodes'

function flow(): Workflow {
  const g = makeNode('group', 'g', 0, 0)
  g.params = { ...g.params, w: 600, h: 400 }
  const inner = makeNode('group', 'gi', 300, 50)
  inner.params = { ...inner.params, w: 250, h: 300 }
  return {
    nodes: [
      makeNode('text', 'a', 20, 60),
      makeNode('image', 'b', 320, 100),
      makeNode('note', 'far', 900, 900),
      g,
      inner,
    ],
    edges: [],
  }
}

describe('groups', () => {
  it('holds the nodes whose middle is inside, and groups that fit inside', () => {
    const w = flow()
    const outer = w.nodes[3]
    expect([...membersOf(w, outer)].sort()).toEqual(['a', 'b', 'gi'])
    expect([...membersOf(w, w.nodes[4])]).toEqual(['b'])
  })

  it('carries what is inside, nested groups too', () => {
    const w = flow()
    expect([...withMembers(w, new Set(['g']))].sort()).toEqual(['a', 'b', 'g', 'gi'])
    expect([...withMembers(w, new Set(['far']))]).toEqual(['far'])
  })

  it('keeps overlapping groups apart: moving one leaves the other and its nodes', () => {
    const left = makeNode('group', 'L', 0, 0)
    left.params = { ...left.params, w: 500, h: 400 }
    // Overlaps the left group's right side, and is smaller than it.
    const right = makeNode('group', 'R', 300, 100)
    right.params = { ...right.params, w: 450, h: 350 }
    const w: Workflow = {
      nodes: [
        left,
        right,
        makeNode('text', 'l', 20, 60),
        // Its middle is in both frames, and only the right one holds all of it.
        makeNode('note', 'r', 320, 150),
      ],
      edges: [],
    }
    expect([...withMembers(w, new Set(['L']))].sort()).toEqual(['L', 'l'])
    expect([...withMembers(w, new Set(['R']))].sort()).toEqual(['R', 'r'])
  })

  it('keeps a node in its own group when another group is dropped over it', () => {
    const a = makeNode('group', 'A', 0, 0)
    a.params = { ...a.params, w: 500, h: 400 }
    const b = makeNode('group', 'B', 1000, 0)
    b.params = { ...b.params, w: 500, h: 400 }
    let w: Workflow = {
      nodes: [a, b, makeNode('text', 'x', 1100, 100)],
      edges: [],
    }
    // x is found in B and keeps it from now on.
    w = settleParents(w)
    expect(w.nodes.find((n) => n.id === 'x')?.parent).toBe('B')
    // B is dragged with x onto A, on top of it: x's middle is inside both frames.
    w = {
      ...w,
      nodes: w.nodes.map((n) =>
        n.id === 'B' ? { ...n, x: 100, y: 50 } : n.id === 'x' ? { ...n, x: 200, y: 150 } : n,
      ),
    }
    // Then A is raised above B (selected): x still goes with B, not with A.
    w = { ...w, nodes: raise(w.nodes, new Set(['A']), parentsOf(w)) }
    expect([...withMembers(w, new Set(['A']))]).toEqual(['A'])
    expect([...withMembers(w, new Set(['B']))].sort()).toEqual(['B', 'x'])
    // Dragged out of B, into A alone, it joins A.
    w = { ...w, nodes: w.nodes.map((n) => (n.id === 'x' ? { ...n, x: -60, y: 250 } : n)) }
    expect(parentsOf(w).get('x')).toBe('A')
  })

  it('frames nodes with room for the title bar', () => {
    const w = flow()
    const frame = frameAround(w, new Set(['a', 'b']))
    expect(frame?.x).toBeLessThan(20)
    expect(frame?.y).toBeLessThan(60 - 36)
    // A frame made around nodes holds them.
    const g = { ...makeNode('group', 'new', frame?.x ?? 0, frame?.y ?? 0) }
    g.params = { ...g.params, w: frame?.w, h: frame?.h }
    // Without the inner group, which would keep b for itself (it is smaller and holds all of b).
    const withNew = { ...w, nodes: [...w.nodes.filter((n) => n.id !== 'gi'), g] }
    expect(membersOf(withNew, g).has('a')).toBe(true)
    expect(membersOf(withNew, g).has('b')).toBe(true)
  })

  it('draws a group just below its nodes, nested groups too', () => {
    const w = flow()
    const order = stackOrder(w.nodes, parentsOf(w)).map((n) => n.id)
    // Roots in the workflow's order (the note, then the group), each group followed by what it holds.
    expect(order).toEqual(['far', 'g', 'a', 'gi', 'b'])
  })

  it('raises nodes with their groups, and leaves an order already on top alone', () => {
    const w = flow()
    const parents = parentsOf(w)
    const raised = raise(w.nodes, new Set(['a']), parents)
    // a goes up with the group it is in; the rest keep their order below.
    expect(raised.map((n) => n.id)).toEqual(['b', 'far', 'gi', 'a', 'g'])
    expect(raise(raised, new Set(['a']), parents)).toBe(raised)
    // Drawn, the group and its nodes stay together, a now on top within it.
    expect(stackOrder(raised, parents).map((n) => n.id)).toEqual(['far', 'g', 'gi', 'b', 'a'])
  })
})
