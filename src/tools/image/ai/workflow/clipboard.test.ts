import { afterEach, describe, expect, it } from 'vitest'
import { clearCopy, copyNodes, hasCopy, pasteNodes } from './clipboard'
import type { Workflow } from './graph'
import { makeNode } from './nodes'

afterEach(clearCopy)

describe('copy and paste', () => {
  const w: Workflow = {
    nodes: [
      { ...makeNode('text', 't', 100, 200), params: { text: 'hello' } },
      makeNode('prompt-to-image', 'p', 400, 220),
      makeNode('generate', 'g', 700, 200),
    ],
    edges: [
      { id: 'a', from: { node: 't', port: 'text' }, to: { node: 'p', port: 'prompt' } },
      { id: 'b', from: { node: 'p', port: 'recipe' }, to: { node: 'g', port: 'recipe' } },
    ],
  }

  it('pastes the copied nodes with their settings and inner wires, under a point', () => {
    expect(hasCopy()).toBe(false)
    expect(copyNodes(w, new Set(['t', 'p']))).toBe(2)
    let n = 0
    const part = pasteNodes({ x: 1000, y: 50 }, () => `n${n++}`)
    expect(part?.nodes.map((x) => [x.type, x.x, x.y])).toEqual([
      ['text', 1000, 50],
      ['prompt-to-image', 1300, 70],
    ])
    expect(part?.nodes[0].params.text).toBe('hello')
    // The wire to Generate was not copied: Generate was not.
    expect(part?.edges).toHaveLength(1)
    expect(part?.nodes.every((x) => !['t', 'p'].includes(x.id))).toBe(true)
  })

  it('pastes again with fresh ids each time', () => {
    copyNodes(w, new Set(['t']))
    let n = 0
    const a = pasteNodes({ x: 0, y: 0 }, () => `n${n++}`)
    const b = pasteNodes({ x: 0, y: 0 }, () => `n${n++}`)
    expect(a?.nodes[0].id).not.toBe(b?.nodes[0].id)
  })
})
