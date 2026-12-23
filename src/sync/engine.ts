import { useSyncExternalStore } from 'react'
import { type ChangeChannel, changeChannel, TAB_ID } from '@/lib/changes'
import {
  type FilePointer,
  filesAvailable,
  hasBlob,
  hasPointerFile,
  pointersIn,
  readPointer,
  storeAt,
} from '@/lib/files/store'
import { type DriveFile, download, fileMeta, listFiles, upload } from './drive'
import {
  signIn as googleSignIn,
  signOut as googleSignOut,
  hasToken,
  NeedsSignIn,
  onAccountChange,
  pinAccount,
  savedAccount,
  syncConfigured,
  tokenAccount,
} from './google'
import {
  applyPushes,
  type BaseEntry,
  fingerprint,
  type LocalEntry,
  type Manifest,
  plan,
  SCHEMA,
} from './merge'
import type { Scope } from './scopes'

/**
 * Sync with Google Drive, while signed in: this browser keeps working on its
 * own data (offline too); Drive is where devices meet.
 *
 * One pass, for each scope:
 * 1. read Drive's manifest (only when its version changed) and the records here,
 * 2. plan with the base of the last pass (merge.ts),
 * 3. fetch the files of the records coming down, then write those records,
 * 4. send the files of the records going up, then the manifest: a manifest
 *    never names a file Drive does not have, and a record here never points
 *    to a file this device does not have,
 * 5. keep the new base.
 * A pass cut off anywhere is safe: the next one finds the same or settles.
 *
 * Files are kept in Drive once each, named after their SHA-256 (f-<hash>.<ext>).
 * Passes run one at a time across tabs (Web Locks). They start on sign-in,
 * when the tab comes back, every minute while it is shown, and a few seconds
 * after a store here saves something.
 */

const DEVICE_KEY = 'webmedia:sync-device'
/** '0' when this device syncs only on "Sync now"; each device chooses. */
const AUTO_KEY = 'webmedia:sync-auto'

function readAuto(): boolean {
  try {
    return localStorage.getItem(AUTO_KEY) !== '0'
  } catch {
    return true
  }
}
/**
 * The databases scopes.ts syncs, listened to for writes. Named here so the
 * header does not load every store's code; scopes.ts is loaded for a pass.
 */
const SYNCED_DBS = [
  'webmedia-gallery',
  'webmedia-projects',
  'webmedia-characters',
  'webmedia-character-refs',
]
const STATE_DB = 'webmedia-sync'
const EVERY_MS = 60_000
const AFTER_WRITE_MS = 4_000

export type SyncStatus = 'unconfigured' | 'off' | 'reconnect' | 'syncing' | 'idle' | 'error'

/** Where a record stands: in Drive as it is here, changed since, or never sent. */
export type RecordSync = 'synced' | 'pending' | 'local'

/** One kind of data, for Settings › Sync. */
export interface ScopeSummary {
  id: string
  label: string
  total: number
  synced: number
  pending: number
  local: number
  /** What the last pass did with it. */
  down: number
  up: number
  files: number
  conflicts: number
}

export interface SyncProgress {
  label: string
  step: 'Checking' | 'Downloading images' | 'Saving here' | 'Uploading images' | 'Saving to Drive'
  done?: number
  total?: number
  /** How far through the scopes the pass is: 1-based. */
  index: number
  of: number
}

export interface SyncState {
  status: SyncStatus
  email: string | null
  lastSync?: number
  error?: string
  /** What the last pass did. */
  last?: { down: number; up: number; files: number; conflicts: number }
  /** What the pass running now is doing. */
  progress?: SyncProgress
  /** Each kind of data and where its records stand. */
  summary?: ScopeSummary[]
  /** Passes start by themselves; off, only "Sync now" (and signing in) runs one. */
  auto: boolean
}

let state: SyncState = {
  status: !syncConfigured()
    ? 'unconfigured'
    : !savedAccount()
      ? 'off'
      : hasToken()
        ? 'idle'
        : 'reconnect',
  email: savedAccount(),
  auto: readAuto(),
}
const listeners = new Set<() => void>()

function set(change: Partial<SyncState>) {
  state = { ...state, ...change }
  for (const listener of listeners) listener()
}

/* Where each record stands, for the marks on items. */

let marks = new Map<string, Map<string, RecordSync>>()
let marksVersion = 0
const markListeners = new Set<() => void>()

