/**
 * The Gallery: images the user keeps, sorted into six galleries (Location,
 * Pose, Expression, Hair, Outfit, Photos). Each gallery has its own categories, two
 * levels deep: a top category may hold sub-categories, a sub-category may
 * not. An item sits in one category, or in none (the gallery's root).
 *
 * This module does no I/O: the rules of the tree, unit-tested. store.ts keeps
 * the records.
 */

export type GalleryKind = 'location' | 'pose' | 'expression' | 'hair' | 'outfit' | 'photos'

export interface GalleryInfo {
  kind: GalleryKind
  name: string
  /** One line under the title. */
  hint: string
}

export const galleryOrder: GalleryKind[] = [
  'location',
  'pose',
  'expression',
  'hair',
  'outfit',
  'photos',
]

export const galleries: Record<GalleryKind, GalleryInfo> = {
  location: {
    kind: 'location',
    name: 'Location',
    hint: 'Places and backdrops to put people in.',
  },
  pose: { kind: 'pose', name: 'Pose', hint: 'Poses on a mannequin, from Clone Pose or your own.' },
  expression: {
    kind: 'expression',
    name: 'Expression',
    hint: 'Faces and expressions, from Clone Expression or your own.',
  },
  hair: {
    kind: 'hair',
    name: 'Hair',
    hint: 'Hairstyles on a mannequin from the front, side and back, from Clone Hair or your own.',
  },
  outfit: {
    kind: 'outfit',
    name: 'Outfit',
    hint: 'Clothes and accessories, from Fashion Item Extraction or your own.',
  },
  photos: {
    kind: 'photos',
    name: 'Photos',
    hint: 'Finished images from the AI image tools and your uploads.',
  },
}

export function isGalleryKind(value: unknown): value is GalleryKind {
  return typeof value === 'string' && (galleryOrder as string[]).includes(value)
}

/** The gallery a tool's results go to by default; the add dialog can pick another. */
export function galleryForTool(tool: string): GalleryKind {
  switch (tool) {
    case 'clone-pose':
      return 'pose'
    case 'clone-expression':
      return 'expression'
    case 'clone-hair':
      return 'hair'
    case 'fashion-extract':
      return 'outfit'
    default:
      return 'photos'
  }
}

/** Categories go two levels deep. */
export const MAX_DEPTH = 2
export const MAX_CATEGORY_NAME = 60
export const MAX_ITEM_NAME = 120

export interface GalleryCategory {
  id: string
  gallery: GalleryKind
  /** The top category it is under; null for a top category. */
  parentId: string | null
  name: string
  createdAt: number
}

export interface GalleryItemRecord {
  id: string
  gallery: GalleryKind
  /** null: at the gallery's root, in no category. */
  categoryId: string | null
  name: string
  blob: Blob
  width: number
  height: number
  /** The tool that made it; missing for uploads. */
  source?: string
  createdAt: number
}

export function cleanName(name: string, max = MAX_CATEGORY_NAME): string {
  return name.replace(/\s+/g, ' ').trim().slice(0, max)
}

/** How deep a category is: 1 for a top category, 2 for a sub-category. */
export function depthOf(categories: GalleryCategory[], id: string): number {
  const category = categories.find((c) => c.id === id)
  if (!category) return 0
  return category.parentId ? 1 + depthOf(categories, category.parentId) : 1
}

/** Whether a new category may go under `parentId` (null: at the top). */
export function canNestUnder(categories: GalleryCategory[], parentId: string | null): boolean {
  if (parentId === null) return true
  const parent = categories.find((c) => c.id === parentId)
  return !!parent && depthOf(categories, parentId) < MAX_DEPTH
}

/** Whether a category may move under `parentId`: two levels at most, never under itself. */
export function canMoveCategory(
  categories: GalleryCategory[],
  id: string,
  parentId: string | null,
): boolean {
  if (parentId === id) return false
  if (parentId === null) return true
  const parent = categories.find((c) => c.id === parentId)
  const category = categories.find((c) => c.id === id)
  if (!parent || !category || parent.gallery !== category.gallery) return false
  // The new parent must be a top category, and this one must have no children of its own.
  const hasChildren = categories.some((c) => c.parentId === id)
  return parent.parentId === null && !hasChildren
}

/** The name is taken by a sibling (same parent, case ignored). */
export function nameTaken(
  categories: GalleryCategory[],
  gallery: GalleryKind,
  parentId: string | null,
  name: string,
  exceptId?: string,
): boolean {
  const lower = cleanName(name).toLowerCase()
  return categories.some(
    (c) =>
      c.gallery === gallery &&
      c.parentId === parentId &&
      c.id !== exceptId &&
      c.name.toLowerCase() === lower,
  )
}

export interface CategoryNode extends GalleryCategory {
  children: GalleryCategory[]
}

const byName = (a: GalleryCategory, b: GalleryCategory) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })

/** A gallery's categories as a tree, sorted by name at each level. */
export function categoryTree(categories: GalleryCategory[], gallery: GalleryKind): CategoryNode[] {
  const own = categories.filter((c) => c.gallery === gallery)
  return own
    .filter((c) => c.parentId === null)
    .sort(byName)
    .map((top) => ({ ...top, children: own.filter((c) => c.parentId === top.id).sort(byName) }))
}

/** The category and every category under it. */
export function withDescendants(categories: GalleryCategory[], id: string): Set<string> {
  const out = new Set([id])
  for (const c of categories) if (c.parentId === id) out.add(c.id)
  return out
}

/** "Top / Sub", for a category's place in its gallery. */
export function categoryPath(categories: GalleryCategory[], id: string | null): string {
  if (id === null) return 'No category'
  const category = categories.find((c) => c.id === id)
  if (!category) return 'No category'
  const parent = category.parentId ? categories.find((c) => c.id === category.parentId) : undefined
  return parent ? `${parent.name} / ${category.name}` : category.name
}

/**
 * The items shown for a category: its own and those of its sub-categories.
 * `null` shows the whole gallery; 'none' only the items in no category.
 */
export function itemsIn<T extends Pick<GalleryItemRecord, 'gallery' | 'categoryId'>>(
  items: T[],
  categories: GalleryCategory[],
  gallery: GalleryKind,
  category: string | null | 'none',
): T[] {
  const own = items.filter((i) => i.gallery === gallery)
  if (category === null) return own
  if (category === 'none') return own.filter((i) => i.categoryId === null)
  const ids = withDescendants(categories, category)
  return own.filter((i) => i.categoryId !== null && ids.has(i.categoryId))
}
