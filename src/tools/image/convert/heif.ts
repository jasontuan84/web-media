/**
 * Packs one HEVC still picture into a HEIF file (.heic / .heif).
 *
 * ffmpeg.wasm can encode HEVC with libx265, but its ffmpeg has no HEIF muxer,
 * so the container is written here: ftyp, then a meta box that describes one
 * 'hvc1' image item (hvcC, size, colour, crop), then the slice data in mdat.
 * Layout per ISO/IEC 23008-12 (HEIF) and ISO/IEC 14496-15 (hvcC).
 *
 * Pure byte logic, no WASM, so it is unit-tested.
 */

const NAL_VPS = 32
const NAL_SPS = 33
const NAL_PPS = 34

/** Splits an Annex B byte stream (00 00 01 start codes) into NAL units. */
export function splitAnnexB(stream: Uint8Array): Uint8Array[] {
  const starts: { at: number; size: number }[] = []
  for (let i = 0; i + 2 < stream.length; i++) {
    if (stream[i] !== 0 || stream[i + 1] !== 0) continue
    if (stream[i + 2] === 1) {
      starts.push({ at: i, size: 3 })
      i += 2
    } else if (stream[i + 2] === 0 && stream[i + 3] === 1) {
      starts.push({ at: i, size: 4 })
      i += 3
    }
  }
  return starts
    .map((start, n) => {
      let end = n + 1 < starts.length ? starts[n + 1].at : stream.length
      // A zero before the next start code is trailing padding, not payload.
      while (end > start.at + start.size && stream[end - 1] === 0) end--
      return stream.subarray(start.at + start.size, end)
    })
    .filter((nal) => nal.length > 2)
}

export const nalType = (nal: Uint8Array) => (nal[0] >> 1) & 0x3f

/** Drops the emulation prevention bytes (00 00 03 → 00 00) to get the RBSP. */
function unescapeRbsp(nal: Uint8Array): Uint8Array {
  const out: number[] = []
  let zeros = 0
  for (const byte of nal) {
    if (zeros >= 2 && byte === 3) {
      zeros = 0
      continue
    }
    zeros = byte === 0 ? zeros + 1 : 0
    out.push(byte)
  }
  return Uint8Array.from(out)
}

export interface HevcProfile {
  /** profile_space (2 bits), tier (1), profile_idc (5) as one byte. */
  profileByte: number
  compatibility: Uint8Array
  constraints: Uint8Array
  level: number
}

/** Reads general_profile_tier_level from the start of an SPS. */
export function readProfile(sps: Uint8Array): HevcProfile {
  // 2-byte NAL header, then vps_id(4) max_sub_layers(3) nesting(1), then the PTL.
  const rbsp = unescapeRbsp(sps.subarray(2))
  if (rbsp.length < 13) throw new Error('SPS too short')
  return {
    profileByte: rbsp[1],
    compatibility: rbsp.slice(2, 6),
    constraints: rbsp.slice(6, 12),
    level: rbsp[12],
  }
}

export interface HevcStill {
  vps: Uint8Array
  sps: Uint8Array
  pps: Uint8Array
  /** Slice NAL units of the picture, in order. */
  slices: Uint8Array[]
}

/** Sorts an encoder's output into parameter sets and picture slices. */
export function parseHevcStill(stream: Uint8Array): HevcStill {
  let vps: Uint8Array | undefined
  let sps: Uint8Array | undefined
  let pps: Uint8Array | undefined
  const slices: Uint8Array[] = []
  for (const nal of splitAnnexB(stream)) {
    const type = nalType(nal)
    if (type === NAL_VPS) vps ??= nal
    else if (type === NAL_SPS) sps ??= nal
    else if (type === NAL_PPS) pps ??= nal
    else if (type < 32) slices.push(nal) // VCL units; SEI, AUD and the rest are dropped
  }
  if (!vps || !sps || !pps || slices.length === 0) {
    throw new Error('The HEVC stream has no complete picture')
  }
  return { vps, sps, pps, slices }
}