function subscribeMarks(listener: () => void) {
  markListeners.add(listener)
  return () => {
    markListeners.delete(listener)
  }
}

const signedIn = () => state.status !== 'off' && state.status !== 'unconfigured'

/**
 * Where a record of a scope stands; undefined while sync is off, so items
 * show no mark at all then.
 */
export function useSyncMark(scope: string, key: string): RecordSync | undefined {
  useSyncExternalStore(subscribeMarks, () => marksVersion)
  const status = useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state.status,
  )
  if (status === 'off' || status === 'unconfigured') return undefined
  return marks.get(scope)?.get(key) ?? 'local'
}

/** The worse of several marks: one record waiting makes the whole wait. */
export function worstMark(...list: (RecordSync | undefined)[]): RecordSync | undefined {
  if (list.includes('local')) return 'local'
  if (list.includes('pending')) return 'pending'
  return list.includes('synced') ? 'synced' : undefined
}

/** Per-scope tallies of the last pass, kept for the summary. */
let lastTallies = new Map<string, Tally>()

/** Works out every record's mark again, from the records here and the bases. */
async function refreshMarks() {
  if (!signedIn()) return
  const { scopes } = await import('./scopes')
  const next = new Map<string, Map<string, RecordSync>>()
  const summary: ScopeSummary[] = []
  for (const scope of scopes) {
    const base = await readBase(scope.id)
    const own = new Map<string, RecordSync>()
    const counts = { synced: 0, pending: 0, local: 0 }
    for (const [key, value] of await scope.readAll()) {
      const b = base.get(key)
      const mark: RecordSync =
        hasBlob(value) || !b || b.hash === null
          ? 'local'
          : b.hash === (await fingerprint(value))
            ? 'synced'
            : 'pending'
      own.set(key, mark)
      counts[mark]++
    }
    next.set(scope.id, own)
    const t = lastTallies.get(scope.id) ?? { down: 0, up: 0, files: 0, conflicts: 0 }
    summary.push({
      id: scope.id,
      label: scope.label,
      total: own.size,
      ...counts,
      ...t,
    })
  }
  marks = next
  marksVersion++
  for (const listener of markListeners) listener()
  set({ summary })
}

let marksTimer: number | undefined
function refreshMarksSoon(delay = 400) {
  window.clearTimeout(marksTimer)
  marksTimer = window.setTimeout(() => void refreshMarks().catch(() => {}), delay)
}

export function useSync(): SyncState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => state,
  )
}

function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY)
    if (!id) {
      id = crypto.randomUUID()
      localStorage.setItem(DEVICE_KEY, id)
    }
    return id
  } catch {
    return 'unknown'
  }
}

/* What this device knows from its last pass: bases and Drive's manifests. */

let stateDb: Promise<IDBDatabase> | null = null

function openStateDb(): Promise<IDBDatabase> {
  stateDb ??= new Promise((resolve, reject) => {
    const request = indexedDB.open(STATE_DB, 2)
    request.onupgradeneeded = () => {
      const db = request.result
      for (const store of ['base', 'manifests', 'meta'])
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      stateDb = null
      reject(request.error)
    }
  })
  return stateDb
}

function req<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

interface CachedManifest {
  fileId: string
  version: string
  manifest: Manifest
}

async function readBase(scope: string): Promise<Map<string, BaseEntry>> {
  const db = await openStateDb()
  const map = (await req(db.transaction('base').objectStore('base').get(scope))) as
    | Record<string, BaseEntry>
    | undefined
  return new Map(Object.entries(map ?? {}))
}

/**
 * Keeps what a pass agreed with Drive, if the bases still belong to the
 * account the pass ran as: checked in the transaction that writes them, so
 * bases of one account are never kept under another's name.
 */
async function writeState(
  account: string,
  scope: string,
  base: Map<string, BaseEntry>,
  cached?: CachedManifest,
) {
  const db = await openStateDb()
  const tx = db.transaction(['base', 'manifests', 'meta'], 'readwrite')
  let moved = false
  const owner = tx.objectStore('meta').get('owner')
  owner.onsuccess = () => {
    if (owner.result !== normal(account)) {
      moved = true
      tx.abort()
      return
    }
    tx.objectStore('base').put(Object.fromEntries(base), scope)
    if (cached) tx.objectStore('manifests').put(cached, scope)
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () =>
      reject(
        moved
          ? new NeedsSignIn('The Google account changed in another tab. Sync again to go on.')
          : tx.error,
      )
  })
}

