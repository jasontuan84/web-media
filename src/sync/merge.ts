/**
 * The rules of sync, with no I/O: which records go up, which come down and
 * which clash. Unit-tested.
 *
 * Every synced record has a key in its scope (a database store, or the
 * synced localStorage keys). Three versions of it are compared:
 * - base: what it was at the last sync on this device (rev and fingerprint),
 * - local: what it is in this browser now,
 * - remote: what the manifest in Google Drive says (rev, fingerprint, value).
 *
 * A rev counts the changes pushed to Drive; it never depends on a clock, so
 * devices whose clocks differ still agree. A deleted record stays in the
 * manifest as a tombstone (no value), so a device that was away for long
 * deletes it too.
 */

/** A fingerprint of a record's value; null when the record is not there (deleted). */
export type Fingerprint = string | null

export interface BaseEntry {
  rev: number
  hash: Fingerprint
}

export interface RemoteEntry {
  rev: number
  /** Empty for a tombstone. */
  hash: string
  deleted?: boolean
  value?: unknown
  /** When and from which device it was pushed: for people reading the file, not for the rules. */
  at: number
  by: string
}

export interface Manifest {
  /** The shape of the file; a device that does not know it must not write it. */
  schema: number
  records: Record<string, RemoteEntry>
}

export const SCHEMA = 1

export interface LocalEntry {
  hash: string
  value: unknown
}

export interface Plan {
  /** Write these records here, from Drive. */
  pull: { key: string; value: unknown }[]
  /** Delete these records here: they were deleted on another device. */
  remove: string[]
  /** Send these records to Drive. */
  push: { key: string; value: unknown; hash: string }[]
  /** Mark these deleted in Drive. */
  pushDelete: string[]
  /**
   * Changed here and elsewhere since the last sync, to different values:
   * Drive's version is pulled; this device's value is given back so it can
   * be kept as a copy, never dropped without a trace.
   */
  conflicts: { key: string; value: unknown }[]
  /** The base of every key once the plan is carried out. */
  base: Map<string, BaseEntry>
}

const remoteHash = (r: RemoteEntry | undefined): Fingerprint => (r && !r.deleted ? r.hash : null)

/** Compares the three versions of every key of a scope. */
export function plan(
  base: Map<string, BaseEntry>,
  local: Map<string, LocalEntry>,
  remote: Record<string, RemoteEntry>,
): Plan {
  const out: Plan = {
    pull: [],
    remove: [],
    push: [],
    pushDelete: [],
    conflicts: [],
    base: new Map(),
  }
  const keys = new Set([...base.keys(), ...local.keys(), ...Object.keys(remote)])
  for (const key of keys) {
    const b = base.get(key)
    const l = local.get(key)
    const r = Object.hasOwn(remote, key) ? remote[key] : undefined
    const baseRev = b?.rev ?? 0
    const baseHash = b?.hash ?? null
    const localHash = l?.hash ?? null
    const rHash = remoteHash(r)
    const rRev = r?.rev ?? 0
    const localChanged = localHash !== baseHash
    const remoteChanged = rRev !== baseRev

    const settle = () => out.base.set(key, { rev: rRev, hash: rHash })
    const pull = () => {
      if (rHash === null) {
        if (l) out.remove.push(key)
      } else out.pull.push({ key, value: r?.value })
      settle()
    }
    const push = () => {
      if (localHash === null) {
        // Never in Drive, or already deleted there: nothing to say.
        if (rHash === null) return settle()
        out.pushDelete.push(key)
      } else out.push.push({ key, value: l?.value, hash: localHash })
      out.base.set(key, { rev: rRev + 1, hash: localHash })
    }

    if (!localChanged && !remoteChanged) {
      if (b) out.base.set(key, b)
    } else if (localHash === rHash) settle()
    else if (localChanged && !remoteChanged) push()
    else if (!localChanged && remoteChanged) pull()
    // Changed on both sides, to different ends.
    else if (rHash === null)
      push() // Deleted there, changed here: the change is kept.
    else if (localHash === null)
      pull() // Deleted here, changed there: the change comes back.
    else {
      out.conflicts.push({ key, value: l?.value })
      pull()
    }
  }
  return out
}

/** Drive's manifest with a plan's pushes written in. */
export function applyPushes(manifest: Manifest, p: Plan, device: string, now: number): Manifest {
  const records = { ...manifest.records }
  for (const { key, value, hash } of p.push) {
    records[key] = { rev: (records[key]?.rev ?? 0) + 1, hash, value, at: now, by: device }
  }
  for (const key of p.pushDelete) {
    records[key] = {
      rev: (records[key]?.rev ?? 0) + 1,
      hash: '',
      deleted: true,
      at: now,
      by: device,
    }
  }
  return { schema: SCHEMA, records }
}

/** JSON with keys in a fixed order: the same value always gives the same text. */
export function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.keys(value as object)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableJson((value as Record<string, unknown>)[k])}`)
    return `{${entries.join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

/** The SHA-256 of a value's stable JSON, hex. */
export async function fingerprint(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(stableJson(value))
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Two lists of records with ids, as a localStorage key holds them (saved
 * templates, looks): one list with every id, the remote one's version first.
 */
export function unionById(remote: unknown, local: unknown): unknown {
  const withIds = (v: unknown): v is { id: unknown }[] =>
    Array.isArray(v) && v.every((x) => x && typeof x === 'object' && 'id' in x)
  if (!withIds(remote) || !withIds(local)) return remote
  const seen = new Set(remote.map((x) => x.id))
  return [...remote, ...local.filter((x) => !seen.has(x.id))]
}
