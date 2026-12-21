import { describe, expect, it } from 'vitest'
import { nodeTypes } from './nodes'
import { builtInTemplates, templateKindOrder } from './templates'

describe('built-in templates', () => {
  it('wire existing ports of matching types, at most one wire into a single input', () => {
    for (const t of builtInTemplates) {
      const byId = new Map(t.workflow.nodes.map((n) => [n.id, n]))
      const into = new Map<string, number>()
      for (const e of t.workflow.edges) {
        const from = byId.get(e.from.node)
        const to = byId.get(e.to.node)
        expect(from, `${t.id}: ${e.from.node}`).toBeDefined()
        expect(to, `${t.id}: ${e.to.node}`).toBeDefined()
        if (!from || !to) continue
        const out = nodeTypes[from.type].outputs.find((p) => p.key === e.from.port)
        const inp = nodeTypes[to.type].inputs.find((p) => p.key === e.to.port)
        expect(out, `${t.id}: ${from.type}.${e.from.port}`).toBeDefined()
        expect(inp, `${t.id}: ${to.type}.${e.to.port}`).toBeDefined()
        if (!out || !inp) continue
        expect(out.type === inp.type || (out.type === 'Image' && inp.type === 'Images')).toBe(true)
        const key = `${e.to.node}.${e.to.port}`
        into.set(key, (into.get(key) ?? 0) + 1)
        if (!inp.many) expect(into.get(key), `${t.id}: ${key}`).toBe(1)
      }
    }
  })

  it('cover every AI image tool', () => {
    const tools = new Set(builtInTemplates.flatMap((t) => t.workflow.nodes.map((n) => n.type)))
    for (const type of [
      'prompt-to-image',
      'photo-remix',
      'fashion-extract',
      'clone-pose',
      'clone-expression',
      'character-create',
    ])
      expect(tools.has(type), type).toBe(true)
    for (const kind of templateKindOrder)
      expect(
        builtInTemplates.some((t) => t.kind === kind),
        kind,
      ).toBe(true)
    expect(new Set(builtInTemplates.map((t) => t.id)).size).toBe(builtInTemplates.length)
  })
})
