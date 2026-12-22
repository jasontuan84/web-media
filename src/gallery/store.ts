import { useEffect, useSyncExternalStore } from 'react'
import { changeChannel, mustReload, wrote } from '@/lib/changes'
import { fromStored, pointerPaths, sweep, toStored } from '@/lib/files/store'
import {
  canMoveCategory,
  canNestUnder,
  cleanName,
  type GalleryCategory,
  type GalleryItemRecord,
  type GalleryKind,
  MAX_ITEM_NAME,
  nameTaken,
  withDescendants,
} from './model'

/*
 * The Gallery's records, kept in this browser until deleted: categories and
 * items in their own IndexedDB database, each item's image a file in the
 * site's private folder, gallery/ (src/lib/files/store.ts). Read once into
 * memory; images are read from disk only when shown.
 */

export interface GalleryItem extends GalleryItemRecord {
  /** Object URL of the image, for <img>. */
  url: string
}

export const GALLERY_DB = 'webmedia-gallery'
const NAME = GALLERY_DB
const VERSION = 1
const FOLDER = 'gallery'
type StoreName = 'categories' | 'items'

let opening: Promise<IDBDatabase> | null = null

export function openGalleryDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('categories'))
        db.createObjectStore('categories', { keyPath: 'id' })
      if (!db.objectStoreNames.contains('items'))
        db.createObjectStore('items', { keyPath: 'id' }).createIndex('gallery', 'gallery')
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        opening = null
      }
      resolve(db)
    }
    request.onerror = () => {
      opening = null
      reject(request.error)
    }
  })
  return opening
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/** Puts and deletes in one transaction: all of it is saved, or none. */
async function write(
  store: StoreName,
  { put = [], remove = [] }: { put?: unknown[]; remove?: string[] },
): Promise<void> {
  const db = await openGalleryDb()
  const tx = db.transaction(store, 'readwrite')
  for (const value of put) tx.objectStore(store).put(value)
  for (const key of remove) tx.objectStore(store).delete(key)
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Saving was cancelled.'))
  })
  wrote(channel)
}

const channel = changeChannel(NAME)

async function readAll<T>(store: StoreName): Promise<T[]> {
  const db = await openGalleryDb()
  return done<T[]>(db.transaction(store).objectStore(store).getAll() as IDBRequest<T[]>)
}

/* State, outside React: every page that shows the Gallery reads the same. */

type Status = 'loading' | 'ready' | 'error'

interface Snapshot {
  status: Status
  error?: string
  categories: GalleryCategory[]
  items: GalleryItem[]
}

let snapshot: Snapshot = { status: 'loading', categories: [], items: [] }
let started: Promise<void> | null = null
const listeners = new Set<() => void>()

function set(change: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...change }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const newestFirst = (a: GalleryItem, b: GalleryItem) => b.createdAt - a.createdAt

function withUrl(record: GalleryItemRecord): GalleryItem {
  return { ...record, url: URL.createObjectURL(record.blob) }
}

function toRecord({ url: _url, ...record }: GalleryItem): GalleryItemRecord {
  return record
}

function problem(error: unknown): string {
  if (error instanceof DOMException && error.name === 'QuotaExceededError')
    return 'The browser is out of space. Delete images you no longer need.'
  return error instanceof Error ? error.message : String(error)
}

/** Reads the Gallery once; every hook calls it. */
export function startGallery(): Promise<void> {
  started ??= Promise.all([
    readAll<GalleryCategory>('categories'),
    readAll<GalleryItemRecord>('items').then((records) => fromStored(records)),
  ])
    .then(([categories, records]) => {
      // Items added while reading stay.
      const known = new Set(records.map((r) => r.id))
      const items = [
        ...records.map(withUrl),
        ...snapshot.items.filter((i) => !known.has(i.id)),
      ].sort(newestFirst)
      set({ status: 'ready', error: undefined, categories, items })
      void sweepFiles()
    })
    .catch((error: unknown) => {
      started = null
      set({ status: 'error', error: problem(error) })
    })
  return started
}

