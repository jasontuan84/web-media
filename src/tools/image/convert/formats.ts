/**
 * Pure logic for the image converter: the formats, how a file is recognised
 * from its first bytes, the options and what they mean for each encoder, and
 * the ffmpeg arguments for HEIC. No React, no WASM, so it is unit-tested.
 */

export type ImageFormat = 'jpeg' | 'png' | 'gif' | 'webp' | 'avif' | 'heic'

export interface FormatInfo {
  id: ImageFormat
  label: string
  /** Short trade-off shown under the label. */
  hint: string
  /** File extensions, the default first. */
  extensions: string[]
  mimeTypes: string[]
  /** Keeps transparency. */
  alpha: boolean
  /** Has a quality setting. */
  lossy: boolean
}

export const formats: Record<ImageFormat, FormatInfo> = {
  jpeg: {
    id: 'jpeg',
    label: 'JPEG',
    hint: 'Photos, opens anywhere',
    extensions: ['jpg', 'jpeg', 'jpe', 'jfif'],
    mimeTypes: ['image/jpeg', 'image/pjpeg'],
    alpha: false,
    lossy: true,
  },
  png: {
    id: 'png',
    label: 'PNG',
    hint: 'Lossless, transparent',
    extensions: ['png', 'apng'],
    mimeTypes: ['image/png', 'image/apng'],
    alpha: true,
    lossy: false,
  },
  gif: {
    id: 'gif',
    label: 'GIF',
    hint: '256 colors, old apps',
    extensions: ['gif'],
    mimeTypes: ['image/gif'],
    alpha: true,
    lossy: false,
  },
  webp: {
    id: 'webp',
    label: 'WebP',
    hint: 'Small, for the web',
    extensions: ['webp'],
    mimeTypes: ['image/webp'],
    alpha: true,
    lossy: true,
  },
  avif: {
    id: 'avif',
    label: 'AVIF',
    hint: 'Smallest, modern',
    extensions: ['avif'],
    mimeTypes: ['image/avif'],
    alpha: true,
    lossy: true,
  },
  heic: {
    id: 'heic',
    label: 'HEIC',
    hint: 'iPhone, Mac',
    extensions: ['heic', 'heif', 'hif'],
    mimeTypes: ['image/heic', 'image/heif', 'image/heic-sequence', 'image/heif-sequence'],
    alpha: false,
    lossy: true,
  },
}

export const formatOrder: ImageFormat[] = ['jpeg', 'png', 'webp', 'avif', 'heic', 'gif']

/** For file inputs: every extension and MIME type above. */
export const acceptAttribute = formatOrder
  .flatMap((id) => [...formats[id].extensions.map((ext) => `.${ext}`), ...formats[id].mimeTypes])
  .join(',')

export const acceptedMimeTypes = formatOrder.flatMap((id) => formats[id].mimeTypes)

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? ''

/** Guesses the format from the name and MIME type, for files not read yet. */
export function detectFormat(file: { name: string; type: string }): ImageFormat | undefined {
  const ext = extensionOf(file.name)
  return (
    formatOrder.find((id) => formats[id].mimeTypes.includes(file.type)) ??
    formatOrder.find((id) => formats[id].extensions.includes(ext))
  )
}

const ascii = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length))

/** The major and compatible brands of an ISO BMFF file (HEIF, AVIF). */
function brands(bytes: Uint8Array): string[] {
  if (bytes.length < 16 || ascii(bytes, 4, 4) !== 'ftyp') return []
  const size = Math.min(
    ((bytes[0] << 24) | (bytes[1] << 16) | (bytes[2] << 8) | bytes[3]) >>> 0,
    bytes.length,
  )
  const list = [ascii(bytes, 8, 4)]
  for (let at = 16; at + 4 <= size; at += 4) list.push(ascii(bytes, at, 4))
  return list
}

