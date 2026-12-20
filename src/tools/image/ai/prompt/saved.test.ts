import { describe, expect, it } from 'vitest'
import { fillDataUrls, stripDataUrls } from './saved'

const blob = (text: string) => new Blob([text], { type: 'image/png' })

describe('stripDataUrls', () => {
  it('empties data URLs and keeps everything else', () => {
    const image = { name: 'a.png', blob: blob('a'), dataUrl: 'data:image/png;base64,AAA', width: 2 }
    const source = { references: [image], meta: { original: { ...image }, roles: ['template'] } }
    const stripped = stripDataUrls(source)
    expect(stripped.references[0].dataUrl).toBe('')
    expect(stripped.references[0].blob).toBe(image.blob)
    expect(stripped.references[0].width).toBe(2)
    expect(stripped.meta.original.dataUrl).toBe('')
    expect(stripped.meta.roles).toEqual(['template'])
    // The source is left as it was.
    expect(image.dataUrl).toBe('data:image/png;base64,AAA')
  })

  it('leaves a dataUrl field alone when there is no blob beside it', () => {
    expect(stripDataUrls({ dataUrl: 'x' })).toEqual({ dataUrl: 'x' })
  })
})

describe('fillDataUrls', () => {
  it('fills emptied data URLs in place, once per object', async () => {
    const shared = { blob: blob('a'), dataUrl: '' }
    const value = {
      references: [shared],
      meta: { original: shared, other: { blob: blob('b'), dataUrl: 'kept' } },
    }
    let calls = 0
    await fillDataUrls(value, async (b) => {
      calls++
      return `data:${await b.text()}`
    })
    expect(shared.dataUrl).toBe('data:a')
    expect(value.meta.other.dataUrl).toBe('kept')
    expect(calls).toBe(1)
  })
})
