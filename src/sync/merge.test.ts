import { describe, expect, it } from 'vitest'
import {
  applyPushes,
  type BaseEntry,
  fingerprint,
  type LocalEntry,
  type Manifest,
  plan,
  type RemoteEntry,
  stableJson,
  unionById,
} from './merge'

const base = (entries: Record<string, BaseEntry>) => new Map(Object.entries(entries))
const local = (entries: Record<string, string>) =>
  new Map<string, LocalEntry>(Object.entries(entries).map(([k, h]) => [k, { hash: h, value: h }]))
const remote = (rev: number, hash: string, deleted = false): RemoteEntry => ({
  rev,
  hash: deleted ? '' : hash,
  ...(deleted ? { deleted } : { value: hash }),
  at: 0,
  by: 'other',
})

describe('plan', () => {
  it('does nothing when nothing changed', () => {
    const p = plan(base({ a: { rev: 1, hash: 'x' } }), local({ a: 'x' }), { a: remote(1, 'x') })
    expect(p.pull).toEqual([])
    expect(p.push).toEqual([])
    expect(p.base.get('a')).toEqual({ rev: 1, hash: 'x' })
  })

  it('pushes a local change and counts the rev up', () => {
    const p = plan(base({ a: { rev: 1, hash: 'x' } }), local({ a: 'y' }), { a: remote(1, 'x') })
    expect(p.push).toEqual([{ key: 'a', value: 'y', hash: 'y' }])
    expect(p.base.get('a')).toEqual({ rev: 2, hash: 'y' })
  })

  it('pulls a remote change', () => {
    const p = plan(base({ a: { rev: 1, hash: 'x' } }), local({ a: 'x' }), { a: remote(3, 'z') })
    expect(p.pull).toEqual([{ key: 'a', value: 'z' }])
    expect(p.base.get('a')).toEqual({ rev: 3, hash: 'z' })
  })

  it('carries deletes both ways', () => {
    const away = plan(base({ a: { rev: 1, hash: 'x' } }), local({}), { a: remote(1, 'x') })
    expect(away.pushDelete).toEqual(['a'])
    expect(away.base.get('a')).toEqual({ rev: 2, hash: null })

    const there = plan(base({ a: { rev: 1, hash: 'x' } }), local({ a: 'x' }), {
      a: remote(2, '', true),
    })
    expect(there.remove).toEqual(['a'])
  })

  it('sends everything from the first device and takes everything on a new one', () => {
    const first = plan(base({}), local({ a: 'x', b: 'y' }), {})
    expect(first.push.map((x) => x.key)).toEqual(['a', 'b'])
    const fresh = plan(base({}), local({}), { a: remote(1, 'x'), b: remote(4, '', true) })
    expect(fresh.pull).toEqual([{ key: 'a', value: 'x' }])
    expect(fresh.remove).toEqual([])
    expect(fresh.base.get('b')).toEqual({ rev: 4, hash: null })
  })

  it('never deletes without a base, whatever Drive holds', () => {
    // Another account's Drive, or bases forgotten: everything here must stay.
    const empty = plan(base({}), local({ a: 'x', b: 'y' }), {})
    expect(empty.remove).toEqual([])
    expect(empty.pushDelete).toEqual([])
    const tombstones = plan(base({}), local({ a: 'x' }), { a: remote(5, '', true) })
    expect(tombstones.remove).toEqual([])
    expect(tombstones.push.map((x) => x.key)).toEqual(['a'])
  })

  it('reads a stale base against an empty Drive as deletes there: why bases have an owner', () => {
    const stale = plan(base({ a: { rev: 1, hash: 'x' } }), local({ a: 'x' }), {})
    expect(stale.remove).toEqual(['a'])
  })

  it('settles when both sides reached the same value', () => {
    const p = plan(base({}), local({ a: 'x' }), { a: remote(2, 'x') })
    expect(p.push).toEqual([])
    expect(p.pull).toEqual([])
    expect(p.base.get('a')).toEqual({ rev: 2, hash: 'x' })
  })

  it('pulls Drive’s version on a clash and hands back the local one', () => {
    const p = plan(base({ a: { rev: 1, hash: 'x' } }), local({ a: 'mine' }), {
      a: remote(2, 'theirs'),
    })
    expect(p.pull).toEqual([{ key: 'a', value: 'theirs' }])
    expect(p.conflicts).toEqual([{ key: 'a', value: 'mine' }])
  })

  it('keeps a change over a delete, on either side', () => {
    const changedHere = plan(base({ a: { rev: 1, hash: 'x' } }), local({ a: 'y' }), {
      a: remote(2, '', true),
    })
    expect(changedHere.push.map((x) => x.key)).toEqual(['a'])
    expect(changedHere.base.get('a')).toEqual({ rev: 3, hash: 'y' })
    const changedThere = plan(base({ a: { rev: 1, hash: 'x' } }), local({}), {
      a: remote(2, 'z'),
    })
    expect(changedThere.pull).toEqual([{ key: 'a', value: 'z' }])
  })
})

describe('applyPushes', () => {
  it('writes values and tombstones with the next rev', () => {
    const manifest: Manifest = { schema: 1, records: { a: remote(1, 'x'), b: remote(5, 'y') } }
    const p = plan(
      base({ a: { rev: 1, hash: 'x' }, b: { rev: 5, hash: 'y' } }),
      local({ a: 'n' }),
      manifest.records,
    )
    const next = applyPushes(manifest, p, 'me', 7)
    expect(next.records.a).toEqual({ rev: 2, hash: 'n', value: 'n', at: 7, by: 'me' })
    expect(next.records.b).toEqual({ rev: 6, hash: '', deleted: true, at: 7, by: 'me' })
  })
})

describe('fingerprints', () => {
  it('ignore key order and undefined fields', async () => {
    expect(stableJson({ b: 1, a: [1, { d: 2, c: undefined }] })).toBe('{"a":[1,{"d":2}],"b":1}')
    expect(await fingerprint({ a: 1, b: 2 })).toBe(await fingerprint({ b: 2, a: 1 }))
    expect(await fingerprint({ a: 1 })).not.toBe(await fingerprint({ a: 2 }))
  })
})

describe('unionById', () => {
  it('keeps every id, the remote version first', () => {
    expect(
      unionById(
        [
          { id: 1, v: 'r' },
          { id: 2, v: 'r' },
        ],
        [
          { id: 2, v: 'l' },
          { id: 3, v: 'l' },
        ],
      ),
    ).toEqual([
      { id: 1, v: 'r' },
      { id: 2, v: 'r' },
      { id: 3, v: 'l' },
    ])
    expect(unionById('r', 'l')).toBe('r')
  })
})
