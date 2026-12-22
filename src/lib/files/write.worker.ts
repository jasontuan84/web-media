/// <reference lib="webworker" />

/**
 * Writes one file in the site's private folder with a sync access handle,
 * for browsers that allow writing there only from a worker (Safari before
 * 26). The path comes already split and cleaned by store.ts.
 */

interface Job {
  id: number
  path: string[]
  blob: Blob
}

const scope = self as unknown as DedicatedWorkerGlobalScope

scope.onmessage = async (event: MessageEvent<Job>) => {
  const { id, path, blob } = event.data
  try {
    let dir = await navigator.storage.getDirectory()
    const parts = [...path]
    const name = parts.pop() as string
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true })
    const handle = await dir.getFileHandle(name, { create: true })
    const access = await handle.createSyncAccessHandle()
    try {
      access.truncate(0)
      access.write(new Uint8Array(await blob.arrayBuffer()), { at: 0 })
      access.flush()
    } finally {
      access.close()
    }
    scope.postMessage({ id })
  } catch (error) {
    scope.postMessage({
      id,
      error: error instanceof Error ? error.message : String(error),
      quota: error instanceof DOMException && error.name === 'QuotaExceededError',
    })
  }
}
