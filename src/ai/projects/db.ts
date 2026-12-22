import { changeChannel, wrote } from '@/lib/changes'
import {
  filesAvailable,
  fromStored,
  hasBlob,
  pointerPaths,
  removeFolder,
  removeOrphanFolders,
  sweep,
  toStored,
} from '@/lib/files/store'

/**
 * The IndexedDB database Image Workflow saves its workflows (projects) in. It holds
 * only data: every image (results, references, covers, images of a form) is
 * a file in the site's private folder, projects/<project id>/, and the
 * record keeps a pointer to it (src/lib/files/store.ts). Callers still put
 * and get Blobs: this module swaps them for pointers and back.
 *
 * - projects: one record per project, small, listed in the workflow menu.
 * - generations: one record per run, with its result and reference images.
 * - thumbs: covers of the Projects page, gone since 1.6; emptied as projects change.
 * - drafts: the tool's form as it was last left in each project (its images,
 *   options and text), keyed by the project id; opening the project puts it back.
 *
 * Records saved before files were kept apart hold their Blobs; they are moved
 * out to files once, when the database is first opened.
 */

export const PROJECTS_DB = 'webmedia-projects'
const NAME = PROJECTS_DB
/** Says when this tab wrote; other tabs and sync listen (src/lib/changes.ts). */
export const projectsChannel = changeChannel(NAME)
const VERSION = 2

export type StoreName = 'projects' | 'generations' | 'thumbs' | 'drafts'

const ALL: StoreName[] = ['projects', 'generations', 'thumbs', 'drafts']
/** The stores whose records can point to files. */
const WITH_FILES: StoreName[] = ['generations', 'thumbs', 'drafts']

/** Set once the records of this browser hold no Blobs of their own. */
const MOVED_KEY = 'projects:files-moved'
const PROJECTS_FOLDER = 'projects'

export const projectFolder = (id: string) => `${PROJECTS_FOLDER}/${id}`

/** The folder a record's files go in: its project's. */
function folderOf(store: StoreName, value: unknown, key?: IDBValidKey): string {
  if (store === 'generations')
    return projectFolder(String((value as { projectId: string }).projectId))
  return projectFolder(String(key))
}

let opening: Promise<IDBDatabase> | null = null

function openRaw(): Promise<IDBDatabase> {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('projects')) {
        db.createObjectStore('projects', { keyPath: 'id' }).createIndex('tool', 'tool')
      }
      if (!db.objectStoreNames.contains('generations')) {
        db.createObjectStore('generations', { keyPath: 'id' }).createIndex('projectId', 'projectId')
      }
      if (!db.objectStoreNames.contains('thumbs')) db.createObjectStore('thumbs')
      if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts')
    }
    request.onsuccess = () => {
      const db = request.result
      // Another tab upgrading the database: let it, and open again next time.
      db.onversionchange = () => {
        db.close()
        opening = null
      }
      resolve(db)
    }
    request.onerror = () => reject(request.error)
    request.onblocked = () =>
      reject(new Error('Close the other WebMedia tabs to finish updating saved projects.'))
  })
}

/** Opens the database; the first time, moves the Blobs of older records out to files. */
export function openDb(): Promise<IDBDatabase> {
  opening ??= openRaw()
    .then(async (db) => {
      try {
        await moveBlobsOut(db)
      } catch (error) {
        // The records still read as they are; the move is tried again next visit.
        console.warn('WebMedia: saved images could not be moved to files yet.', error)
      }
      void removeDeletedFolders(db)
      return db
    })
    .catch((error) => {
      opening = null
      throw error
    })
  return opening
}

function done<T = unknown>(request: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result as T)
    request.onerror = () => reject(request.error)
  })
}

function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => {
      if (tx.mode === 'readwrite') wrote(projectsChannel)
      resolve()
    }
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Saving was cancelled.'))
  })
}

function readMoved(): boolean {
  try {
    return localStorage.getItem(MOVED_KEY) === '1'
  } catch {
    return false
  }
}

function writeMoved(moved: boolean) {
  try {
    if (moved) localStorage.setItem(MOVED_KEY, '1')
    else localStorage.removeItem(MOVED_KEY)
  } catch {
    // Private mode: the records are looked over again next visit.
  }
}

/**
 * Rewrites every record that still holds a Blob with the Blob kept as a file.
 * One record at a time, so a large database is never all in memory; one tab
 * at a time where the browser has Web Locks. Safe to run again.
 */
