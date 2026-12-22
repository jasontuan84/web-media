import {
  extensionFor,
  type FilePointer,
  hasBlob,
  replaceBlobs,
  replacePointers,
  safeSegment,
} from './pointers'

/**
 * Files the user makes with the app (AI results, the photos sent with them,
 * covers, custom poses and expressions) are kept as files in the site's own
 * private folder, the Origin Private File System, not as Blobs in IndexedDB.
 * The databases keep only a pointer to each file ({ $file, type, size }).
 *
 * - One folder per owner: projects/<project id>/ for a project's runs, form
 *   and cover; character-refs/ for custom poses and expressions. Deleting a
 *   project deletes its folder.
 * - A file is named after the SHA-256 of its bytes, so the same image saved
 *   by many runs, or by every save of a form, is written once per folder.
 *   Files are never changed once written; one no record points to any more
 *   is deleted by sweep().
 * - Where the browser has no such folder (an insecure origin, some private
 *   windows), Blobs stay in the record as before: reading handles both.
 *
 * The folder shares the site's storage quota with IndexedDB; the user does
 * not see it in their file manager.
 */

export type { FilePointer } from './pointers'
export { hasBlob, pointerPaths, pointersIn } from './pointers'

/** A file this young is never swept: a record pointing to it may still be on its way. */
const GRACE_MS = 10 * 60_000

let rootPromise: Promise<FileSystemDirectoryHandle | null> | null = null

function root(): Promise<FileSystemDirectoryHandle | null> {
  rootPromise ??= (async () => {
    try {
      if (!globalThis.isSecureContext || !navigator.storage?.getDirectory) return null
      if (!crypto.subtle) return null
      return await navigator.storage.getDirectory()
    } catch {
      // Firefox private windows, a blocked storage setting: keep Blobs in the record.
      return null
    }
  })()
  return rootPromise
}

/** Whether this browser gives the site a private folder for files. */
export async function filesAvailable(): Promise<boolean> {
  return (await root()) !== null
}

const dirs = new Map<string, Promise<FileSystemDirectoryHandle>>()

function splitPath(path: string): string[] {
  return path.split('/').filter(Boolean).map(safeSegment)
}

async function folder(path: string, create: boolean): Promise<FileSystemDirectoryHandle> {
  const base = await root()
  if (!base) throw new Error('This browser has no private folder for files.')
  const key = splitPath(path).join('/')
  const known = dirs.get(key)
  if (known) {
    // A read that found no folder must not fail a write that makes it.
    return create ? known.catch(() => folder(path, true)) : known
  }
  const opening = (async () => {
    let dir = base
    for (const part of splitPath(path)) dir = await dir.getDirectoryHandle(part, { create })
    return dir
  })()
  dirs.set(key, opening)
  // A folder that is not there (yet): ask again next time.
  opening.catch(() => {
    if (dirs.get(key) === opening) dirs.delete(key)
  })
  return opening
}

function forgetFolders(prefix: string) {
  const key = splitPath(prefix).join('/')
  for (const k of [...dirs.keys()]) if (k === key || k.startsWith(`${key}/`)) dirs.delete(k)
}

/* Hashes: worked out once per Blob, and known from the name of a file read back. */

const hashes = new WeakMap<Blob, Promise<string>>()