/** Reads everything again, as it is saved now: another tab or sync changed it. */
async function reload() {
  try {
    const [categories, records] = await Promise.all([
      readAll<GalleryCategory>('categories'),
      readAll<GalleryItemRecord>('items').then((list) => fromStored(list)),
    ])
    const old = new Map(snapshot.items.map((i) => [i.id, i]))
    const items = records
      .map((record) => {
        const before = old.get(record.id)
        // An unchanged image keeps its URL; the others get one.
        if (before && before.blob.size === record.blob.size && before.name === record.name)
          return { ...record, url: before.url }
        return withUrl(record)
      })
      .sort(newestFirst)
    const kept = new Set(items.map((i) => i.url))
    for (const item of snapshot.items) if (!kept.has(item.url)) URL.revokeObjectURL(item.url)
    set({ status: 'ready', error: undefined, categories, items })
  } catch (error) {
    set({ status: 'error', error: problem(error) })
  }
}

channel.listen((message) => {
  if (!mustReload(message) || !started) return
  void started.then(reload)
})

/** Deletes image files no item points to any more. */
async function sweepFiles() {
  try {
    const left = await readAll<unknown>('items')
    await sweep(FOLDER, pointerPaths(left))
  } catch {
    // Tried again next visit.
  }
}

export function useGallery(): Snapshot {
  useEffect(() => {
    void startGallery()
  }, [])
  return useSyncExternalStore(subscribe, () => snapshot)
}

/** Every item, once read: for pickers outside React. */
export async function allGalleryItems(): Promise<GalleryItem[]> {
  await startGallery()
  return snapshot.items
}

export async function galleryCategories(): Promise<GalleryCategory[]> {
  await startGallery()
  return snapshot.categories
}

/* Categories. */

function categoryProblem(
  gallery: GalleryKind,
  parentId: string | null,
  name: string,
  exceptId?: string,
): string | null {
  if (!name) return 'Give the category a name.'
  if (nameTaken(snapshot.categories, gallery, parentId, name, exceptId))
    return 'A category with that name is already there.'
  return null
}

export async function createCategory(
  gallery: GalleryKind,
  parentId: string | null,
  rawName: string,
): Promise<GalleryCategory> {
  await startGallery()
  const name = cleanName(rawName)
  const wrong = categoryProblem(gallery, parentId, name)
  if (wrong) throw new Error(wrong)
  // Each gallery has its own categories: a parent from another one is refused.
  if (parentId && !snapshot.categories.some((c) => c.id === parentId && c.gallery === gallery))
    throw new Error('That category is gone.')
  if (!canNestUnder(snapshot.categories, parentId))
    throw new Error('Categories go two levels deep: this one cannot hold another.')
  const category: GalleryCategory = {
    id: crypto.randomUUID(),
    gallery,
    parentId,
    name,
    createdAt: Date.now(),
  }
  await write('categories', { put: [category] })
  set({ categories: [...snapshot.categories, category] })
  return category
}

export async function renameCategory(id: string, rawName: string): Promise<void> {
  const category = snapshot.categories.find((c) => c.id === id)
  if (!category) return
  const name = cleanName(rawName)
  if (name === category.name) return
  const wrong = categoryProblem(category.gallery, category.parentId, name, id)
  if (wrong) throw new Error(wrong)
  const next = { ...category, name }
  await write('categories', { put: [next] })
  set({ categories: snapshot.categories.map((c) => (c.id === id ? next : c)) })
}

/** Puts a category under another top category, or at the top (null). */
export async function moveCategory(id: string, parentId: string | null): Promise<void> {
  const category = snapshot.categories.find((c) => c.id === id)
  if (!category || category.parentId === parentId) return
  if (!canMoveCategory(snapshot.categories, id, parentId))
    throw new Error('Categories go two levels deep: it cannot go there.')
  const wrong = categoryProblem(category.gallery, parentId, category.name, id)
  if (wrong) throw new Error(wrong)
  const next = { ...category, parentId }
  await write('categories', { put: [next] })
  set({ categories: snapshot.categories.map((c) => (c.id === id ? next : c)) })
}

/**
 * Deletes a category and its sub-categories. Their images are deleted too,
 * or, with `keepItems`, moved to the category above (or to no category).
 */