async function readCached(scope: string): Promise<CachedManifest | undefined> {
  const db = await openStateDb()
  return req(db.transaction('manifests').objectStore('manifests').get(scope))
}

/** Forgets every base: the next pass compares everything as on a first sync. */
async function clearState() {
  const db = await openStateDb()
  const tx = db.transaction(['base', 'manifests', 'meta'], 'readwrite')
  tx.objectStore('base').clear()
  tx.objectStore('manifests').clear()
  tx.objectStore('meta').delete('owner')
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

const normal = (email: string) => email.trim().toLowerCase()

/**
 * Makes the bases belong to this account. Bases are what this device and one
 * Drive agreed on: compared with another account's Drive, every record would
 * look deleted there and be deleted here. So bases of another account, or of
 * no known account (kept before owners were), are forgotten: the next pass
 * compares as a first sync, which never deletes. Kept across sign-out, so the
 * same account signing in again goes on from where it was.
 */
async function claimState(email: string) {
  const db = await openStateDb()
  const owner = (await req(db.transaction('meta').objectStore('meta').get('owner'))) as
    | string
    | undefined
  if (owner === normal(email)) return
  await clearState()
  const tx = db.transaction('meta', 'readwrite')
  tx.objectStore('meta').put(normal(email), 'owner')
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/* One pass. */

const fileName = (pointer: FilePointer) => `f-${pointer.$file.split('/').at(-1)}`
const manifestName = (scope: Scope) => `m-${scope.id}.json`

interface Tally {
  down: number
  up: number
  files: number
  conflicts: number
}

async function localEntries(scope: Scope): Promise<Map<string, LocalEntry>> {
  const out = new Map<string, LocalEntry>()
  for (const [key, value] of await scope.readAll()) {
    // A record that still holds its image (an older save) waits until it is moved to a file.
    if (hasBlob(value)) continue
    out.set(key, { value, hash: await fingerprint(value) })
  }
  return out
}

async function readManifest(
  scope: Scope,
  file: DriveFile | undefined,
): Promise<{ manifest: Manifest; cached?: CachedManifest }> {
  if (!file) return { manifest: { schema: SCHEMA, records: {} } }
  const cached = await readCached(scope.id)
  if (cached && cached.fileId === file.id && cached.version === file.version)
    return { manifest: cached.manifest, cached }
  const manifest = JSON.parse(await (await download(file.id)).text()) as Manifest
  if (typeof manifest !== 'object' || !manifest.records) throw new Error('A sync file is damaged.')
  return { manifest, cached: { fileId: file.id, version: file.version, manifest } }
}

async function syncScope(
  account: string,
  scope: Scope,
  files: Map<string, DriveFile>,
  tally: Tally,
  channel: ChangeChannel | undefined,
  device: string,
  report: (step: SyncProgress['step'], done?: number, total?: number) => void,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    report('Checking')
    const remoteFile = files.get(manifestName(scope))
    const { manifest } = await readManifest(scope, remoteFile)
    if (manifest.schema > SCHEMA)
      throw new Error('Another device synced with a newer WebMedia. Update this one to sync.')
    const p = plan(await readBase(scope.id), await localEntries(scope), manifest.records)

    // Down: files first, then the records that point to them.
    const wanted: { pointer: FilePointer; id: string }[] = []
    for (const { value } of p.pull) {
      for (const pointer of pointersIn(value)) {
        if (await hasPointerFile(pointer)) continue
        const remote = files.get(fileName(pointer))
        if (!remote) continue // Never reached Drive: the record still comes, without it.
        wanted.push({ pointer, id: remote.id })
      }
    }
    for (const [i, { pointer, id }] of wanted.entries()) {
      report('Downloading images', i, wanted.length)
      await storeAt(pointer, await download(id))
      tally.files++
    }
    if (p.pull.length || p.remove.length) report('Saving here')
    const copies = p.conflicts.flatMap(({ key, value }) => {
      const remote = p.pull.find((x) => x.key === key)?.value
      const keep = scope.keepLocal(key, value, remote)
      return keep ? [keep] : []
    })
    // A merged value under the same key replaces the pulled one.
    const pulls = p.pull.filter((x) => !copies.some((c) => c.key === x.key))
    await scope.write([...pulls, ...copies], p.remove)
    tally.down += p.pull.length + p.remove.length
    tally.conflicts += p.conflicts.length

    // Up: files first, then the manifest.
    if (p.push.length || p.pushDelete.length) {
      const sending = new Map<string, FilePointer>()
      for (const { value } of p.push)
        for (const pointer of pointersIn(value)) {
          const name = fileName(pointer)
          if (!files.has(name)) sending.set(name, pointer)
        }
      for (const [i, [name, pointer]] of [...sending].entries()) {
        report('Uploading images', i, sending.size)
        const blob = await readPointer(pointer)
        if (!blob.size && pointer.size) continue // Missing here too: nothing to send.
        files.set(name, await upload(name, blob))
        tally.files++
      }
      report('Saving to Drive')
      // Changed in Drive since it was read: plan again with the newer manifest.
      if (remoteFile) {
        const now = await fileMeta(remoteFile.id)
        if (now.version !== remoteFile.version) {
          files.set(manifestName(scope), now)
          continue
        }
      }
      const next = applyPushes(manifest, p, device, Date.now())
      const body = new Blob([JSON.stringify(next)], { type: 'application/json' })
      const saved = await upload(manifestName(scope), body, remoteFile?.id)
      files.set(manifestName(scope), saved)
      tally.up += p.push.length + p.pushDelete.length
      await writeState(account, scope.id, p.base, {
        fileId: saved.id,
        version: saved.version,
        manifest: next,
      })
    } else {
      await writeState(
        account,
        scope.id,
        p.base,
        remoteFile ? { fileId: remoteFile.id, version: remoteFile.version, manifest } : undefined,
      )
    }

    const changed = [...pulls, ...copies].map((x) => x.key).concat(p.remove)
    if (changed.length && channel)
      channel.post({ kind: 'sync', tab: TAB_ID, changes: { [scope.store]: changed } })
    if (copies.length) again = true
    return
  }
  throw new Error('Another device keeps changing the same data; try again in a moment.')
}

const channels = new Map<string, ChangeChannel>()
function channelOf(db: string | undefined): ChangeChannel | undefined {
  if (!db) return undefined
  let channel = channels.get(db)
  if (!channel) {
    channel = changeChannel(db)
    channels.set(db, channel)
  }
  return channel
}

let running: Promise<void> | null = null
let again = false

async function pass() {
  if (!(await filesAvailable()))
    throw new Error('This browser keeps no files for the app, so it cannot sync.')
  // The account is the token's own: the one the Drive calls of this pass go
  // to. Another tab may have signed in with another account since; then the
  // saved account differs and the pass does not start.
  const account = tokenAccount()
  if (normal(savedAccount() ?? '') !== normal(account)) throw new NeedsSignIn()
  // Held for the whole pass: a token of another account is refused.
  pinAccount(account)
  try {
    // In the lock, where every tab claims: bases never change owner under a pass.
    await claimState(account)
    return await passAs(account)
  } finally {
    pinAccount(null)
  }
}

async function passAs(account: string) {
  const files = new Map((await listFiles()).map((f) => [f.name, f]))
  const tally: Tally = { down: 0, up: 0, files: 0, conflicts: 0 }
  const device = deviceId()
  const { scopes } = await import('./scopes')
  const tallies = new Map<string, Tally>()
  for (const [index, scope] of scopes.entries()) {
    const own: Tally = { down: 0, up: 0, files: 0, conflicts: 0 }
    await syncScope(account, scope, files, own, channelOf(scope.db), device, (step, done, total) =>
      set({
        progress: { label: scope.label, step, done, total, index: index + 1, of: scopes.length },
      }),
    )
    tallies.set(scope.id, own)
    for (const k of ['down', 'up', 'files', 'conflicts'] as const) tally[k] += own[k]
  }
  lastTallies = tallies
  return tally
}

/** Runs a pass now, or once more after the one running. */
export function syncNow(): Promise<void> {
  if (state.status === 'unconfigured' || state.status === 'off' || state.status === 'reconnect')
    return Promise.resolve()
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    try {
      do {
        again = false
        set({ status: 'syncing', error: undefined })
        const work = () => pass()
        const tally = navigator.locks?.request
          ? await navigator.locks.request('webmedia-sync', work)
          : await work()
        set({ status: 'idle', lastSync: Date.now(), last: tally, progress: undefined })
      } while (again)
    } catch (error) {
      if (error instanceof NeedsSignIn && hasToken()) {
        // The account changed in another tab and this tab has its token: no
        // sign-in is needed, the next pass runs as the new account.
        set({ status: 'idle', error: undefined, progress: undefined })
        if (again) schedule(1500)
      } else if (error instanceof NeedsSignIn)
        set({ status: 'reconnect', error: error.message, progress: undefined })
      else
        set({
          status: 'error',
          error: error instanceof Error ? error.message : String(error),
          progress: undefined,
        })
    } finally {
      running = null
      refreshMarksSoon(0)
    }
  })()
  return running
}

