#!/usr/bin/env node
/**
 * Cuts the pose and expression sheets (kept outside the repo; pass their folder,
 * by default docs/Character Reference Sheets) into
 * one image per pose or expression, for Character Create's pickers:
 *
 *   public/character-refs/<female|male>/<pose|expression>/<set>-<nn>.webp   (768 px, sent to the model)
 *   public/character-refs/<female|male>/<pose|expression>/<set>-<nn>.thumb.webp (240 px, the picker)
 *   src/tools/image/ai/character/refs.json  (the list the app reads)
 *
 * With --words, only the labels and descriptions in refs.json are rewritten
 * from character-ref-sets.mjs: no sheets needed, the images stay as they are.
 * With --set <gender>/<kind>/<id>, only that sheet is cut and its entry put
 * into refs.json at its place in SETS; the other entries and images stay.
 *
 * A set is one sheet (file) or several (files), its cells numbered on from one
 * sheet to the next: Fashion has five sheets, 75 poses.
 *
 * Each sheet is a 5 × 3 grid of numbered cells on white gutters; the gutters
 * are found from the pixels, so outer margins may differ from sheet to sheet.
 * The cell number in the top-left corner is painted over with the backdrop,
 * so the model never sees text. Pure Node: PNG is read with zlib and WebP is
 * written with @jsquash/webp (WebAssembly), no native image library.
 *
 * Run after changing the sheets: `node scripts/slice-character-sheets.mjs`.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateSync } from 'node:zlib'
import encodeWebp, { init as initWebp } from '@jsquash/webp/encode.js'
import { SETS } from './character-ref-sets.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const wordsOnly = args.includes('--words')
const setAt = args.indexOf('--set')
const onlySet = setAt >= 0 ? args[setAt + 1] : undefined
const sheets =
  args.find((a, i) => !a.startsWith('--') && i !== setAt + 1) ??
  join(root, 'docs', 'Character Reference Sheets')
const manifestPath = join(root, 'src/tools/image/ai/character/refs.json')
const out = join(root, 'public', 'character-refs')

const COLS = 5
const ROWS = 3
const REF_SIDE = 768
const THUMB_SIDE = 240

/** A set's sheets, in the order of its cells. */
const filesOf = (set) => set.files ?? [set.file]

/** A set needs a label and a detail for each cell of its sheets, and a seat where it gives them. */
function checkWords(set) {
  const cells = COLS * ROWS * filesOf(set).length
  for (const list of ['labels', 'details', 'seats'])
    if (set[list] ? set[list].length !== cells : list !== 'seats')
      throw new Error(`${filesOf(set)[0]}: ${set[list]?.length ?? 0} ${list}, not ${cells}`)
}

/** An 8-bit RGB or RGBA PNG, non-interlaced, as RGBA pixels. */
function readPng(path) {
  const buf = readFileSync(path)
  let pos = 8
  let width = 0
  let height = 0
  let channels = 0
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      const depth = data[8]
      const color = data[9]
      if (depth !== 8 || (color !== 2 && color !== 6) || data[12] !== 0)
        throw new Error(`${path}: only 8-bit RGB/RGBA non-interlaced PNG`)
      channels = color === 2 ? 3 : 4
    } else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    pos += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const px = new Uint8ClampedArray(width * height * 4)
  let prev = new Uint8Array(stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const cur = new Uint8Array(stride)
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? cur[x - channels] : 0
      const b = prev[x]
      const c = x >= channels ? prev[x - channels] : 0
      let v = line[x]
      if (filter === 1) v += a
      else if (filter === 2) v += b
      else if (filter === 3) v += (a + b) >> 1
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      cur[x] = v & 255
    }
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4
      px[o] = cur[x * channels]
      px[o + 1] = cur[x * channels + 1]
      px[o + 2] = cur[x * channels + 2]
      px[o + 3] = channels === 4 ? cur[x * channels + 3] : 255
    }
    prev = cur
  }
  return { width, height, data: px }
}

const isWhite = (d, o) => d[o] > 235 && d[o + 1] > 235 && d[o + 2] > 235

/**
 * The cells' spans along one axis: runs of lines that are not (almost) all
 * white, the gutters and margins between them. The `count` longest runs win.
 */