export async function deleteCategory(id: string, keepItems: boolean): Promise<void> {
  const category = snapshot.categories.find((c) => c.id === id)
  if (!category) return
  const gone = withDescendants(snapshot.categories, id)
  const inside = snapshot.items.filter((i) => i.categoryId !== null && gone.has(i.categoryId))
  if (keepItems) {
    const moved = inside.map((i) => ({ ...i, categoryId: category.parentId }))
    await write('items', { put: moved.map(toRecord) })
    const byId = new Map(moved.map((i) => [i.id, i]))
    set({ items: snapshot.items.map((i) => byId.get(i.id) ?? i) })
  } else if (inside.length) {
    await removeItems(inside.map((i) => i.id))
  }
  await write('categories', { remove: [...gone] })
  set({ categories: snapshot.categories.filter((c) => !gone.has(c.id)) })
}

/* Items. */

export interface NewItem {
  blob: Blob
  name: string
  /** The tool that made it. */
  source?: string
}

async function measure(blob: Blob): Promise<{ width: number; height: number }> {
  try {
    const bitmap = await createImageBitmap(blob)
    const size = { width: bitmap.width, height: bitmap.height }
    bitmap.close()
    return size
  } catch {
    throw new Error('This file is not an image the browser can open.')
  }
}

let askedToPersist = false

/** Adds images to a gallery and a category (null: none); returns them once saved. */
export async function addItems(
  gallery: GalleryKind,
  categoryId: string | null,
  list: NewItem[],
): Promise<GalleryItem[]> {
  await startGallery()
  if (categoryId && !snapshot.categories.some((c) => c.id === categoryId && c.gallery === gallery))
    throw new Error('That category is gone.')
  const now = Date.now()
  const records: GalleryItemRecord[] = []
  for (const [i, item] of list.entries()) {
    const size = await measure(item.blob)
    records.push({
      id: crypto.randomUUID(),
      gallery,
      categoryId,
      name: cleanName(item.name, MAX_ITEM_NAME) || 'Image',
      blob: item.blob,
      ...size,
      ...(item.source ? { source: item.source } : {}),
      // Kept in the order given, the first shown first.
      createdAt: now - i,
    })
  }
  try {
    const stored = await Promise.all(records.map((r) => toStored(r, FOLDER)))
    await write('items', { put: stored })
  } catch (error) {
    throw new Error(problem(error))
  }
  const added = records.map(withUrl)
  set({ items: [...added, ...snapshot.items].sort(newestFirst) })
  // Asks the browser, once, not to clear what the user keeps when the disk runs low.
  if (!askedToPersist) {
    askedToPersist = true
    void navigator.storage?.persist?.().catch(() => {})
  }
  return added
}

/** Moves images to another category, and gallery if given. */
export async function moveItems(
  ids: string[],
  gallery: GalleryKind,
  categoryId: string | null,
): Promise<void> {
  if (categoryId && !snapshot.categories.some((c) => c.id === categoryId && c.gallery === gallery))
    throw new Error('That category is gone.')
  const wanted = new Set(ids)
  const moved = snapshot.items
    .filter((i) => wanted.has(i.id))
    .map((i) => ({ ...i, gallery, categoryId }))
  if (!moved.length) return
  const stored = await Promise.all(moved.map((i) => toStored(toRecord(i), FOLDER)))
  await write('items', { put: stored })
  const byId = new Map(moved.map((i) => [i.id, i]))
  set({ items: snapshot.items.map((i) => byId.get(i.id) ?? i) })
}

/** Deletes images for good; their files go once nothing points to them. */
export async function removeItems(ids: string[]): Promise<void> {
  const wanted = new Set(ids)
  const gone = snapshot.items.filter((i) => wanted.has(i.id))
  if (!gone.length) return
  await write('items', { remove: gone.map((i) => i.id) })
  for (const item of gone) URL.revokeObjectURL(item.url)
  set({ items: snapshot.items.filter((i) => !wanted.has(i.id)) })
  void sweepFiles()
}

/** An item as a file, to hand to a tool like one chosen from the computer. */
export function galleryFile(item: GalleryItem): File {
  const type = item.blob.type || 'image/png'
  const extension = type === 'image/jpeg' ? 'jpg' : type === 'image/webp' ? 'webp' : 'png'
  const name = /\.[a-z0-9]{2,5}$/i.test(item.name) ? item.name : `${item.name}.${extension}`
  return new File([item.blob], name, { type })
}
