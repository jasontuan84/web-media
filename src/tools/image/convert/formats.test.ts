import { describe, expect, it } from 'vitest'
import {
  acceptAttribute,
  type ConvertOptions,
  codedSize,
  defaultOptions,
  detectFormat,
  fitSize,
  gifFrameCount,
  heicEncodeArgs,
  isAnimated,
  outputFileName,
  sameOutput,
  sniffFormat,
} from './formats'

const bytes = (...parts: (string | number[])[]) =>
  Uint8Array.from(
    parts.flatMap((part) =>
      typeof part === 'string' ? [...part].map((c) => c.charCodeAt(0)) : part,
    ),
  )

/** An ISO BMFF ftyp box with the given brands. */
const ftyp = (major: string, ...compatible: string[]) => {
  const size = 16 + 4 * compatible.length
  return bytes([0, 0, 0, size], 'ftyp', major, [0, 0, 0, 0], ...compatible)
}

const options = (changes: Partial<ConvertOptions> = {}): ConvertOptions => ({
  ...defaultOptions,
  ...changes,
})

describe('detectFormat', () => {
  it('uses the MIME type, then the extension', () => {
    expect(detectFormat({ name: 'a.bin', type: 'image/png' })).toBe('png')
    expect(detectFormat({ name: 'IMG_0001.HEIC', type: '' })).toBe('heic')
    expect(detectFormat({ name: 'photo.jpeg', type: '' })).toBe('jpeg')
    expect(detectFormat({ name: 'scan.heif', type: '' })).toBe('heic')
    expect(detectFormat({ name: 'clip.mp4', type: 'video/mp4' })).toBeUndefined()
  })

  it('lists every extension in the accept attribute', () => {
    for (const ext of ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.avif', '.heic', '.heif']) {
      expect(acceptAttribute.split(',')).toContain(ext)
    }
  })
})

