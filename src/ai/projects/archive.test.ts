import { describe, expect, it } from 'vitest'
import { packBlobs, readArchive, unpackBlobs, writeArchive } from './archive'

const png = (n: number) => new Blob([new Uint8Array([n, n + 1, n + 2])], { type: 'image/png' })

describe('packBlobs', () => {
  it('replaces blobs with pointers and collects them once', () => {
    const shared = png(1)
    const { json, files } = packBlobs({
      a: shared,
      list: [{ blob: shared }, { blob: png(5) }],
      n: 3,
      s: 'x',
      empty: null,
    })
    expect(files.size).toBe(2)
    expect(json).toEqual({
      a: { $blob: 'files/0001.png', type: 'image/png' },
      list: [
        { blob: { $blob: 'files/0001.png', type: 'image/png' } },
        { blob: { $blob: 'files/0002.png', type: 'image/png' } },
      ],
      n: 3,
      s: 'x',
      empty: null,
    })
  })

  it('round-trips through unpackBlobs', async () => {
    const source = { meta: { original: { blob: png(7), width: 2 } } }
    const { json, files } = packBlobs(source)
    const bytes = new Map<string, Uint8Array>()
    for (const [path, blob] of files) bytes.set(path, new Uint8Array(await blob.arrayBuffer()))
    const back = unpackBlobs(JSON.parse(JSON.stringify(json)), bytes) as typeof source
    expect(back.meta.original.width).toBe(2)
    expect(back.meta.original.blob.type).toBe('image/png')
    expect([...new Uint8Array(await back.meta.original.blob.arrayBuffer())]).toEqual([7, 8, 9])
  })

  it('throws when a file is missing', () => {
    expect(() => unpackBlobs({ $blob: 'files/0001.png', type: 'image/png' }, new Map())).toThrow(
      /missing/,
    )
  })
})

describe('archive', () => {
  it('writes and reads a zip', async () => {
    const zipped = await writeArchive({ name: 'Test', images: [png(1), png(2)] })
    const back = (await readArchive(zipped)) as { name: string; images: Blob[] }
    expect(back.name).toBe('Test')
    expect(back.images).toHaveLength(2)
    expect([...new Uint8Array(await back.images[1].arrayBuffer())]).toEqual([2, 3, 4])
  })

  it('refuses a file that is not a project', async () => {
    await expect(readArchive(new Blob(['hello']))).rejects.toThrow(/not a WebMedia project/)
  })
})