/* When passes run. */

let timer: number | undefined
let soon: number | undefined
let wired = false

/** Starts a pass after a while, when passes start by themselves. */
function schedule(delay: number) {
  window.clearTimeout(soon)
  if (!state.auto) return
  soon = window.setTimeout(() => void syncNow(), delay)
}

function onVisible() {
  if (document.visibilityState === 'visible') schedule(500)
}

let writesHeard = false

function wire() {
  if (wired) return
  wired = true
  timer = window.setInterval(() => {
    if (state.auto && document.visibilityState === 'visible') void syncNow()
  }, EVERY_MS)
  document.addEventListener('visibilitychange', onVisible)
  // A store here (or in another tab) saved something: send it soon. Listened
  // to once for the page's life; unwired, nothing is scheduled.
  if (writesHeard) return
  writesHeard = true
  for (const db of SYNCED_DBS)
    channelOf(db)?.listen((message) => {
      if (message.kind !== 'write' || !wired) return
      schedule(AFTER_WRITE_MS)
      // The record just saved waits for a pass: its mark says so at once.
      refreshMarksSoon()
    })
}

function unwire() {
  window.clearInterval(timer)
  window.clearTimeout(soon)
  document.removeEventListener('visibilitychange', onVisible)
  wired = false
}

/**
 * Turns passes that start by themselves on or off, on this device. Off,
 * changes wait (marked) until "Sync now".
 */
