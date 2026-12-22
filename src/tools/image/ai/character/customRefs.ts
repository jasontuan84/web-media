import { useEffect, useSyncExternalStore } from 'react'
import { changeChannel, mustReload, wrote } from '@/lib/changes'
import { fromStored, hasBlob, pointerPaths, sweep, toStored } from '@/lib/files/store'
import { type PreparedReference, toDataUrl } from '../prompt/references'
import type { BodyGender } from '../remix/body'
import { MAX_LABEL, type RefKind, type Seat } from './refs'

/*
 * The user's own pose and expression images, kept in this browser beside the
 * reference sheets: one list per kind and gender, as the sheets are. Their
 * records are in their own IndexedDB database and the images are files in
 * the site's private folder, character-refs/ (src/lib/files/store.ts),
 * prepared as references (scaled, without metadata). They outlive projects:
 * deleting a project keeps them.
 */

export interface CustomRef {
  id: string
  kind: RefKind
  gender: BodyGender
  label: string
  /** What a custom pose rests on; poses only. */
  seat?: Seat
  /** The pose or expression in words, as the sheets' cells have it; read when saved from a clone. */
  detail?: string
  blob: Blob
  width: number
  height: number
  createdAt: number
}

/** A stored image with what the page needs to show and send it. */
export interface LoadedRef extends CustomRef {
  url: string
  dataUrl: string
}

export const CUSTOM_REFS_DB = 'webmedia-character-refs'
const NAME = CUSTOM_REFS_DB
const STORE = 'refs'
const FOLDER = 'character-refs'

let opening: Promise<IDBDatabase> | null = null

export function openCustomRefsDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE))
        request.result.createObjectStore(STORE, { keyPath: 'id' })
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

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openCustomRefsDb()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const request = work(tx.objectStore(STORE))
    tx.oncomplete = () => {
      if (mode === 'readwrite') wrote(channel)
      resolve(request.result)
    }
    tx.onerror = () => reject(tx.error ?? request.error)
    tx.onabort = () => reject(tx.error ?? new Error('Saving the image was cancelled.'))
  })
}

const channel = changeChannel(NAME)

let items: LoadedRef[] = []
let started: Promise<void> | null = null
let error: string | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

async function load(record: CustomRef): Promise<LoadedRef> {
  return { ...record, url: URL.createObjectURL(record.blob), dataUrl: await toDataUrl(record.blob) }
}

/** Keeps the image of a record saved before images were files as a file; the record as it reads. */
async function moveBlobOut(record: CustomRef): Promise<CustomRef> {
  if (!hasBlob(record)) return fromStored(record)
  try {
    const stored = await toStored(record, FOLDER)
    if (stored !== record) await run('readwrite', (store) => store.put(stored))
  } catch {
    // Kept in the record as it was; tried again next visit.
  }
  return record
}

/** Reads the stored images once; later calls wait for the same read. */
export function startCustomRefs(): Promise<void> {
  started ??= run<CustomRef[]>('readonly', (store) => store.getAll())
    .then((records) => Promise.all(records.map(moveBlobOut)))
    .then((records) => {
      // Files of images deleted on an earlier visit, or of a save that failed.
      void run<unknown[]>('readonly', (store) => store.getAll())
        .then((left) => sweep(FOLDER, pointerPaths(left)))
        .catch(() => {})
      return Promise.all(records.map(load))
    })
    .then((loaded) => {
      // Images added while reading stay.
      const known = new Set(loaded.map((i) => i.id))
      items = [...loaded, ...items.filter((i) => !known.has(i.id))].sort(
        (a, b) => a.createdAt - b.createdAt,
      )
      emit()
    })
    .catch((e: unknown) => {
      error = e instanceof Error ? e.message : 'Saved images could not be read.'
      emit()
    })
  return started
}

// Another tab or sync changed the images: read them again, as they are saved now.
channel.listen((message) => {
  if (!mustReload(message) || !started) return
  run<CustomRef[]>('readonly', (store) => store.getAll())
    .then((records) => fromStored(records))
    .then((records) => Promise.all(records.map(load)))
    .then((loaded) => {
      for (const item of items) URL.revokeObjectURL(item.url)
      items = loaded.sort((a, b) => a.createdAt - b.createdAt)
      emit()
    })
    .catch(() => {})
})

