import { unzip, zip } from 'fflate'

/**
 * A project as one zip file: project.json with every image replaced by a
 * pointer to its file in files/. Works in every browser, to back up a project
 * or move it to another device.
 */

export const ARCHIVE_FORMAT = 'webmedia-project'
export const ARCHIVE_VERSION = 1

interface BlobPointer {
  $blob: string
  type: string
}

function isPointer(value: unknown): value is BlobPointer {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as BlobPointer).$blob === 'string' &&
    typeof (value as BlobPointer).type === 'string'
  )
}

const extensions: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'image/gif': 'gif',
}

/**
 * Replaces every Blob in a value with a pointer and collects the blobs, so
 * the value can be written as JSON. Plain objects and arrays only.
 */
export function packBlobs(value: unknown): { json: unknown; files: Map<string, Blob> } {
  const files = new Map<string, Blob>()
  const seen = new Map<Blob, string>()
  const walk = (v: unknown): unknown => {
    if (v instanceof Blob) {
      let path = seen.get(v)
      if (!path) {
        path = `files/${String(files.size + 1).padStart(4, '0')}.${extensions[v.type] ?? 'bin'}`
        seen.set(v, path)
        files.set(path, v)
      }
      return { $blob: path, type: v.type } satisfies BlobPointer
    }
    if (Array.isArray(v)) return v.map(walk)
    if (typeof v === 'object' && v !== null) {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    }
    return v
  }
  return { json: walk(value), files }
}

/** Puts the blobs back where packBlobs left pointers. A missing file throws. */
export function unpackBlobs(json: unknown, files: Map<string, Uint8Array>): unknown {
  const made = new Map<string, Blob>()
  const walk = (v: unknown): unknown => {
    if (isPointer(v)) {
      const cached = made.get(v.$blob)
      if (cached) return cached
      const bytes = files.get(v.$blob)
      if (!bytes) throw new Error(`The project file is missing ${v.$blob}.`)
      const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: v.type })
      made.set(v.$blob, blob)
      return blob
    }
    if (Array.isArray(v)) return v.map(walk)
    if (typeof v === 'object' && v !== null) {
      return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
    }
    return v
  }
  return walk(json)
}

/** Writes a value and its blobs into a zip. Images are compressed already: stored as they are. */
export async function writeArchive(value: unknown): Promise<Blob> {
  const { json, files } = packBlobs(value)
  const entries: Record<string, Uint8Array> = {
    'project.json': new TextEncoder().encode(
      JSON.stringify({ format: ARCHIVE_FORMAT, version: ARCHIVE_VERSION, data: json }, null, 2),
    ),
  }
  for (const [path, blob] of files) entries[path] = new Uint8Array(await blob.arrayBuffer())
  const data = await new Promise<Uint8Array>((resolve, reject) =>
    zip(entries, { level: 0 }, (error, result) => (error ? reject(error) : resolve(result))),
  )
  return new Blob([data as Uint8Array<ArrayBuffer>], { type: 'application/zip' })
}

/** Reads a zip that writeArchive wrote, with its blobs back in place. */
export async function readArchive(file: Blob): Promise<unknown> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const entries = await new Promise<Record<string, Uint8Array>>((resolve, reject) =>
    unzip(bytes, (error, result) =>
      error ? reject(new Error('This is not a WebMedia project file.')) : resolve(result),
    ),
  )
  const head = entries['project.json']
  if (!head) throw new Error('This is not a WebMedia project file.')
  let parsed: { format?: unknown; version?: unknown; data?: unknown }
  try {
    parsed = JSON.parse(new TextDecoder().decode(head))
  } catch {
    throw new Error('The project file is damaged.')
  }
  if (parsed.format !== ARCHIVE_FORMAT) throw new Error('This is not a WebMedia project file.')
  if (typeof parsed.version !== 'number' || parsed.version > ARCHIVE_VERSION) {
    throw new Error('This project was saved by a newer WebMedia. Update the app to open it.')
  }
  return unpackBlobs(parsed.data, new Map(Object.entries(entries)))
}
