import { describe, expect, it } from 'vitest'
import {
  cloneNodes,
  connect,
  fits,
  removeNodes,
  sanitizeWorkflow,
  topoOrder,
  upstream,
  type Workflow,
} from './graph'
import { knownTypes, makeNode, nodeTypes } from './nodes'

const port = (type: string, key: string) => {
  const p = nodeTypes[type].inputs.find((i) => i.key === key)
  if (!p) throw new Error(`no ${type}.${key}`)
  return p
}

/** text → prompt → generate → output */
function chain(): Workflow {
  return {
    nodes: [
      makeNode('text', 't', 0, 0),
      makeNode('prompt-to-image', 'p', 0, 0),
      makeNode('generate', 'g', 0, 0),
      makeNode('output', 'o', 0, 0),
    ],
    edges: [
      { id: 'e1', from: { node: 't', port: 'text' }, to: { node: 'p', port: 'prompt' } },
      { id: 'e2', from: { node: 'p', port: 'recipe' }, to: { node: 'g', port: 'recipe' } },
      { id: 'e3', from: { node: 'g', port: 'images' }, to: { node: 'o', port: 'images' } },
    ],
  }
}

describe('fits', () => {
  it('takes the same type, and one image where many go', () => {
    expect(fits('Image', 'Image')).toBe(true)
    expect(fits('Image', 'Images')).toBe(true)
    expect(fits('Images', 'Image')).toBe(false)
    expect(fits('Text', 'Image')).toBe(false)
  })
})

describe('connect', () => {
  it('refuses a node feeding itself', () => {
    const w = chain()
    const r = connect(
      w,
      { node: 'g', port: 'images', type: 'Images' },
      { node: 'g', port: port('generate', 'recipe') },
      'x',
    )
    expect(r).toMatchObject({ ok: false, reason: 'self' })
  })

  it('refuses the wrong type, with a hint for many images into one', () => {
    const w = { ...chain(), nodes: [...chain().nodes, makeNode('photo-remix', 'r', 0, 0)] }
    const r = connect(
      w,
      { node: 'g', port: 'images', type: 'Images' },
      { node: 'r', port: port('photo-remix', 'template') },
      'x',
    )
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.reason).toBe('type')
      expect(r.message).toContain('Output')
    }
  })

  it('refuses a loop', () => {
    const w = { ...chain(), nodes: [...chain().nodes, makeNode('photo-remix', 'r', 0, 0)] }
    const a = connect(
      w,
      { node: 'o', port: 'picked', type: 'Image' },
      { node: 'r', port: port('photo-remix', 'template') },
      'a',
    )
    expect(a.ok).toBe(true)
    if (!a.ok) return
    const b = connect(
      a.workflow,
      { node: 'r', port: 'recipe', type: 'Recipe' },
      { node: 'g', port: port('generate', 'recipe') },
      'b',
    )
    expect(b).toMatchObject({ ok: false, reason: 'loop' })
  })

  it('replaces the wire of a single input, adds to an input that takes many', () => {
    const w = {
      ...chain(),
      nodes: [
        ...chain().nodes,
        makeNode('text', 't2', 0, 0),
        makeNode('image', 'i1', 0, 0),
        makeNode('image', 'i2', 0, 0),
      ],
    }
    const a = connect(
      w,
      { node: 't2', port: 'text', type: 'Text' },
      { node: 'p', port: port('prompt-to-image', 'prompt') },
      'a',
    )
    if (!a.ok) throw new Error('refused')
    expect(a.workflow.edges.filter((e) => e.to.node === 'p' && e.to.port === 'prompt')).toEqual([
      expect.objectContaining({ from: { node: 't2', port: 'text' } }),
    ])
    const b = connect(
      a.workflow,
      { node: 'i1', port: 'image', type: 'Image' },
      { node: 'p', port: port('prompt-to-image', 'refs') },
      'b',
    )
    if (!b.ok) throw new Error('refused')
    const c = connect(
      b.workflow,
      { node: 'i2', port: 'image', type: 'Image' },
      { node: 'p', port: port('prompt-to-image', 'refs') },
      'c',
    )
    if (!c.ok) throw new Error('refused')
    expect(c.workflow.edges.filter((e) => e.to.port === 'refs')).toHaveLength(2)
  })
})

describe('walking the graph', () => {
  it('finds what is upstream and orders nodes', () => {
    const w = chain()
    expect([...upstream(w.edges, 'g')].sort()).toEqual(['g', 'p', 't'])
    const order = topoOrder(w)
    expect(order.indexOf('t')).toBeLessThan(order.indexOf('p'))
    expect(order.indexOf('g')).toBeLessThan(order.indexOf('o'))
  })

  it('removes nodes with their wires', () => {
    const w = removeNodes(chain(), new Set(['p']))
    expect(w.nodes.map((n) => n.id)).toEqual(['t', 'g', 'o'])
    expect(w.edges.map((e) => e.id)).toEqual(['e3'])
  })

  it('copies nodes and only the wires between them', () => {
    let n = 0
    const part = cloneNodes(chain(), new Set(['g', 'o']), { x: 10, y: 20 }, () => `c${n++}`)
    expect(part.nodes.map((x) => [x.type, x.x, x.y])).toEqual([
      ['generate', 10, 20],
      ['output', 10, 20],
    ])
    expect(part.edges).toHaveLength(1)
    expect(part.edges[0].from.node).toBe(part.nodes[0].id)
  })
})

describe('sanitizeWorkflow', () => {
  it('drops unknown nodes and wires to nowhere', () => {
    const w = sanitizeWorkflow(
      {
        nodes: [...chain().nodes, { id: 'z', type: 'mystery', x: 0, y: 0, params: {} }, { id: 5 }],
        edges: [
          ...chain().edges,
          { id: 'e9', from: { node: 'z', port: 'x' }, to: { node: 'g', port: 'recipe' } },
        ],
      },
      knownTypes,
    )
    expect(w.nodes.map((n) => n.id)).toEqual(['t', 'p', 'g', 'o'])
    expect(w.edges.map((e) => e.id)).toEqual(['e1', 'e2', 'e3'])
  })

  it('never throws on rubbish', () => {
    expect(sanitizeWorkflow(null, knownTypes)).toEqual({ nodes: [], edges: [] })
    expect(sanitizeWorkflow('x', knownTypes)).toEqual({ nodes: [], edges: [] })
  })
})
