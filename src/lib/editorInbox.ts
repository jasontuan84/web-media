/**
 * Files other tools send to the audio editor ("Add to editor"). Kept in
 * memory only (never uploaded); the editor takes them when it opens, and
 * each file becomes a new track.
 */
let inbox: File[] = []

export const EDITOR_PATH = '/tools/audio-edit'

/** Queues results for the editor. Blobs need a name to label their track. */
export function sendToEditor(...items: { blob: Blob; name: string }[]) {
  inbox = [
    ...inbox,
    ...items.map((i) =>
      i.blob instanceof File && i.blob.name === i.name
        ? i.blob
        : new File([i.blob], i.name, { type: i.blob.type }),
    ),
  ]
}

/** Returns the queued files once and clears the queue. */
export function takeEditorFiles(): File[] {
  const files = inbox
  inbox = []
  return files
}