export function setAutoSync(on: boolean) {
  try {
    if (on) localStorage.removeItem(AUTO_KEY)
    else localStorage.setItem(AUTO_KEY, '0')
  } catch {
    // Not kept: holds for this page only.
  }
  set({ auto: on })
  if (on) schedule(500)
  else window.clearTimeout(soon)
}

/** Signs in (from a click) and starts syncing. */
export async function connect(): Promise<void> {
  try {
    const email = await googleSignIn()
    // The bases are claimed for this account by the pass, in the sync lock:
    // claimed here, a pass running in another tab could still write its own.
    set({ status: 'idle', email, error: undefined })
    wire()
    await syncNow()
  } catch (error) {
    set({
      status: savedAccount() ? 'reconnect' : 'off',
      error: error instanceof Error ? error.message : String(error),
    })
  }
}

/**
 * Stops syncing on this device. The data here and in Drive stays as it is,
 * and so does what this device knew at its last pass: signing in again with
 * the same account goes on from there.
 */
export async function disconnect(): Promise<void> {
  unwire()
  await googleSignOut()
  showSignedOut()
}

/** Sync is off on this device: nothing scheduled, nothing shown of the last account. */
function showSignedOut() {
  unwire()
  set({
    status: 'off',
    email: null,
    error: undefined,
    last: undefined,
    lastSync: undefined,
    summary: undefined,
  })
  marks = new Map()
  marksVersion++
  for (const listener of markListeners) listener()
}

// Another tab signed out, in, or in with another account: this tab shows and
// syncs the same account, never the one it started with.
onAccountChange(() => {
  if (state.status === 'unconfigured') return
  const email = savedAccount()
  if (!email) {
    showSignedOut()
    return
  }
  const other = email !== state.email
  set({
    email,
    // A pass running now ends by itself: as the old account it is refused.
    status: state.status === 'syncing' ? 'syncing' : hasToken() ? 'idle' : 'reconnect',
    ...(other
      ? { error: undefined, last: undefined, lastSync: undefined, summary: undefined }
      : {}),
  })
  if (hasToken()) {
    wire()
    schedule(1500)
  }
  refreshMarksSoon(800)
})

// Signed in within the hour before this load: go on syncing at once.
// Another tab turned auto sync on or off.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key === AUTO_KEY) set({ auto: readAuto() })
  })

if (state.status === 'idle' && typeof window !== 'undefined') {
  wire()
  schedule(1500) // Only when auto sync is on.
}

// Paused or not, the marks say where records stood at the last pass.
if (signedIn() && typeof window !== 'undefined') refreshMarksSoon(800)
