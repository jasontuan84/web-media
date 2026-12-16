import { unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { zipFiles } from './zip'

describe('zipFiles', () => {
  it('stores every file under its name with identical bytes', async () => {
    const a = new Uint8Array([1, 2, 3])
    const b = new Uint8Array([9, 8, 7, 6])
    const zip = await zipFiles([
      { name: 'song.mp3', blob: new Blob([a]) },
      { name: 'song (2).mp3', blob: new Blob([b]) },
    ])
    expect(zip.type).toBe('application/zip')
    const entries = unzipSync(new Uint8Array(await zip.arrayBuffer()))
    expect(Object.keys(entries)).toEqual(['song.mp3', 'song (2).mp3'])
    expect(entries['song.mp3']).toEqual(a)
    expect(entries['song (2).mp3']).toEqual(b)
  })
})
