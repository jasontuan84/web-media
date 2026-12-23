/**
 * Files handed to the next tool: sent from another tool, opened with the
 * installed app, or shared to it. They are kept in memory (never uploaded) so
 * the tool the user picks next opens with them already loaded.
 */
let pending: File[] = []

export function setPendingFiles(files: File[]) {
  pending = files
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