async function moveBlobsOut(db: IDBDatabase): Promise<void> {
  if (readMoved() || !(await filesAvailable())) return
  const work = async () => {
    for (const store of WITH_FILES) {
      const keys = await done<IDBValidKey[]>(db.transaction(store).objectStore(store).getAllKeys())
      for (const key of keys) {
        const record = await done<unknown>(db.transaction(store).objectStore(store).get(key))
        if (record === undefined || !hasBlob(record)) continue
        const stored = await toStored(record, folderOf(store, record, key))
        const tx = db.transaction(store, 'readwrite')
        const target = tx.objectStore(store)
        if (target.keyPath === null) target.put(stored, key)
        else target.put(stored)
        await committed(tx)
      }
    }
  }
  if (navigator.locks?.request) await navigator.locks.request('webmedia-projects-files', work)
  else await work()
  writeMoved(true)
}

/** Deletes the folders of projects that are gone, left when a delete could not remove them. */
async function removeDeletedFolders(db: IDBDatabase): Promise<void> {
  try {
    const ids = await done<IDBValidKey[]>(
      db.transaction('projects').objectStore('projects').getAllKeys(),
    )
    await removeOrphanFolders(PROJECTS_FOLDER, new Set(ids.map(String)))
  } catch (error) {
    console.warn('WebMedia: the files of deleted projects could not be cleaned up yet.', error)
  }
}

/** Deletes a project's folder; one that cannot go now is removed on a later visit. */
async function removeProjectFiles(path: string): Promise<void> {
  try {
    await removeFolder(path)
  } catch (error) {
    console.warn(`WebMedia: ${path} could not be deleted yet; it is tried again next visit.`, error)
  }
}

/** Keeps the Blobs of values as files; notes when they had to stay in the record. */
async function storeValues(storeName: StoreName, values: unknown[], key?: IDBValidKey) {
  const stored = await Promise.all(values.map((v) => toStored(v, folderOf(storeName, v, key))))
  if (stored.some(hasBlob)) writeMoved(false)
  return stored
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb()
  return fromStored(await done<T[]>(db.transaction(store).objectStore(store).getAll()))
}

export async function get<T>(store: StoreName, key: string): Promise<T | undefined> {
  const db = await openDb()
  return fromStored(await done<T | undefined>(db.transaction(store).objectStore(store).get(key)))
}

export async function getByIndex<T>(store: StoreName, index: string, key: string): Promise<T[]> {
  const db = await openDb()
  return fromStored(
    await done<T[]>(db.transaction(store).objectStore(store).index(index).getAll(key)),
  )
}

/**
 * Writes values in one transaction: all of them are saved, or none. Their
 * files are written first; those of a write that failed are swept later.
 */
export async function put(storeName: StoreName, ...values: unknown[]): Promise<void> {
  const stored = await storeValues(storeName, values)
  const db = await openDb()
  const tx = db.transaction(storeName, 'readwrite')
  for (const value of stored) tx.objectStore(storeName).put(value)
  await committed(tx)
}

export async function putKeyed(storeName: StoreName, key: string, value: unknown): Promise<void> {
  const [stored] = await storeValues(storeName, [value], key)
  const db = await openDb()
  const tx = db.transaction(storeName, 'readwrite')
  tx.objectStore(storeName).put(stored, key)
  await committed(tx)
}

export async function remove(store: StoreName, key: string): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(store, 'readwrite')
  tx.objectStore(store).delete(key)
  await committed(tx)
}

/** Deletes a project with its runs, cover and form, in one transaction, then its folder of files. */
export async function removeProject(id: string): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(ALL, 'readwrite')
  tx.objectStore('projects').delete(id)
  tx.objectStore('thumbs').delete(id)
  tx.objectStore('drafts').delete(id)
  const runs = tx.objectStore('generations').index('projectId')
  const keys = await done<IDBValidKey[]>(runs.getAllKeys(id))
  for (const key of keys) tx.objectStore('generations').delete(key)
  await committed(tx)
  await removeProjectFiles(projectFolder(id))
}

/** Empties every store and deletes every project's files: all projects are gone. */
export async function clearAll(): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(ALL, 'readwrite')
  for (const store of ALL) tx.objectStore(store).clear()
  await committed(tx)
  await removeProjectFiles(PROJECTS_FOLDER)
}

/**
 * Deletes the files of a project that none of its records points to any
 * more: images of removed runs, old covers, images a form no longer has.
 */
export async function sweepProject(id: string): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(WITH_FILES)
  const [runs, thumb, draft] = await Promise.all([
    done<unknown[]>(tx.objectStore('generations').index('projectId').getAll(id)),
    done<unknown>(tx.objectStore('thumbs').get(id)),
    done<unknown>(tx.objectStore('drafts').get(id)),
  ])
  await sweep(projectFolder(id), pointerPaths([runs, thumb, draft]))
}