const heifBrands = ['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'hevm', 'hevs', 'mif1', 'msf1']

/** Recognises a format from the first bytes of a file (64 are enough). */
export function sniffFormat(bytes: Uint8Array): ImageFormat | undefined {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg'
  if (ascii(bytes, 0, 8) === '\x89PNG\r\n\x1a\n') return 'png'
  if (ascii(bytes, 0, 4) === 'GIF8') return 'gif'
  if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp'
  const list = brands(bytes)
  // AVIF files also list mif1, so look for AVIF first.
  if (list.some((b) => b === 'avif' || b === 'avis')) return 'avif'
  if (list.some((b) => heifBrands.includes(b))) return 'heic'
  return undefined
}

/**
 * True for files with more than one frame: animated GIF, WebP, PNG (APNG),
 * AVIF sequences and HEIF sequences. Only the first frame is converted.
 */
export function isAnimated(bytes: Uint8Array, format: ImageFormat): boolean {
  switch (format) {
    case 'gif':
      return gifFrameCount(bytes) > 1
    case 'webp':
      // VP8X header with the animation flag.
      return ascii(bytes, 12, 4) === 'VP8X' && (bytes[20] & 0x02) !== 0
    case 'png':
      return pngHasChunk(bytes, 'acTL')
    case 'avif':
      return brands(bytes).includes('avis')
    case 'heic':
      return brands(bytes).some((b) => b === 'msf1' || b === 'hevs' || b === 'heis')
    default:
      return false
  }
}

/** Counts image descriptors by walking the GIF blocks; stops early after two. */
export function gifFrameCount(bytes: Uint8Array): number {
  if (bytes.length < 13) return 0
  let at = 13
  // Global colour table.
  if (bytes[10] & 0x80) at += 3 * 2 ** ((bytes[10] & 0x07) + 1)
  let frames = 0
  const skipSubBlocks = () => {
    while (at < bytes.length && bytes[at] !== 0) at += bytes[at] + 1
    at++
  }
  while (at < bytes.length && frames < 2) {
    const block = bytes[at]
    if (block === 0x3b) break // trailer
    if (block === 0x21) {
      at += 2 // extension introducer and label
      skipSubBlocks()
    } else if (block === 0x2c) {
      frames++
      const packed = bytes[at + 9]
      at += 10
      if (packed & 0x80) at += 3 * 2 ** ((packed & 0x07) + 1) // local colour table
      at++ // LZW minimum code size
      skipSubBlocks()
    } else {
      break // damaged
    }
  }
  return frames
}

/** Looks for a chunk before the image data starts. */
function pngHasChunk(bytes: Uint8Array, type: string): boolean {
  let at = 8
  while (at + 8 <= bytes.length) {
    const length =
      ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0
    const name = ascii(bytes, at + 4, 4)
    if (name === type) return true
    if (name === 'IDAT' || name === 'IEND') return false
    at += length + 12 // length, type, data, CRC
  }
  return false
}

export type Quality = 'small' | 'standard' | 'high'
export type MaxSize = 'original' | 3840 | 2560 | 1920 | 1280
export type Background = 'white' | 'black'

export interface ConvertOptions {
  format: ImageFormat
  /** Extension for JPEG files. */
  jpegExtension: 'jpg' | 'jpeg'
  /** Extension for HEIC files: .heif is the same format under its generic name. */
  heicExtension: 'heic' | 'heif'
  quality: Quality
  /** Longest side in pixels; never upscales. */
  maxSize: MaxSize
  /** Fills transparent areas for formats without transparency. */
  background: Background
}

export const defaultOptions: ConvertOptions = {
  format: 'webp',
  jpegExtension: 'jpg',
  heicExtension: 'heic',
  quality: 'standard',
  maxSize: 'original',
  background: 'white',
}

/** Encoder settings per quality step. */
export const qualityTable: Record<
  Quality,
  { jpeg: number; webp: number; avif: number; heicCrf: number }
> = {
  small: { jpeg: 0.7, webp: 0.7, avif: 50, heicCrf: 30 },
  standard: { jpeg: 0.85, webp: 0.82, avif: 65, heicCrf: 24 },
  high: { jpeg: 0.94, webp: 0.92, avif: 80, heicCrf: 18 },
}

export const backgroundColor: Record<Background, string> = {
  white: '#ffffff',
  black: '#000000',
}

export function extensionFor(options: ConvertOptions): string {
  if (options.format === 'jpeg') return options.jpegExtension
  if (options.format === 'heic') return options.heicExtension
  return formats[options.format].extensions[0]
}

export function outputFileName(inputName: string, options: ConvertOptions): string {
  const base = inputName.replace(/\.[^./\\]+$/, '') || 'image'
  return `${base}.${extensionFor(options)}`
}

/** Output size: the longest side capped at maxSize, aspect ratio kept, never larger. */
export function fitSize(
  width: number,
  height: number,
  maxSize: MaxSize,
): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (maxSize === 'original' || longest <= maxSize) return { width, height }
  const scale = maxSize / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/** True when both option sets give the same file, ignoring settings the format does not use. */
export function sameOutput(a: ConvertOptions, b: ConvertOptions): boolean {
  if (a.format !== b.format || a.maxSize !== b.maxSize) return false
  if (extensionFor(a) !== extensionFor(b)) return false
  if (formats[a.format].lossy && a.quality !== b.quality) return false
  if (!formats[a.format].alpha && a.background !== b.background) return false
  return true
}

/** HEVC with 4:2:0 chroma needs even sizes: the encoder pads, the HEIF crops back. */
export const codedSize = (width: number, height: number) => ({
  width: width + (width % 2),
  height: height + (height % 2),
})

/**
 * ffmpeg arguments that turn raw RGBA pixels into one HEVC picture. Colour is
 * converted to BT.601 full-range YUV and tagged as sRGB, which heif.ts declares
 * again in the container.
 */
export function heicEncodeArgs(
  input: string,
  output: string,
  width: number,
  height: number,
  quality: Quality,
): string[] {
  return [
    '-hide_banner',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-s',
    `${width}x${height}`,
    '-i',
    input,
    '-vf',
    'pad=ceil(iw/2)*2:ceil(ih/2)*2,scale=out_color_matrix=bt601:out_range=full,format=yuv420p',
    '-frames:v',
    '1',
    '-c:v',
    'libx265',
    '-preset',
    'fast',
    '-crf',
    String(qualityTable[quality].heicCrf),
    '-x265-params',
    'log-level=error:info=0:keyint=1:pools=2:frame-threads=1:lookahead-slices=0:colorprim=bt709:transfer=iec61966-2-1:colormatrix=smpte170m:range=full',
    '-f',
    'hevc',
    '-y',
    output,
  ]
}
