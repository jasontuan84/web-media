/**
 * The IndexedDB database the AI image tools save their projects in. Blobs are
 * stored as they are (no base64): browsers keep large ones as files on disk
 * and read them only when an image is shown.
 *
 * - projects: one record per project, small, listed on the Projects page.
 * - generations: one record per run, with its result and reference images.
 * - thumbs: one small cover image per project, keyed by the project id.
 * - drafts: the tool's form as it was last left in each project (its images,
 *   options and text), keyed by the project id; opening the project puts it back.
 */

const NAME = 'webmedia-projects'
const VERSION = 2

export type StoreName = 'projects' | 'generations' | 'thumbs' | 'drafts'

const ALL: StoreName[] = ['projects', 'generations', 'thumbs', 'drafts']

let opening: Promise<IDBDatabase> | null = null

export function openDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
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
    request.onerror = () => {
      opening = null
      reject(request.error)
    }
    request.onblocked = () => {
      opening = null
      reject(new Error('Close the other WebMedia tabs to finish updating saved projects.'))
    }
  })
  return opening
}

function done(request: IDBRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error ?? new Error('Saving was cancelled.'))
  })
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await openDb()
  return (await done(db.transaction(store).objectStore(store).getAll())) as T[]
}

export async function get<T>(store: StoreName, key: string): Promise<T | undefined> {
  const db = await openDb()
  return (await done(db.transaction(store).objectStore(store).get(key))) as T | undefined
}

export async function getByIndex<T>(store: StoreName, index: string, key: string): Promise<T[]> {
  const db = await openDb()
  return (await done(db.transaction(store).objectStore(store).index(index).getAll(key))) as T[]
}

/** Writes values in one transaction: all of them are saved, or none. */
export async function put(store: StoreName, ...values: unknown[]): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(store, 'readwrite')
  for (const value of values) tx.objectStore(store).put(value)
  await committed(tx)
}

export async function putKeyed(store: StoreName, key: string, value: unknown): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(store, 'readwrite')
  tx.objectStore(store).put(value, key)
  await committed(tx)
}

export async function remove(store: StoreName, key: string): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(store, 'readwrite')
  tx.objectStore(store).delete(key)
  await committed(tx)
}

/** Deletes a project with its runs, cover and form, in one transaction. */
export async function removeProject(id: string): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(ALL, 'readwrite')
  tx.objectStore('projects').delete(id)
  tx.objectStore('thumbs').delete(id)
  tx.objectStore('drafts').delete(id)
  const runs = tx.objectStore('generations').index('projectId')
  const keys = (await done(runs.getAllKeys(id))) as IDBValidKey[]
  for (const key of keys) tx.objectStore('generations').delete(key)
  await committed(tx)
}

/** Empties every store: all projects are gone. */
export async function clearAll(): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(ALL, 'readwrite')
  for (const store of ALL) tx.objectStore(store).clear()
  await committed(tx)
}
