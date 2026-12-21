import { describe, expect, it } from 'vitest'
import type { Workflow } from './graph'
import { drawOrder, frameAround, membersOf, withMembers } from './group'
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

  it('frames nodes with room for the title bar', () => {
    const w = flow()
    const frame = frameAround(w, new Set(['a', 'b']))
    expect(frame?.x).toBeLessThan(20)
    expect(frame?.y).toBeLessThan(60 - 36)
    // A frame made around nodes holds them.
    const g = { ...makeNode('group', 'new', frame?.x ?? 0, frame?.y ?? 0) }
    g.params = { ...g.params, w: frame?.w, h: frame?.h }
    const withNew = { ...w, nodes: [...w.nodes, g] }
    expect(membersOf(withNew, g).has('a')).toBe(true)
    expect(membersOf(withNew, g).has('b')).toBe(true)
  })

  it('draws groups first, the biggest furthest back', () => {
    expect(
      drawOrder(flow().nodes)
        .map((n) => n.id)
        .slice(0, 2),
    ).toEqual(['g', 'gi'])
  })
})