/** The images of one kind and gender, oldest first, and a read or save error. */
export function useCustomRefs(kind: RefKind, gender: BodyGender) {
  useEffect(() => {
    startCustomRefs()
  }, [])
  const all = useSyncExternalStore(subscribe, () => items)
  const problem = useSyncExternalStore(subscribe, () => error)
  return { items: all.filter((i) => i.kind === kind && i.gender === gender), error: problem }
}

/** Every saved pose and expression, of both genders, once they are read. */
export async function allCustomRefs(): Promise<LoadedRef[]> {
  await startCustomRefs()
  return items
}

export function customRefById(id: string): LoadedRef | undefined {
  return items.find((i) => i.id === id)
}

async function save(record: CustomRef) {
  try {
    const stored = await toStored(record, FOLDER)
    await run('readwrite', (store) => store.put(stored))
    error = null
  } catch (e) {
    error =
      e instanceof DOMException && e.name === 'QuotaExceededError'
        ? 'The browser is out of space for saved images.'
        : 'The image could not be saved in this browser.'
    emit()
    throw e
  }
}

/** Keeps a prepared image under a kind and gender; returns it once it is stored. */
export async function addCustomRef(
  kind: RefKind,
  gender: BodyGender,
  prepared: PreparedReference,
  label: string,
  id: string = crypto.randomUUID(),
  /** What a pose rests on; standing when not given. */
  seat: Seat = 'none',
  /** The pose or expression in words, sent with it to the model. */
  detail?: string,
): Promise<LoadedRef> {
  const record: CustomRef = {
    id,
    kind,
    gender,
    label: label.slice(0, MAX_LABEL) || 'Custom',
    ...(kind === 'pose' ? { seat } : {}),
    ...(detail ? { detail } : {}),
    blob: prepared.blob,
    width: prepared.width,
    height: prepared.height,
    createdAt: Date.now(),
  }
  await save(record)
  const loaded = await load(record)
  items = [...items.filter((i) => i.id !== id), loaded]
  emit()
  return loaded
}

/**
 * Puts an image of an earlier run back in the list under its old id, when it
 * was deleted since (or the run came from another browser).
 */
export async function restoreCustomRef(
  record: Omit<CustomRef, 'createdAt' | 'blob' | 'width' | 'height'>,
  prepared: PreparedReference,
): Promise<LoadedRef> {
  await startCustomRefs()
  const known = customRefById(record.id)
  if (known) return known
  return addCustomRef(
    record.kind,
    record.gender,
    prepared,
    record.label,
    record.id,
    record.seat,
    record.detail,
  )
}

export async function updateCustomRef(
  id: string,
  /** An empty detail removes the words. */
  change: Partial<Pick<CustomRef, 'label' | 'seat' | 'detail'>>,
): Promise<LoadedRef | undefined> {
  const item = customRefById(id)
  if (!item) return undefined
  const next: LoadedRef = {
    ...item,
    ...change,
    label: (change.label ?? item.label).slice(0, MAX_LABEL) || 'Custom',
  }
  if (!next.detail) delete next.detail
  items = items.map((i) => (i.id === id ? next : i))
  emit()
  const { url: _url, dataUrl: _dataUrl, ...record } = next
  await save(record)
  return next
}

export async function deleteCustomRef(id: string) {
  const item = customRefById(id)
  items = items.filter((i) => i.id !== id)
  emit()
  if (item) URL.revokeObjectURL(item.url)
  // Its file stays until the next visit: a form may still show the image.
  await run('readwrite', (store) => store.delete(id))
}

/** A custom image as fal receives it: the same shape as an uploaded photo. */
export function preparedOf(item: LoadedRef): PreparedReference {
  return {
    name: item.label,
    blob: item.blob,
    dataUrl: item.dataUrl,
    width: item.width,
    height: item.height,
  }
}
