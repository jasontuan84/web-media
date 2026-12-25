import { openDb as openProjectsDb, PROJECTS_DB } from '@/ai/projects/db'
import { GALLERY_DB, openGalleryDb } from '@/gallery/store'
import { CUSTOM_REFS_DB, openCustomRefsDb } from '@/tools/image/ai/character/customRefs'
import { CHARACTERS_DB, openCharactersDb } from '@/tools/personal/characters/characters'
import { unionById } from './merge'

/**
 * What sync sends to Google Drive: an explicit list, nothing else. Each
 * scope is one object store of a database (its records as saved, with
 * pointers to their files), or the synced localStorage keys.
 *
 * Never synced: the fal.ai key (each device types its own), the sync
 * account, caches, the options and layout of each device.
 */

export interface Scope {
  /** Names the scope's manifest in Drive: m-<id>.json. */
  id: string
  /** What it holds, for people: shown in Settings › Sync. */
  label: string
  /** The database, for word of changes (src/lib/changes.ts); none for localStorage. */
  db?: string
  /** The object store, as change messages name it. */
  store: string
  /** Every record, by key, as saved. */
  readAll: () => Promise<Map<string, unknown>>
  /** Writes and deletes records, all or none. */
  write: (puts: { key: string; value: unknown }[], removes: string[]) => Promise<void>
  /**
   * A record changed here and on another device: Drive's value was written.
   * Returns what to keep of this device's value, written as a new record
   * (and sent at the next sync), or nothing.
   */
  keepLocal: (
    key: string,
    local: unknown,
    remote: unknown,
  ) => { key: string; value: unknown } | null
}

/** Keeps the losing record as a copy under a new id, its name marked. */
function copyWithNewId(_key: string, local: unknown): { key: string; value: unknown } | null {
  if (!local || typeof local !== 'object' || !('id' in local)) return null
  const id = crypto.randomUUID()
  const value: Record<string, unknown> = { ...(local as Record<string, unknown>), id }
  if (typeof value.name === 'string') value.name = `${value.name} (conflict)`
  if (typeof value.label === 'string') value.label = `${value.label} (conflict)`
  return { key: id, value }
}

function done<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function idbScope(
  label: string,
  db: string,
  open: () => Promise<IDBDatabase>,
  store: string,
  keepLocal: Scope['keepLocal'] = copyWithNewId,
): Scope {
  return {
    id: `${db.replace(/^webmedia-/, '')}.${store}`,
    label,
    db,
    store,
    keepLocal,
    async readAll() {
      const database = await open()
      const tx = database.transaction(store)
      const [keys, values] = await Promise.all([
        done(tx.objectStore(store).getAllKeys()),
        done(tx.objectStore(store).getAll()),
      ])
      // Both come in key order.
      return new Map(keys.map((key, i) => [String(key), values[i]]))
    },
    async write(puts, removes) {
      if (!puts.length && !removes.length) return
      const database = await open()
      const tx = database.transaction(store, 'readwrite')
      const target = tx.objectStore(store)
      for (const { key, value } of puts) {
        if (target.keyPath === null) target.put(value, key)
        else target.put(value)
      }
      for (const key of removes) target.delete(key)
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error ?? new Error('Writing synced data was cancelled.'))
      })
    },
  }
}

/** localStorage keys that hold the user's own saved things. */
export const SYNCED_LOCAL_KEYS = [
  'image-workflow:templates',
  'webmedia-editor-looks',
  'webmedia-text-styles',
  'webmedia-text-colors',
] as const

/** Keys that must never leave the device, whatever the list above says. */
const NEVER_SYNCED = [
  'webmedia:fal',
  'webmedia:openrouter',
  'webmedia:gemini',
  'webmedia:local',
  'webmedia:sync-account',
  'webmedia:sync-auto',
  'webmedia:sync-device',
  'webmedia:sync-token',
]

for (const key of SYNCED_LOCAL_KEYS)
  if (NEVER_SYNCED.includes(key) || /fal|token|secret|api.?key/i.test(key))
    throw new Error(`Sync: ${key} must not be synced.`)

const localScope: Scope = {
  id: 'local',
  label: 'Templates and looks',
  store: 'local',
  async readAll() {
    const out = new Map<string, unknown>()
    for (const key of SYNCED_LOCAL_KEYS) {
      const raw = localStorage.getItem(key)
      if (raw === null) continue
      try {
        out.set(key, JSON.parse(raw))
      } catch {
        out.set(key, raw)
      }
    }
    return out
  },
  async write(puts, removes) {
    for (const { key, value } of puts) {
      if (!(SYNCED_LOCAL_KEYS as readonly string[]).includes(key)) continue
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value))
    }
    for (const key of removes)
      if ((SYNCED_LOCAL_KEYS as readonly string[]).includes(key)) localStorage.removeItem(key)
  },
  // Lists saved on both devices (templates, looks): every item of both is kept.
  keepLocal(key, local, remote) {
    const merged = unionById(remote, local)
    return merged === remote ? null : { key, value: merged }
  },
}

export const scopes: Scope[] = [
  idbScope('Gallery categories', GALLERY_DB, openGalleryDb, 'categories'),
  idbScope('Gallery images', GALLERY_DB, openGalleryDb, 'items'),
  idbScope('Workflows', PROJECTS_DB, openProjectsDb, 'projects'),
  idbScope('Workflow runs', PROJECTS_DB, openProjectsDb, 'generations'),
  // A workflow's canvas: Drive's version wins a clash; the runs stay either way.
  idbScope('Workflow canvases', PROJECTS_DB, openProjectsDb, 'drafts', () => null),
  idbScope('Characters', CHARACTERS_DB, openCharactersDb, 'characters'),
  idbScope('My poses and expressions', CUSTOM_REFS_DB, openCustomRefsDb, 'refs'),
  localScope,
]
