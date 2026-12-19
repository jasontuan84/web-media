/**
 * Keep the template's own pixels: after an outfit swap, the result is laid
 * over the template only where clothes are (the template's old clothes and
 * the result's new ones, plus arms, as the hands move with the sleeves).
 * Face, hair, skin, background and light stay the template's, at its full
 * resolution. Labels come from a human parsing model (SegFormer, ATR
 * classes); everything here is plain arrays so it can be tested.
 */

/** ATR classes as the parsing model numbers them. */
export const PARTS = {
  background: 0,
  hat: 1,
  hair: 2,
  sunglasses: 3,
  upperClothes: 4,
  skirt: 5,
  pants: 6,
  dress: 7,
  belt: 8,
  leftShoe: 9,
  rightShoe: 10,
  face: 11,
  leftLeg: 12,
  rightLeg: 13,
  leftArm: 14,
  rightArm: 15,
  bag: 16,
  scarf: 17,
} as const

/** Always taken from the result, wherever either image has them. */
const CORE = new Set<number>([
  PARTS.upperClothes,
  PARTS.skirt,
  PARTS.pants,
  PARTS.dress,
  PARTS.leftArm,
  PARTS.rightArm,
])

/**
 * Taken from the result only when the outfit photo shows them: FLUX.2 also
 * swaps shoes or a bag the outfit photo does not have, and those stay the
 * template's.
 */
export const ITEMS = [
  PARTS.belt,
  PARTS.leftShoe,
  PARTS.rightShoe,
  PARTS.bag,
  PARTS.scarf,
  PARTS.hat,
  PARTS.sunglasses,
] as const

/** Taken from the result only where the result has them: they sit over the template's hair and face. */
const RESULT_ONLY = new Set<number>([PARTS.hat, PARTS.sunglasses])

/** An item counts as shown when it covers this share of the outfit photo. */
const ITEM_SHARE = 0.002

/** The items an outfit photo shows; a left shoe means a pair. */
export function itemsShown(labels: Uint8Array): Set<number> {
  const counts = new Map<number, number>()
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1)
  const shown = new Set<number>()
  const min = labels.length * ITEM_SHARE
  for (const item of ITEMS) if ((counts.get(item) ?? 0) >= min) shown.add(item)
  if (shown.has(PARTS.leftShoe) || shown.has(PARTS.rightShoe)) {
    shown.add(PARTS.leftShoe)
    shown.add(PARTS.rightShoe)
  }
  return shown
}

/** Clothes only, to tell whether the result has an outfit at all. */
const CLOTHES = new Set<number>([PARTS.upperClothes, PARTS.skirt, PARTS.pants, PARTS.dress])

/** The parsing model's input side. */
export const PARSE_SIDE = 512

/** Masks are worked out at this longest side, then scaled up when blending. */
export const MASK_SIDE = 1024

