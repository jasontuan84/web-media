import { useSyncExternalStore } from 'react'

/**
 * The file a user dropped on the homepage. It is kept in memory (never
 * uploaded) so the tool they pick next can open with it already loaded.
 */
let pending: File | null = null
const listeners = new Set<() => void>()

export function setPendingFile(file: File | null) {
  pending = file
  for (const listener of listeners) listener()
}

/** Returns the pending file once and clears it, for a tool page to consume. */
export function takePendingFile(): File | null {
  const file = pending
  setPendingFile(null)
  return file
}

export function usePendingFile(): File | null {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
    () => pending,
  )
}