function spans(img, axis, count) {
  const { width, height, data } = img
  const n = axis === 'x' ? width : height
  const m = axis === 'x' ? height : width
  const content = []
  for (let i = 0; i < n; i++) {
    let white = 0
    for (let j = 0; j < m; j += 4) {
      const o = axis === 'x' ? (j * width + i) * 4 : (i * width + j) * 4
      if (isWhite(data, o)) white++
    }
    content.push(white / Math.ceil(m / 4) < 0.9)
  }
  const runs = []
  let start = -1
  for (let i = 0; i <= n; i++) {
    if (i < n && content[i]) {
      if (start < 0) start = i
    } else if (start >= 0) {
      runs.push([start, i])
      start = -1
    }
  }
  const best = runs
    .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
    .slice(0, count)
    .sort((a, b) => a[0] - b[0])
  if (best.length !== count) throw new Error(`found ${best.length} ${axis} cells, not ${count}`)
  return best
}

function crop(img, x0, y0, w, h) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    const from = ((y0 + y) * img.width + x0) * 4
    data.set(img.data.subarray(from, from + w * 4), y * w * 4)
  }
  return { width: w, height: h, data }
}

/**
 * The corner box that holds the cell number, as a share of the cell. The
 * expression sheets print bigger, bolder numbers than the pose sheets; the
 * pose box stays small because raised hands and feet reach the top corner.
 * A set may give its own (numberBox), where its figures come closer still or
 * its numbers are bigger, and a wider one for two-digit numbers (numberBoxWide);
 * numberBoxAt gives one cell's own box, by cell number; firstNumber is the
 * number on its first cell, 16 on a second sheet.
 */
const NUMBER_BOX = { pose: [0.15, 0.12], expression: [0.25, 0.2] }

/** The mean colour of a short run of pixels on one line. */
function meanOf(cell, y, x0, x1) {
  const sum = [0, 0, 0]
  for (let x = x0; x < x1; x++)
    for (let c = 0; c < 3; c++) sum[c] += cell.data[(y * cell.width + x) * 4 + c]
  return sum.map((s) => s / (x1 - x0))
}

/** The median colour of a short run of pixels on one line: a few figure pixels do not move it. */
function medianOf(cell, y, x0, x1) {
  return [0, 1, 2].map((c) => {
    const v = []
    for (let x = x0; x < x1; x++) v.push(cell.data[(y * cell.width + x) * 4 + c])
    return v.sort((a, b) => a - b)[v.length >> 1]
  })
}

/**
 * Paints over the cell number: each line of the corner box blends from the
 * backdrop at the cell's left edge to the backdrop just right of the box, so
 * a vignette or gradient carries on; where a figure is just right of the box,
 * the line takes the backdrop of the last line above it that was clear. Returns how much the right-hand
 * samples vary, which is high when a figure reaches into them.
 */
function eraseNumber(cell, box) {
  const { width, data } = cell
  const boxW = Math.round(width * box[0])
  const boxH = Math.round(cell.height * box[1])
  const rights = []
  let lastRight
  for (let y = 0; y < boxH; y++) {
    const left = meanOf(cell, y, 1, 6)
    let right = medianOf(cell, y, boxW, boxW + 7)
    rights.push(right[0])
    // A figure under the right-hand samples: the backdrop of the line above, no streak of it.
    if (right.some((v, c) => Math.abs(v - left[c]) > 40)) right = lastRight ?? left
    else lastRight = right
    for (let x = 0; x < boxW; x++) {
      const t = x / boxW
      const o = (y * width + x) * 4
      for (let c = 0; c < 3; c++) data[o + c] = left[c] + (right[c] - left[c]) * t
    }
  }
  return Math.max(...rights) - Math.min(...rights)
}

/** Area-average downscale to a longest side (never up). */
function resize(img, side) {
  const scale = Math.min(1, side / Math.max(img.width, img.height))
  const w = Math.max(1, Math.round(img.width * scale))
  const h = Math.max(1, Math.round(img.height * scale))
  const data = new Uint8ClampedArray(w * h * 4)
  const fx = img.width / w
  const fy = img.height / h
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * fy)
    const y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy))
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx)
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx))
      const sum = [0, 0, 0]
      let n = 0
      for (let yy = y0; yy < y1; yy++)
        for (let xx = x0; xx < x1; xx++) {
          const o = (yy * img.width + xx) * 4
          sum[0] += img.data[o]
          sum[1] += img.data[o + 1]
          sum[2] += img.data[o + 2]
          n++
        }
      const o = (y * w + x) * 4
      data[o] = sum[0] / n
      data[o + 1] = sum[1] / n
      data[o + 2] = sum[2] / n
      data[o + 3] = 255
    }
  }
  return { width: w, height: h, data }
}

