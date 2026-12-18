import { describe, expect, it } from 'vitest'
import { gifFrameCount } from './formats'
import { encodeGif } from './gif'

const ascii = (data: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...data.subarray(at, at + length))

/** Finds the graphic control extension and returns its packed byte and transparent index. */
function graphicControl(gif: Uint8Array) {
  for (let i = 0; i < gif.length - 6; i++) {
    if (gif[i] === 0x21 && gif[i + 1] === 0xf9 && gif[i + 2] === 4) {
      return { transparent: (gif[i + 3] & 1) === 1, index: gif[i + 6] }
    }
  }
  return undefined
}

function image(width: number, height: number, pixel: (x: number, y: number) => number[]) {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) rgba.set(pixel(x, y), (y * width + x) * 4)
  return rgba
}

describe('encodeGif', () => {
  it('writes one opaque GIF89a frame of the right size', () => {
    const gif = encodeGif(
      image(40, 30, (x, y) => [x * 6, y * 8, 128, 255]),
      40,
      30,
    )
    expect(ascii(gif, 0, 6)).toBe('GIF89a')
    expect(gif[6] | (gif[7] << 8)).toBe(40)
    expect(gif[8] | (gif[9] << 8)).toBe(30)
    expect(gifFrameCount(gif)).toBe(1)
    expect(graphicControl(gif)?.transparent).toBe(false)
    expect(gif.at(-1)).toBe(0x3b)
  })

  it('keeps transparent pixels as the transparent colour', () => {
    const gif = encodeGif(
      image(20, 20, (x) => (x < 10 ? [0, 0, 0, 0] : [255, 0, 0, 255])),
      20,
      20,
    )
    expect(graphicControl(gif)?.transparent).toBe(true)
  })
})
