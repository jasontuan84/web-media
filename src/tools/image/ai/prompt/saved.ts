/**
 * How a run is saved and loaded again. Object URLs and the runner exist only
 * in this page; data URLs are a base64 copy of an image already saved as a
 * Blob, so they are left out and made again only when a run is reused.
 */

/** An image made ready for fal: its Blob and, once filled, its data URL. */
interface WithDataUrl {
  blob: Blob
  dataUrl: string
}

function hasDataUrl(value: unknown): value is WithDataUrl {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as WithDataUrl).blob instanceof Blob &&
    typeof (value as WithDataUrl).dataUrl === 'string'
  )
}

/** A copy of a value with every image's data URL emptied. Plain objects and arrays only. */
export function stripDataUrls<T>(value: T): T {
  const walk = (v: unknown): unknown => {
    if (v instanceof Blob) return v
    if (Array.isArray(v)) return v.map(walk)
    if (typeof v === 'object' && v !== null) {
      const copy = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
      if (hasDataUrl(v)) copy.dataUrl = ''
      return copy
    }
    return v
  }
  return walk(value) as T
}

/** Fills, in place, every emptied data URL in a value from its Blob. */
export async function fillDataUrls(
  value: unknown,
  toDataUrl: (blob: Blob) => Promise<string>,
): Promise<void> {
  const pending: Promise<void>[] = []
  const seen = new Set<unknown>()
  const walk = (v: unknown) => {
    if (typeof v !== 'object' || v === null || v instanceof Blob || seen.has(v)) return
    seen.add(v)
    if (hasDataUrl(v) && !v.dataUrl) {
      pending.push(
        toDataUrl(v.blob).then((url) => {
          v.dataUrl = url
        }),
      )
    }
    for (const x of Array.isArray(v) ? v : Object.values(v)) walk(x)
  }
  walk(value)
  await Promise.all(pending)
}

/** Shown on an image whose run was cut off by a reload or a closed tab. */
export const INTERRUPTED =
  'Interrupted: the page closed before this image came back. fal may still have billed it.'
