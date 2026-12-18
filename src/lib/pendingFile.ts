import { useSyncExternalStore } from 'react'

/**
 * Files handed to the next tool: dropped on the homepage, opened with the
 * installed app, or shared to it. They are kept in memory (never uploaded) so
 * the tool the user picks next opens with them already loaded.
 */
let pending: File[] = []
const listeners = new Set<() => void>()

export function setPendingFiles(files: File[]) {
  pending = files
  for (const listener of listeners) listener()
}

export function setPendingFile(file: File | null) {
  setPendingFiles(file ? [file] : [])
}

/** Returns every pending file once and clears them, for tools that take many. */
export function takePendingFiles(): File[] {
  const files = pending
  setPendingFiles([])
  return files
}

/** Returns the first pending file once and clears them all, for single-file tools. */
export function takePendingFile(): File | null {
  return takePendingFiles()[0] ?? null
}

/** Whether a tool opening now will find files waiting for it. */
export function hasPendingFiles(): boolean {
  return pending.length > 0
}

/** The first pending file, for the homepage. */
export function usePendingFile(): File | null {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
    () => pending[0] ?? null,
  )
}
