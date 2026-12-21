import { describe, expect, it, vi } from 'vitest'

const png = (n: number) => new Blob([new Uint8Array(n)], { type: 'image/png' })
const photo = png(5)

vi.mock('@/ai/projects/db', () => ({
  getAll: async (store: string) =>
    store === 'projects'
      ? [{ id: 'p1', tool: 'clone-pose', name: 'Poses' }]
      : [
          {
            id: 'r1',
            projectId: 'p1',
            tool: 'clone-pose',
            prompt: '',
            title: 'Clone pose',
            startedAt: 10,
            slots: [
              { status: 'done', blob: png(3), note: 'Crouching · on the floor' },
              { status: 'error' },
            ],
            references: [{ name: 'me.jpg', blob: photo, role: 'Photo' }],
          },
          {
            id: 'r2',
            projectId: 'p1',
            tool: 'clone-pose',
            prompt: '',
            startedAt: 20,
            slots: [],
            // The same photo again: listed once.
            references: [{ name: 'me.jpg', blob: photo }],
          },
          {
            id: 'r3',
            projectId: 'gone',
            startedAt: 30,
            slots: [{ status: 'done', blob: png(1) }],
            references: [],
          },
        ],
}))
vi.mock('../character/customRefs', () => ({
  allCustomRefs: async () => [
    { id: 'c1', kind: 'pose', gender: 'male', label: 'Lean', blob: png(2), createdAt: 5 },
  ],
}))

describe('saved images', () => {
  it('lists results, photos once, and custom poses, newest first', async () => {
    const { loadAssets, assetFile } = await import('./assets')
    const list = await loadAssets()
    expect(list.map((a) => a.kind)).toEqual(['result', 'photo', 'pose'])
    expect(list[0].label).toContain('Crouching')
    expect(list[0].project?.name).toBe('Poses')
    const file = assetFile(list[0])
    expect(file.name).toMatch(/\.png$/)
    expect(file.type).toBe('image/png')
  })
})