/** Rewrites the labels and descriptions of refs.json, keeping its sets and image sizes. */
function updateWords() {
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  for (const set of SETS) {
    checkWords(set)
    const entry = manifest[set.gender][set.kind].find((e) => e.id === set.id)
    if (!entry) throw new Error(`${set.gender}/${set.kind}/${set.id} is not in refs.json: slice it`)
    entry.label = set.label
    entry.items = set.labels
    entry.details = set.details
    if (set.seats) entry.seats = set.seats
    else delete entry.seats
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log('refs.json: labels and descriptions updated')
}

async function main() {
  if (wordsOnly) return updateWords()
  // init() picks the SIMD build where WebAssembly SIMD works, as it does in Node.
  const wasm = await WebAssembly.compile(
    readFileSync(join(root, 'node_modules/@jsquash/webp/codec/enc/webp_enc_simd.wasm')),
  )
  await initWebp(wasm)
  const key = (set) => `${set.gender}/${set.kind}/${set.id}`
  if (onlySet && !SETS.some((set) => key(set) === onlySet))
    throw new Error(`${onlySet} is not in character-ref-sets.mjs`)
  const manifest = onlySet
    ? JSON.parse(readFileSync(manifestPath, 'utf8'))
    : { female: { pose: [], expression: [] }, male: { pose: [], expression: [] } }
  let bytes = 0
  for (const set of SETS) {
    if (onlySet && key(set) !== onlySet) continue
    checkWords(set)
    const dir = join(out, set.gender, set.kind)
    mkdirSync(dir, { recursive: true })
    const items = []
    let size = [0, 0]
    let n = 0
    for (const file of filesOf(set)) {
      const img = readPng(join(sheets, file))
      const xs = spans(img, 'x', COLS)
      const ys = spans(img, 'y', ROWS)
      for (const [y0, y1] of ys)
        for (const [x0, x1] of xs) {
          n++
          // A few pixels in from the edge: no white gutter line in the crop.
          const cell = crop(img, x0 + 3, y0 + 3, x1 - x0 - 6, y1 - y0 - 6)
          // The number printed on the cell: a second sheet goes on from 16, in one set or the next.
          const printed = (set.firstNumber ?? 1) + n - 1
          const box = set.numberBox ?? NUMBER_BOX[set.kind]
          const spread = eraseNumber(
            cell,
            set.numberBoxAt?.[n] ?? (printed >= 10 ? (set.numberBoxWide ?? box) : box),
          )
          const name = `${set.id}-${String(n).padStart(2, '0')}`
          if (spread > 40)
            console.warn(`  check ${set.gender}/${set.kind}/${name}: figure near the number`)
          const big = resize(cell, REF_SIDE)
          size = [big.width, big.height]
          const ref = Buffer.from(await encodeWebp(big, { quality: 82 }))
          const thumb = Buffer.from(await encodeWebp(resize(cell, THUMB_SIDE), { quality: 75 }))
          writeFileSync(join(dir, `${name}.webp`), ref)
          writeFileSync(join(dir, `${name}.thumb.webp`), thumb)
          bytes += ref.length + thumb.length
          items.push(set.labels[n - 1])
        }
    }
    const entry = {
      id: set.id,
      label: set.label,
      ...(set.seat ? { seat: set.seat } : {}),
      ...(set.seats ? { seats: set.seats } : {}),
      size,
      items,
      details: set.details,
    }
    const list = manifest[set.gender][set.kind]
    if (onlySet) {
      // In SETS order: the sets of this list that come before it and are already there.
      const order = SETS.filter((s) => s.gender === set.gender && s.kind === set.kind).map(
        (s) => s.id,
      )
      const rest = list.filter((e) => e.id !== set.id)
      const at = rest.filter((e) => order.indexOf(e.id) < order.indexOf(set.id)).length
      list.splice(0, list.length, ...rest.slice(0, at), entry, ...rest.slice(at))
    } else list.push(entry)
    console.log(`${set.gender}/${set.kind}/${set.id}: ${items.length} cells`)
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`${(bytes / 1024 / 1024).toFixed(1)} MB written to public/character-refs`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
