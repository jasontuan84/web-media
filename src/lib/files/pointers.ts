/**
 * The part of saving files that does no I/O: finding the Blobs in a record,
 * swapping them for pointers to their files and back. Records are plain data
 * (objects, arrays, strings, numbers); anything else is left as it is.
 */

/** Where a Blob of a record is kept: a path in the site's private folder. */
export interface FilePointer {
  $file: string
  type: string
  size: number
}

export function isFilePointer(value: unknown): value is FilePointer {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as FilePointer).$file === 'string' &&
    typeof (value as FilePointer).type === 'string'
  )
}

function isPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** A copy of a value with every leaf `swap` picks replaced by what it gives. */
async function mapLeaves(
  value: unknown,
  pick: (v: unknown) => boolean,
  swap: (v: unknown) => Promise<unknown>,
): Promise<unknown> {
  // The same Blob or pointer met twice is swapped once.
  const done = new Map<unknown, Promise<unknown>>()
  const walk = async (v: unknown): Promise<unknown> => {
    if (pick(v)) {
      let pending = done.get(v)
      if (!pending) {
        pending = swap(v)
        done.set(v, pending)
      }
      return pending
    }
    if (Array.isArray(v)) return Promise.all(v.map(walk))
    if (isPlain(v)) {
      const entries = await Promise.all(
        Object.entries(v).map(async ([k, x]) => [k, await walk(x)] as const),
      )
      return Object.fromEntries(entries)
    }
    return v
  }
  return walk(value)
}

/** A copy of a value with each Blob replaced by the pointer `store` gives for it. */
export function replaceBlobs<T>(value: T, store: (blob: Blob) => Promise<FilePointer>): Promise<T> {
  return mapLeaves(
    value,
    (v) => v instanceof Blob,
    (v) => store(v as Blob),
  ) as Promise<T>
}

/** A copy of a value with each pointer replaced by the Blob `read` gives for it. */
export function replacePointers<T>(
  value: T,
  read: (pointer: FilePointer) => Promise<Blob>,
): Promise<T> {
  return mapLeaves(value, isFilePointer, (v) => read(v as FilePointer)) as Promise<T>
}

function some(value: unknown, test: (v: unknown) => boolean): boolean {
  if (test(value)) return true
  if (Array.isArray(value)) return value.some((x) => some(x, test))
  if (isPlain(value)) return Object.values(value).some((x) => some(x, test))
  return false
}

/** Whether a value still holds a Blob of its own (saved before files were kept apart). */
export function hasBlob(value: unknown): boolean {
  return some(value, (v) => v instanceof Blob)
}

/** Adds the path of every pointer in a value to `into`. */
export function pointerPaths(value: unknown, into = new Set<string>()): Set<string> {
  some(value, (v) => {
    if (isFilePointer(v)) into.add(v.$file)
    return false
  })
  return into
}

/** Every pointer in a value, once per path. */
export function pointersIn(value: unknown): FilePointer[] {
  const found = new Map<string, FilePointer>()
  some(value, (v) => {
    if (isFilePointer(v)) found.set(v.$file, v)
    return false
  })
  return [...found.values()]
}

const extensions: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/ogg': 'ogg',
  'audio/webm': 'weba',
  'audio/mp4': 'm4a',
  'audio/flac': 'flac',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'application/json': 'json',
}

/** A file extension for a MIME type; bin when unknown. */
export function extensionFor(type: string): string {
  return extensions[type.split(';')[0].trim().toLowerCase()] ?? 'bin'
}

/** A folder or file name the app made: letters, digits, dot, dash and underscore only. */
export function safeSegment(name: string): string {
  const clean = name.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^\.+/, '')
  return clean || '_'
}