describe('sniffFormat', () => {
  it('recognises formats from their first bytes', () => {
    expect(sniffFormat(bytes([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg')
    expect(sniffFormat(bytes([0x89], 'PNG', [13, 10, 26, 10]))).toBe('png')
    expect(sniffFormat(bytes('GIF89a'))).toBe('gif')
    expect(sniffFormat(bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8 '))).toBe('webp')
    expect(sniffFormat(bytes('hello world, not an image'))).toBeUndefined()
  })

  it('tells AVIF from HEIC even though both list mif1', () => {
    expect(sniffFormat(ftyp('avif', 'mif1', 'miaf'))).toBe('avif')
    expect(sniffFormat(ftyp('mif1', 'avif', 'miaf'))).toBe('avif')
    expect(sniffFormat(ftyp('heic', 'mif1', 'heic'))).toBe('heic')
    expect(sniffFormat(ftyp('mif1', 'heic'))).toBe('heic')
    expect(sniffFormat(ftyp('isom', 'mp41'))).toBeUndefined()
  })
})

describe('isAnimated', () => {
  /** A minimal GIF: header, 2-colour table, then `frames` 1×1 images. */
  const gif = (frames: number) => {
    const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x4c, 0x01, 0]
    const control = [0x21, 0xf9, 4, 0, 10, 0, 0, 0]
    return bytes(
      'GIF89a',
      [1, 0, 1, 0, 0x80, 0, 0],
      [0, 0, 0, 255, 255, 255],
      ...Array.from({ length: frames }, () => [...control, ...frame]),
      [0x3b],
    )
  }

  it('counts GIF frames', () => {
    expect(gifFrameCount(gif(1))).toBe(1)
    expect(gifFrameCount(gif(3))).toBe(2) // stops counting after two
    expect(isAnimated(gif(1), 'gif')).toBe(false)
    expect(isAnimated(gif(2), 'gif')).toBe(true)
  })

  it('reads the WebP animation flag', () => {
    const vp8x = (flags: number) =>
      bytes('RIFF', [0, 0, 0, 0], 'WEBP', 'VP8X', [10, 0, 0, 0], [flags, 0, 0, 0])
    expect(isAnimated(vp8x(0x02), 'webp')).toBe(true)
    expect(isAnimated(vp8x(0x10), 'webp')).toBe(false)
  })

  it('finds an APNG acTL chunk before the image data', () => {
    const chunk = (type: string, length: number) =>
      bytes([0, 0, 0, length], type, new Array(length + 4).fill(0))
    const png = (...chunks: Uint8Array[]) =>
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, ...chunks.flatMap((c) => [...c])])
    expect(isAnimated(png(chunk('IHDR', 13), chunk('acTL', 8), chunk('IDAT', 2)), 'png')).toBe(true)
    expect(isAnimated(png(chunk('IHDR', 13), chunk('IDAT', 2), chunk('acTL', 8)), 'png')).toBe(
      false,
    )
  })

  it('reads sequence brands', () => {
    expect(isAnimated(ftyp('avis', 'avif', 'msf1'), 'avif')).toBe(true)
    expect(isAnimated(ftyp('avif', 'mif1'), 'avif')).toBe(false)
    expect(isAnimated(ftyp('msf1', 'hevc'), 'heic')).toBe(true)
    expect(isAnimated(ftyp('heic', 'mif1'), 'heic')).toBe(false)
  })
})

describe('outputFileName', () => {
  it('uses the chosen extension for JPEG and HEIC', () => {
    expect(outputFileName('IMG_0001.HEIC', options({ format: 'jpeg' }))).toBe('IMG_0001.jpg')
    expect(outputFileName('a.png', options({ format: 'jpeg', jpegExtension: 'jpeg' }))).toBe(
      'a.jpeg',
    )
    expect(outputFileName('a.png', options({ format: 'heic' }))).toBe('a.heic')
    expect(outputFileName('a.png', options({ format: 'heic', heicExtension: 'heif' }))).toBe(
      'a.heif',
    )
    expect(outputFileName('my.photo.jpg', options({ format: 'avif' }))).toBe('my.photo.avif')
    expect(outputFileName('noext', options({ format: 'png' }))).toBe('noext.png')
  })
})

describe('fitSize', () => {
  it('caps the longest side and keeps the ratio', () => {
    expect(fitSize(4032, 3024, 1920)).toEqual({ width: 1920, height: 1440 })
    expect(fitSize(3024, 4032, 1280)).toEqual({ width: 960, height: 1280 })
  })

  it('never upscales', () => {
    expect(fitSize(800, 600, 1920)).toEqual({ width: 800, height: 600 })
    expect(fitSize(4032, 3024, 'original')).toEqual({ width: 4032, height: 3024 })
  })

  it('keeps at least one pixel', () => {
    expect(fitSize(10000, 1, 1280)).toEqual({ width: 1280, height: 1 })
  })
})

describe('sameOutput', () => {
  it('ignores settings the format does not use', () => {
    expect(
      sameOutput(options({ format: 'png' }), options({ format: 'png', quality: 'high' })),
    ).toBe(true)
    expect(
      sameOutput(options({ format: 'png' }), options({ format: 'png', background: 'black' })),
    ).toBe(true)
    expect(
      sameOutput(options({ format: 'webp' }), options({ format: 'webp', jpegExtension: 'jpeg' })),
    ).toBe(true)
  })

  it('notices settings that change the file', () => {
    expect(
      sameOutput(options({ format: 'jpeg' }), options({ format: 'jpeg', quality: 'high' })),
    ).toBe(false)
    expect(
      sameOutput(options({ format: 'jpeg' }), options({ format: 'jpeg', background: 'black' })),
    ).toBe(false)
    expect(
      sameOutput(options({ format: 'heic' }), options({ format: 'heic', heicExtension: 'heif' })),
    ).toBe(false)
    expect(sameOutput(options({ maxSize: 1920 }), options())).toBe(false)
    expect(sameOutput(options({ format: 'webp' }), options({ format: 'avif' }))).toBe(false)
  })
})

describe('HEIC encoding', () => {
  it('pads odd sizes to even', () => {
    expect(codedSize(641, 481)).toEqual({ width: 642, height: 482 })
    expect(codedSize(640, 480)).toEqual({ width: 640, height: 480 })
  })

  it('builds the ffmpeg arguments', () => {
    const args = heicEncodeArgs('in.rgba', 'out.hevc', 641, 481, 'high')
    expect(args).toContain('641x481')
    expect(args[args.indexOf('-c:v') + 1]).toBe('libx265')
    expect(args[args.indexOf('-crf') + 1]).toBe('18')
    expect(args[args.indexOf('-f', args.indexOf('-x265-params')) + 1]).toBe('hevc')
    expect(args.at(-1)).toBe('out.hevc')
  })
})