export function maskSize(width: number, height: number, side = MASK_SIDE) {
  const scale = Math.min(1, side / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/** RGBA at the model's input size to the planar, ImageNet-normalised tensor SegFormer expects. */
export function toParseInput(rgba: Uint8ClampedArray, pixels: number): Float32Array {
  const mean = [0.485, 0.456, 0.406]
  const std = [0.229, 0.224, 0.225]
  const input = new Float32Array(3 * pixels)
  for (let i = 0; i < pixels; i++)
    for (let c = 0; c < 3; c++) input[c * pixels + i] = (rgba[i * 4 + c] / 255 - mean[c]) / std[c]
  return input
}

/**
 * Class of each pixel at width × height: the logits (classes × lh × lw) are
 * scaled up bilinearly, then the highest wins, as transformers does it.
 */
export function labelsFromLogits(
  logits: Float32Array,
  classes: number,
  lh: number,
  lw: number,
  width: number,
  height: number,
): Uint8Array {
  const labels = new Uint8Array(width * height)
  const plane = lh * lw
  for (let y = 0; y < height; y++) {
    const fy = Math.min(lh - 1, Math.max(0, ((y + 0.5) * lh) / height - 0.5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(lh - 1, y0 + 1)
    const ay = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = Math.min(lw - 1, Math.max(0, ((x + 0.5) * lw) / width - 0.5))
      const x0 = Math.floor(fx)
      const x1 = Math.min(lw - 1, x0 + 1)
      const ax = fx - x0
      const w00 = (1 - ay) * (1 - ax)
      const w01 = (1 - ay) * ax
      const w10 = ay * (1 - ax)
      const w11 = ay * ax
      const i00 = y0 * lw + x0
      const i01 = y0 * lw + x1
      const i10 = y1 * lw + x0
      const i11 = y1 * lw + x1
      let best = Number.NEGATIVE_INFINITY
      let bestClass = 0
      for (let c = 0; c < classes; c++) {
        const b = c * plane
        const v =
          w00 * logits[b + i00] +
          w01 * logits[b + i01] +
          w10 * logits[b + i10] +
          w11 * logits[b + i11]
        if (v > best) {
          best = v
          bestClass = c
        }
      }
      labels[y * width + x] = bestClass
    }
  }
  return labels
}

/** Box blur of radius r, edges clamped. */
export function boxBlur(mask: Float32Array, width: number, height: number, r: number) {
  if (r < 1) return mask.slice()
  const tmp = new Float32Array(width * height)
  const out = new Float32Array(width * height)
  const n = 2 * r + 1
  const clampX = (x: number) => Math.min(width - 1, Math.max(0, x))
  const clampY = (y: number) => Math.min(height - 1, Math.max(0, y))
  for (let y = 0; y < height; y++) {
    const row = y * width
    let sum = 0
    for (let x = -r; x <= r; x++) sum += mask[row + clampX(x)]
    for (let x = 0; x < width; x++) {
      tmp[row + x] = sum / n
      sum += mask[row + clampX(x + r + 1)] - mask[row + clampX(x - r)]
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0
    for (let y = -r; y <= r; y++) sum += tmp[clampY(y) * width + x]
    for (let y = 0; y < height; y++) {
      out[y * width + x] = sum / n
      sum += tmp[clampY(y + r + 1) * width + x] - tmp[clampY(y - r) * width + x]
    }
  }
  return out
}

/** A clothes patch smaller than this share of the largest one is a speck. */
const SPECK_SHARE = 0.05

/**
 * Small patches of clothes apart from the outfit, marked 1: white socks
 * come out as "pants", and must stay the template's.
 */
export function clothesSpecks(labels: Uint8Array, width: number, height: number): Uint8Array {
  const pixels = width * height
  const component = new Int32Array(pixels).fill(-1)
  const sizes: number[] = []
  const stack: number[] = []
  for (let start = 0; start < pixels; start++) {
    if (component[start] !== -1 || !CLOTHES.has(labels[start])) continue
    const id = sizes.length
    let size = 0
    component[start] = id
    stack.push(start)
    while (stack.length) {
      const i = stack.pop() as number
      size++
      const x = i % width
      const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]
      for (const j of next) {
        if (j < 0 || j >= pixels || component[j] !== -1 || !CLOTHES.has(labels[j])) continue
        component[j] = id
        stack.push(j)
      }
    }
    sizes.push(size)
  }
  const min = Math.max(0, ...sizes) * SPECK_SHARE
  const specks = new Uint8Array(pixels)
  for (let i = 0; i < pixels; i++)
    if (component[i] !== -1 && sizes[component[i]] < min) specks[i] = 1
  return specks
}

/**
 * Where the result shows (1) and where the template stays (0), grown a
 * little past the clothes so no old fabric peeks out, then feathered.
 * `shown` are the items the outfit photo has (all of them when unknown).
 * Undefined when the result has no clothes the model can find: then the
 * whole result is kept rather than the old outfit.
 */
export function outfitMask(
  template: Uint8Array,
  result: Uint8Array,
  width: number,
  height: number,
  shown: Set<number> = new Set(ITEMS),
): Float32Array | undefined {
  const pixels = width * height
  const both = new Set([...CORE, ...[...shown].filter((p) => !RESULT_ONLY.has(p))])
  const resultOnly = new Set([...shown].filter((p) => RESULT_ONLY.has(p)))
  const fromTemplate = clothesSpecks(template, width, height)
  const fromResult = clothesSpecks(result, width, height)
  let mask = new Float32Array(pixels)
  let clothes = 0
  for (let i = 0; i < pixels; i++) {
    if (CLOTHES.has(result[i])) clothes++
    const t = both.has(template[i]) && !fromTemplate[i]
    const r = (both.has(result[i]) || resultOnly.has(result[i])) && !fromResult[i]
    if (t || r) mask[i] = 1
  }
  if (clothes < pixels * 0.005) return undefined
  const r = Math.max(1, Math.round(Math.max(width, height) / 300))
  mask = boxBlur(mask, width, height, r)
  for (let i = 0; i < pixels; i++) mask[i] = mask[i] > 0.02 ? 1 : 0
  return boxBlur(boxBlur(mask, width, height, r), width, height, r)
}

/**
 * Template RGBA with the result laid over it through the mask, which is
 * scaled up bilinearly from its own size. Writes into `template`.
 */
export function blendThroughMask(
  template: Uint8ClampedArray,
  result: Uint8ClampedArray,
  width: number,
  height: number,
  mask: Float32Array,
  mw: number,
  mh: number,
): Uint8ClampedArray {
  for (let y = 0; y < height; y++) {
    const fy = Math.min(mh - 1, Math.max(0, ((y + 0.5) * mh) / height - 0.5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(mh - 1, y0 + 1)
    const ay = fy - y0
    for (let x = 0; x < width; x++) {
      const fx = Math.min(mw - 1, Math.max(0, ((x + 0.5) * mw) / width - 0.5))
      const x0 = Math.floor(fx)
      const x1 = Math.min(mw - 1, x0 + 1)
      const ax = fx - x0
      const a =
        (1 - ay) * ((1 - ax) * mask[y0 * mw + x0] + ax * mask[y0 * mw + x1]) +
        ay * ((1 - ax) * mask[y1 * mw + x0] + ax * mask[y1 * mw + x1])
      if (a <= 0) continue
      const i = (y * width + x) * 4
      for (let c = 0; c < 3; c++)
        template[i + c] = template[i + c] + (result[i + c] - template[i + c]) * a
      template[i + 3] = 255
    }
  }
  return template
}
