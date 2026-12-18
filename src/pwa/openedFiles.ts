import { INBOX_CACHE, NAME_HEADER } from './shared'

/** The File Handling API (Chrome, Edge): files the app was opened with. */
interface LaunchParams {
  files: { getFile(): Promise<File> }[]
}
declare global {
  interface Window {
    launchQueue?: { setConsumer(consumer: (params: LaunchParams) => void): void }
  }
}

/** Files the service worker kept from a Share Target POST; read once, then cleared. */
async function sharedFiles(): Promise<File[]> {
  if (!('caches' in window)) return []
  const inbox = await caches.open(INBOX_CACHE)
  const keys = await inbox.keys()
  const files: File[] = []
  for (const key of keys) {
    const response = await inbox.match(key)
    if (!response) continue
    const blob = await response.blob()
    const name = decodeURIComponent(response.headers.get(NAME_HEADER) ?? 'shared-file')
    files.push(new File([blob], name, { type: blob.type }))
  }
  await caches.delete(INBOX_CACHE)
  return files
}

/** Files from "Open with WebMedia". Empty if the page was not opened that way. */
function launchedFiles(): Promise<File[]> {
  const queue = window.launchQueue
  if (!queue) return Promise.resolve([])
  return new Promise((resolve) => {
    // The queue calls back at once when there is a launch; otherwise never.
    const timer = setTimeout(() => resolve([]), 1500)
    queue.setConsumer(async ({ files }) => {
      clearTimeout(timer)
      resolve(await Promise.all(files.map((handle) => handle.getFile())))
    })
  })
}

let opening: Promise<File[]> | undefined

/**
 * The files this /open page was given. Cached for the life of the page, so a
 * second render (React StrictMode) does not find the inbox already emptied.
 */
export function openedFiles(fromShare: boolean): Promise<File[]> {
  opening ??= fromShare ? sharedFiles() : launchedFiles()
  return opening
}