const toHex = (buffer: ArrayBuffer) =>
  [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('')

function hashOf(blob: Blob): Promise<string> {
  let hash = hashes.get(blob)
  if (!hash) {
    hash = blob.arrayBuffer().then((bytes) => crypto.subtle.digest('SHA-256', bytes).then(toHex))
    hashes.set(blob, hash)
    hash.catch(() => hashes.delete(blob))
  }
  return hash
}

/* Writing. */

/** Paths written or pointed to lately in this tab: sweep() leaves them alone. */
const touched = new Map<string, number>()

function touch(path: string) {
  touched.set(path, Date.now())
}

function recentlyTouched(path: string) {
  const at = touched.get(path)
  if (at === undefined) return false
  if (Date.now() - at < GRACE_MS) return true
  touched.delete(path)
  return false
}

const canWriteHere =
  typeof FileSystemFileHandle !== 'undefined' && 'createWritable' in FileSystemFileHandle.prototype

let writer: Worker | null = null
let nextJob = 0
const jobs = new Map<number, { resolve: () => void; reject: (error: Error) => void }>()

/** Safari before 26 writes these files only from a worker. */
function writeInWorker(path: string, blob: Blob): Promise<void> {
  if (!writer) {
    writer = new Worker(new URL('./write.worker.ts', import.meta.url), { type: 'module' })
    writer.onmessage = (event: MessageEvent<{ id: number; error?: string; quota?: boolean }>) => {
      const job = jobs.get(event.data.id)
      if (!job) return
      jobs.delete(event.data.id)
      if (event.data.error === undefined) job.resolve()
      else
        job.reject(
          event.data.quota
            ? new DOMException(event.data.error, 'QuotaExceededError')
            : new Error(event.data.error),
        )
    }
    writer.onerror = (event) => {
      for (const job of jobs.values())
        job.reject(new Error(event.message || 'Saving a file failed.'))
      jobs.clear()
      writer?.terminate()
      writer = null
    }
  }
  const id = nextJob++
  return new Promise((resolve, reject) => {
    jobs.set(id, { resolve, reject })
    writer?.postMessage({ id, path: splitPath(path), blob })
  })
}

async function writeFile(dir: FileSystemDirectoryHandle, path: string, blob: Blob) {
  if (!canWriteHere) return writeInWorker(path, blob)
  const name = splitPath(path).at(-1) as string
  const handle = await dir.getFileHandle(name, { create: true })
  const stream = await handle.createWritable()
  try {
    await stream.write(blob)
    await stream.close()
  } catch (error) {
    await stream.abort().catch(() => {})
    throw error
  }
}

/** Whether a file is there whole (a write cut short leaves a shorter one). */
async function hasWhole(dir: FileSystemDirectoryHandle, name: string, size: number) {
  try {
    const file = await (await dir.getFileHandle(name)).getFile()
    return file.size === size
  } catch {
    return false
  }
}

/** Keeps a Blob in a folder (unless the same bytes are there) and returns its pointer. */
export async function storeBlob(folderPath: string, blob: Blob): Promise<FilePointer> {
  const hash = await hashOf(blob)
  const name = `${hash}.${extensionFor(blob.type)}`
  const path = `${splitPath(folderPath).join('/')}/${name}`
  touch(path)
  const dir = await folder(folderPath, true)
  if (!(await hasWhole(dir, name, blob.size))) await writeFile(dir, path, blob)
  return { $file: path, type: blob.type, size: blob.size }
}

/**
 * A copy of a record with its Blobs kept as files in a folder. Unchanged
 * where the browser has no private folder.
 */
export async function toStored<T>(value: T, folderPath: string): Promise<T> {
  if (!hasBlob(value) || !(await filesAvailable())) return value
  return replaceBlobs(value, (blob) => storeBlob(folderPath, blob))
}

/**
 * Keeps a Blob at the path a pointer names, for a record made in another
 * browser (sync). The bytes must hash to the name in the path: anything else
 * is refused, so a file never holds what its name does not say.
 */
export async function storeAt(pointer: FilePointer, blob: Blob): Promise<void> {
  const parts = splitPath(pointer.$file)
  parts.pop()
  const written = await storeBlob(parts.join('/'), blob)
  if (written.$file !== splitPath(pointer.$file).join('/'))
    throw new Error(`The file for ${pointer.$file} does not match its name.`)
}

/** Whether the file a pointer names is in the private folder, whole. */
export async function hasPointerFile(pointer: FilePointer): Promise<boolean> {
  try {
    const parts = splitPath(pointer.$file)
    const name = parts.pop() as string
    return await hasWhole(await folder(parts.join('/'), false), name, pointer.size)
  } catch {
    return false
  }
}

/** The SHA-256 of a Blob, hex. */
export function blobHash(blob: Blob): Promise<string> {
  return hashOf(blob)
}

/* Reading. */

/** The file a pointer names, as a Blob of its type; an empty one when the file is gone. */
/** The names this module gives files: the SHA-256 of the bytes and an extension. */
const FILE_NAME = /^[0-9a-f]{64}\.[a-z0-9]{1,5}$/

export async function readPointer(pointer: FilePointer): Promise<Blob> {
  try {
    const parts = splitPath(pointer.$file)
    const name = parts.pop() as string
    // Only files this module wrote: a pointer naming anything else is not followed.
    if (!FILE_NAME.test(name)) throw new Error('Not a saved file.')
    const dir = await folder(parts.join('/'), false)
    const file = await (await dir.getFileHandle(name)).getFile()
    // The file's own type may be empty; a slice is read only when used.
    const blob = file.slice(0, file.size, pointer.type)
    const hash = name.split('.')[0]
    if (/^[0-9a-f]{64}$/.test(hash)) hashes.set(blob, Promise.resolve(hash))
    return blob
  } catch {
    console.warn(`WebMedia: the saved file ${pointer.$file} is missing.`)
    return new Blob([], { type: pointer.type })
  }
}

/** A copy of a record with its pointers back as Blobs. Records that still hold Blobs pass through. */
export function fromStored<T>(value: T): Promise<T> {
  return replacePointers(value, readPointer)
}

/* Deleting. */

/** Deletes a folder and everything in it; nothing happens if it is not there. */
export async function removeFolder(folderPath: string): Promise<void> {
  const base = await root()
  if (!base) return
  const parts = splitPath(folderPath)
  const name = parts.pop()
  if (!name) return
  forgetFolders(folderPath)
  try {
    const parent = parts.length ? await folder(parts.join('/'), false) : base
    await parent.removeEntry(name, { recursive: true })
  } catch (error) {
    // Not there: nothing to delete. Anything else (a file busy in another tab) is the caller's.
    if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error
  }
}

/**
 * Deletes the subfolders of a folder whose name is not in `keep`: the folders
 * of projects deleted when their files could not be. A folder with a file
 * written lately is kept: its project's record may not be saved yet.
 */
export async function removeOrphanFolders(folderPath: string, keep: Set<string>): Promise<number> {
  if (!(await filesAvailable())) return 0
  let dir: FileSystemDirectoryHandle
  try {
    dir = await folder(folderPath, false)
  } catch {
    return 0
  }
  const orphans: [string, FileSystemDirectoryHandle][] = []
  for await (const [name, handle] of dir as unknown as AsyncIterable<[string, FileSystemHandle]>) {
    if (handle.kind === 'directory' && !keep.has(name))
      orphans.push([name, handle as FileSystemDirectoryHandle])
  }
  const now = Date.now()
  let removed = 0
  for (const [name, handle] of orphans) {
    try {
      let fresh = false
      for await (const [, entry] of handle as unknown as AsyncIterable<
        [string, FileSystemHandle]
      >) {
        if (entry.kind !== 'file') continue
        const file = await (entry as FileSystemFileHandle).getFile()
        if (now - file.lastModified < GRACE_MS) fresh = true
      }
      if (fresh) continue
      forgetFolders(`${folderPath}/${name}`)
      await dir.removeEntry(name, { recursive: true })
      removed++
    } catch {
      // Busy or gone: the next visit tries again.
    }
  }
  return removed
}

/**
 * Deletes the files of a folder that no record points to any more. `keep`
 * holds the paths still pointed to. Files written lately are kept: their
 * record may not be saved yet, here or in another tab.
 */
export async function sweep(folderPath: string, keep: Set<string>): Promise<number> {
  if (!(await filesAvailable())) return 0
  let dir: FileSystemDirectoryHandle
  try {
    dir = await folder(folderPath, false)
  } catch {
    return 0
  }
  const prefix = splitPath(folderPath).join('/')
  const now = Date.now()
  let removed = 0
  const names: string[] = []
  for await (const [name, handle] of dir as unknown as AsyncIterable<[string, FileSystemHandle]>) {
    if (handle.kind === 'file') names.push(name)
  }
  for (const name of names) {
    const path = `${prefix}/${name}`
    if (keep.has(path) || recentlyTouched(path)) continue
    try {
      const file = await (await dir.getFileHandle(name)).getFile()
      if (now - file.lastModified < GRACE_MS) continue
      await dir.removeEntry(name)
      removed++
    } catch {
      // Gone already, or busy in another tab: the next sweep tries again.
    }
  }
  return removed
}
