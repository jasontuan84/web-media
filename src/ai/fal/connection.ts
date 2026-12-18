import { useSyncExternalStore } from 'react'

/**
 * The fal.ai API key and whether it passed the connection test. Kept in this
 * browser's localStorage only: WebMedia has no server. The key leaves the
 * browser only in requests to fal.ai itself (see client.ts).
 */
export interface FalConnection {
  key: string
  /** When the key last passed the test (ms since epoch). */
  verifiedAt: number
}

const STORAGE_KEY = 'webmedia:fal'
const listeners = new Set<() => void>()

export function parseConnection(raw: string | null): FalConnection | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<FalConnection>
    if (typeof value.key !== 'string' || !value.key) return null
    if (typeof value.verifiedAt !== 'number') return null
    return { key: value.key, verifiedAt: value.verifiedAt }
  } catch {
    return null
  }
}

function read(): FalConnection | null {
  try {
    return parseConnection(localStorage.getItem(STORAGE_KEY))
  } catch {
    return null
  }
}

let current = read()

function emit() {
  for (const listener of listeners) listener()
}

/** Saves a key that just passed the connection test. */
export function saveConnection(key: string) {
  current = { key, verifiedAt: Date.now() }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(current))
  emit()
}

/** Forgets the key: AI tools are hidden again. */
export function clearConnection() {
  current = null
  localStorage.removeItem(STORAGE_KEY)
  emit()
}

export function getConnection(): FalConnection | null {
  return current
}

// Another tab connected or removed the key: follow it here too.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return
    current = read()
    emit()
  })
}

/** Calls back whenever the key is saved, removed or changed in another tab. */
export function subscribeConnection(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The saved, tested connection, or null. Re-renders when it changes. */
export function useFalConnection(): FalConnection | null {
  return useSyncExternalStore(subscribeConnection, getConnection)
}

/** "••••••••3f9a": enough to recognise a key without showing it. */
export function maskKey(key: string): string {
  return `••••••••${key.slice(-4)}`
}
