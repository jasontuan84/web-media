import { describe, expect, it } from 'vitest'
import {
  extensionFor,
  type FilePointer,
  hasBlob,
  isFilePointer,
  pointerPaths,
  replaceBlobs,
  replacePointers,
  safeSegment,
} from './pointers'

const png = (n: number) => new Blob([new Uint8Array(n)], { type: 'image/png' })

describe('file pointers', () => {
  it('swaps every Blob of a record for a pointer, once per Blob, and back', async () => {
    const photo = png(4)
    const record = {
      id: 'r1',
      when: 3,
      slots: [{ status: 'done', blob: png(2) }, { status: 'error' }],
      references: [{ name: 'me.png', blob: photo }],
      meta: { again: photo, text: 'hi', list: [1, null, true] },
    }
    let stored = 0
    const out = await replaceBlobs(record, async (blob) => {
      stored++
      return { $file: `f/${stored}.png`, type: blob.type, size: blob.size }
    })
    // The photo is met twice and kept once.
    expect(stored).toBe(2)
    expect(hasBlob(out)).toBe(false)
    expect(out.meta.again).toEqual(out.references[0].blob)
    expect(out.meta.list).toEqual([1, null, true])
    expect(out.id).toBe('r1')
    expect(record.references[0].blob).toBe(photo)
    expect([...pointerPaths(out)].sort()).toEqual(['f/1.png', 'f/2.png'])

    const read: string[] = []
    const back = await replacePointers(out, async (p: FilePointer) => {
      read.push(p.$file)
      return new Blob([new Uint8Array(p.size)], { type: p.type })
    })
    expect(hasBlob(back)).toBe(true)
    expect((back.slots[0] as { blob: Blob }).blob.size).toBe(2)
    expect(back.references[0].blob.size).toBe(4)
    expect(read.sort()).toEqual(['f/1.png', 'f/2.png'])
  })

  it('handles a Blob or a pointer on its own', async () => {
    const pointer = await replaceBlobs(png(1), async (b) => ({
      $file: 'c.webp',
      type: b.type,
      size: 1,
    }))
    expect(isFilePointer(pointer)).toBe(true)
    const blob = await replacePointers(pointer, async () => png(1))
    expect(blob).toBeInstanceOf(Blob)
  })

  it('leaves records without files and values that are not plain data as they are', async () => {
    const date = new Date(0)
    const out = await replacePointers({ a: 1, date, nothing: undefined }, async () => png(1))
    expect(out.date).toBe(date)
    expect(out).toEqual({ a: 1, date, nothing: undefined })
    expect(hasBlob({ a: [{ b: 'c' }] })).toBe(false)
    expect(hasBlob({ a: [{ b: png(1) }] })).toBe(true)
  })

  it('names files and folders safely', () => {
    expect(extensionFor('image/jpeg')).toBe('jpg')
    expect(extensionFor('audio/webm;codecs=opus')).toBe('weba')
    expect(extensionFor('')).toBe('bin')
    expect(safeSegment('../x y')).toBe('-x-y')
    expect(safeSegment('..')).toBe('_')
    expect(safeSegment('3f2a-uuid')).toBe('3f2a-uuid')
  })
})
