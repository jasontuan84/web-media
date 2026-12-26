import { describe, expect, it } from 'vitest'
import {
  canMoveCategory,
  canNestUnder,
  categoryPath,
  categoryTree,
  depthOf,
  type GalleryCategory,
  galleryForTool,
  itemsIn,
  nameTaken,
} from './model'

const cat = (id: string, parentId: string | null, name = id): GalleryCategory => ({
  id,
  gallery: 'pose',
  parentId,
  name,
  createdAt: 0,
})

const categories = [
  cat('sit', null, 'Sitting'),
  cat('stand', null, 'Standing'),
  cat('chair', 'sit', 'Chair'),
  cat('floor', 'sit', 'Floor'),
]

describe('galleryForTool', () => {
  it('sends each tool to its gallery, Photos by default', () => {
    expect(galleryForTool('clone-pose')).toBe('pose')
    expect(galleryForTool('clone-expression')).toBe('expression')
    expect(galleryForTool('clone-hair')).toBe('hair')
    expect(galleryForTool('fashion-extract')).toBe('outfit')
    expect(galleryForTool('prompt-to-image')).toBe('photos')
    expect(galleryForTool('image-workflow')).toBe('photos')
  })
})

describe('depth rules', () => {
  it('counts levels', () => {
    expect(depthOf(categories, 'sit')).toBe(1)
    expect(depthOf(categories, 'chair')).toBe(2)
    expect(depthOf(categories, 'gone')).toBe(0)
  })

  it('nests two levels at most', () => {
    expect(canNestUnder(categories, null)).toBe(true)
    expect(canNestUnder(categories, 'sit')).toBe(true)
    expect(canNestUnder(categories, 'chair')).toBe(false)
    expect(canNestUnder(categories, 'gone')).toBe(false)
  })

  it('moves a category only where the tree stays two levels deep', () => {
    expect(canMoveCategory(categories, 'chair', 'stand')).toBe(true)
    expect(canMoveCategory(categories, 'chair', null)).toBe(true)
    // Has children: it cannot become a sub-category.
    expect(canMoveCategory(categories, 'sit', 'stand')).toBe(false)
    expect(canMoveCategory(categories, 'stand', 'chair')).toBe(false)
    expect(canMoveCategory(categories, 'stand', 'stand')).toBe(false)
  })
})

describe('names', () => {
  it('finds a sibling with the same name, case ignored', () => {
    expect(nameTaken(categories, 'pose', null, ' sitting ')).toBe(true)
    expect(nameTaken(categories, 'pose', 'stand', 'Chair')).toBe(false)
    expect(nameTaken(categories, 'pose', 'sit', 'chair', 'chair')).toBe(false)
    expect(nameTaken(categories, 'outfit', null, 'Sitting')).toBe(false)
  })

  it('writes a path', () => {
    expect(categoryPath(categories, 'floor')).toBe('Sitting / Floor')
    expect(categoryPath(categories, 'stand')).toBe('Standing')
    expect(categoryPath(categories, null)).toBe('No category')
  })
})

describe('categoryTree', () => {
  it('keeps each gallery to its own categories', () => {
    const outfit = { ...cat('summer', null, 'Summer'), gallery: 'outfit' as const }
    const all = [...categories, outfit]
    expect(categoryTree(all, 'pose').map((c) => c.name)).toEqual(['Sitting', 'Standing'])
    expect(categoryTree(all, 'outfit').map((c) => c.name)).toEqual(['Summer'])
    expect(categoryTree(all, 'photos')).toEqual([])
  })

  it('sorts by name and puts sub-categories under their parent', () => {
    const tree = categoryTree([...categories, cat('a', null, 'Action')], 'pose')
    expect(tree.map((c) => c.name)).toEqual(['Action', 'Sitting', 'Standing'])
    expect(tree[1].children.map((c) => c.name)).toEqual(['Chair', 'Floor'])
    expect(categoryTree(categories, 'outfit')).toEqual([])
  })
})

describe('itemsIn', () => {
  const items = [
    { id: '1', gallery: 'pose' as const, categoryId: 'sit' },
    { id: '2', gallery: 'pose' as const, categoryId: 'chair' },
    { id: '3', gallery: 'pose' as const, categoryId: null },
    { id: '4', gallery: 'photos' as const, categoryId: null },
  ]
  const ids = (list: { id: string }[]) => list.map((i) => i.id)

  it('shows a category with its sub-categories', () => {
    expect(ids(itemsIn(items, categories, 'pose', 'sit'))).toEqual(['1', '2'])
    expect(ids(itemsIn(items, categories, 'pose', 'chair'))).toEqual(['2'])
  })

  it('shows the whole gallery, or the items in no category', () => {
    expect(ids(itemsIn(items, categories, 'pose', null))).toEqual(['1', '2', '3'])
    expect(ids(itemsIn(items, categories, 'pose', 'none'))).toEqual(['3'])
  })
})
