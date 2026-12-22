import { describe, expect, it, vi } from 'vitest'

// The real customRefs module opens IndexedDB when imported; only its types are used here.
vi.mock('../character/customRefs', () => ({ allCustomRefs: async () => [] }))
vi.mock('@/gallery/store', () => ({}))

const png = (n: number) => new Blob([new Uint8Array(n)], { type: 'image/png' })

describe('saved images', () => {
  it('lists Gallery items with their category, and custom poses, newest first', async () => {
    const { toAssets, assetFile } = await import('./assets')
    const categories = [
      { id: 'sit', gallery: 'pose' as const, parentId: null, name: 'Sitting', createdAt: 0 },
      { id: 'chair', gallery: 'pose' as const, parentId: 'sit', name: 'Chair', createdAt: 0 },
    ]
    const item = (id: string, at: number, categoryId: string | null) => ({
      id,
      gallery: 'pose' as const,
      categoryId,
      name: `Pose ${id}`,
      blob: png(3),
      width: 1,
      height: 1,
      createdAt: at,
      url: '',
    })
    const refs = [
      {
        id: 'c1',
        kind: 'pose' as const,
        gender: 'male' as const,
        label: 'Lean',
        blob: png(2),
        width: 1,
        height: 1,
        createdAt: 15,
        url: '',
        dataUrl: '',
      },
    ]
    const list = toAssets([item('a', 10, 'chair'), item('b', 20, null)], categories, refs)
    expect(list.map((a) => a.id)).toEqual(['g:b', 'c:c1', 'g:a'])
    expect(list.map((a) => a.kind)).toEqual(['pose', 'my-pose', 'pose'])
    expect(list[2].category).toBe('Sitting / Chair')
    expect(list[0].category).toBeUndefined()
    const file = assetFile(list[0])
    expect(file.name).toBe('Pose b.png')
    expect(file.type).toBe('image/png')
  })
})
