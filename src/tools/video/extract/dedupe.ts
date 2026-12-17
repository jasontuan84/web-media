/**
 * Near-duplicate detection with a difference hash (dHash): a 9×8 grayscale
 * picture becomes 64 bits, one per pair of horizontal neighbours. Similar
 * pictures differ in few bits. Static scenes often yield runs of keyframes
 * that look the same; this hides all but the first of each run.
 */

export const HASH_WIDTH = 9
export const HASH_HEIGHT = 8

/** Bits that may differ for two frames to still count as the same picture. */
export const SIMILAR_BITS = 3

/** 64-bit dHash from 9×8 grayscale values, row by row. */
export function dHash(gray: ArrayLike<number>): bigint {
  if (gray.length < HASH_WIDTH * HASH_HEIGHT) throw new Error('dHash needs 9×8 values')
  let hash = 0n
  for (let y = 0; y < HASH_HEIGHT; y++) {
    for (let x = 0; x < HASH_WIDTH - 1; x++) {
      const left = gray[y * HASH_WIDTH + x]
      const right = gray[y * HASH_WIDTH + x + 1]
      hash = (hash << 1n) | (left > right ? 1n : 0n)
    }
  }
  return hash
}

export function hammingDistance(a: bigint, b: bigint): number {
  let x = a ^ b
  let count = 0
  while (x > 0n) {
    x &= x - 1n
    count++
  }
  return count
}

/**
 * Marks each frame that looks like the last frame kept before it. Frames
 * without a hash are always kept and reset the comparison.
 */
export function markSimilar(hashes: (bigint | null)[], maxBits = SIMILAR_BITS): boolean[] {
  let kept: bigint | null = null
  return hashes.map((hash) => {
    if (hash === null) {
      kept = null
      return false
    }
    if (kept !== null && hammingDistance(kept, hash) <= maxBits) return true
    kept = hash
    return false
  })
}

/** RGBA pixels to the 9×8 gray values dHash reads (Rec. 601 luma). */
export function grayFromRgba(rgba: ArrayLike<number>): number[] {
  const gray: number[] = []
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    gray.push(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2])
  }
  return gray
}