class Writer {
  private bytes: number[] = []
  get length() {
    return this.bytes.length
  }
  u8(value: number) {
    this.bytes.push(value & 0xff)
    return this
  }
  u16(value: number) {
    return this.u8(value >> 8).u8(value)
  }
  u32(value: number) {
    return this.u16(value >>> 16).u16(value)
  }
  i32(value: number) {
    return this.u32(value >>> 0)
  }
  data(values: ArrayLike<number>) {
    for (let i = 0; i < values.length; i++) this.bytes.push(values[i])
    return this
  }
  text(value: string) {
    for (const char of value) this.u8(char.charCodeAt(0))
    return this
  }
  done() {
    return Uint8Array.from(this.bytes)
  }
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const box = (type: string, ...parts: Uint8Array[]) => {
  const size = 8 + parts.reduce((sum, part) => sum + part.length, 0)
  return concat([new Writer().u32(size).text(type).done(), ...parts])
}

const fullBox = (type: string, version: number, flags: number, ...parts: Uint8Array[]) =>
  box(
    type,
    new Writer()
      .u8(version)
      .u8(flags >> 16)
      .u16(flags)
      .done(),
    ...parts,
  )

const bytes = (fill: (w: Writer) => void) => {
  const w = new Writer()
  fill(w)
  return w.done()
}

/** HEVCDecoderConfigurationRecord for 8-bit 4:2:0, one temporal layer. */
export function hvcC(still: HevcStill): Uint8Array {
  const profile = readProfile(still.sps)
  return box(
    'hvcC',
    bytes((w) => {
      w.u8(1) // configurationVersion
        .u8(profile.profileByte)
        .data(profile.compatibility)
        .data(profile.constraints)
        .u8(profile.level)
        .u16(0xf000) // min_spatial_segmentation_idc = 0
        .u8(0xfc) // parallelismType = 0
        .u8(0xfc | 1) // chroma_format_idc = 1 (4:2:0)
        .u8(0xf8) // bit_depth_luma_minus8 = 0
        .u8(0xf8) // bit_depth_chroma_minus8 = 0
        .u16(0) // avgFrameRate
        .u8(0x0f) // 1 temporal layer, temporal id nested, 4-byte NAL lengths
        .u8(3)
      for (const [type, nal] of [
        [NAL_VPS, still.vps],
        [NAL_SPS, still.sps],
        [NAL_PPS, still.pps],
      ] as const) {
        w.u8(0x80 | type) // array_completeness = 1
          .u16(1)
          .u16(nal.length)
          .data(nal)
      }
    }),
  )
}

export interface HeifOptions {
  /** Size of the coded picture (even numbers for 4:2:0). */
  codedWidth: number
  codedHeight: number
  /** Size to show; smaller than the coded size when the encoder needed padding. */
  width: number
  height: number
  /** 'heic' for .heic files, 'mif1' for .heif: the same bytes otherwise. */
  brand: 'heic' | 'mif1'
}

/**
 * Builds the HEIF file. Colour is declared as sRGB (BT.709 primaries, sRGB
 * transfer) with BT.601 full-range YUV, matching the encoder arguments in
 * formats.ts and what iPhones write.
 */
export function muxHeif(still: HevcStill, options: HeifOptions): Uint8Array {
  const { codedWidth, codedHeight, width, height, brand } = options
  const ITEM = 1

  const ftyp = box(
    'ftyp',
    bytes((w) => w.text(brand).u32(0).text('mif1').text('heic')),
  )
  const hdlr = fullBox(
    'hdlr',
    0,
    0,
    bytes((w) => w.u32(0).text('pict').u32(0).u32(0).u32(0).u8(0)),
  )
  const pitm = fullBox(
    'pitm',
    0,
    0,
    bytes((w) => w.u16(ITEM)),
  )
  const iinf = fullBox(
    'iinf',
    0,
    0,
    bytes((w) => w.u16(1)),
    fullBox(
      'infe',
      2,
      0,
      bytes((w) => w.u16(ITEM).u16(0).text('hvc1').u8(0)),
    ),
  )

  // Properties, referenced from ipma by 1-based index.
  const properties: { data: Uint8Array; essential: boolean }[] = [
    { data: hvcC(still), essential: true },
    {
      data: fullBox(
        'ispe',
        0,
        0,
        bytes((w) => w.u32(codedWidth).u32(codedHeight)),
      ),
      essential: false,
    },
    {
      data: box(
        'colr',
        bytes((w) => w.text('nclx').u16(1).u16(13).u16(6).u8(0x80)),
      ),
      essential: false,
    },
    {
      data: fullBox(
        'pixi',
        0,
        0,
        bytes((w) => w.u8(3).u8(8).u8(8).u8(8)),
      ),
      essential: false,
    },
  ]
  if (width !== codedWidth || height !== codedHeight) {
    // Clean aperture: keep the top-left width×height. Offsets are from the centre.
    properties.push({
      data: box(
        'clap',
        bytes((w) =>
          w
            .u32(width)
            .u32(1)
            .u32(height)
            .u32(1)
            .i32(width - codedWidth)
            .u32(2)
            .i32(height - codedHeight)
            .u32(2),
        ),
      ),
      essential: true,
    })
  }
  const iprp = box(
    'iprp',
    box('ipco', ...properties.map((p) => p.data)),
    fullBox(
      'ipma',
      0,
      0,
      bytes((w) => {
        w.u32(1).u16(ITEM).u8(properties.length)
        properties.forEach((p, i) => {
          w.u8((p.essential ? 0x80 : 0) | (i + 1))
        })
      }),
    ),
  )

  const payload = concat(
    still.slices.flatMap((slice) => [new Writer().u32(slice.length).done(), slice]),
  )

  // iloc points into mdat, so its offset depends on the size of everything before.
  const iloc = (offset: number) =>
    fullBox(
      'iloc',
      0,
      0,
      bytes((w) =>
        w
          .u8(0x44) // offset_size 4, length_size 4
          .u8(0x00) // base_offset_size 0
          .u16(1)
          .u16(ITEM)
          .u16(0) // data_reference_index
          .u16(1) // extent_count
          .u32(offset)
          .u32(payload.length),
      ),
    )
  const meta = (offset: number) => fullBox('meta', 0, 0, hdlr, pitm, iloc(offset), iinf, iprp)
  const offset = ftyp.length + meta(0).length + 8
  return concat([ftyp, meta(offset), box('mdat', payload)])
}
