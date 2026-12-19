/**
 * Time-stretch without changing pitch (WSOLA): the sound is cut into
 * overlapping windows, read faster or slower than they are written, and
 * each window is slid a little to where it best continues the previous one,
 * so voices keep their pitch and do not warble. Pure and unit-tested; the
 * editor runs it in a worker (stretch.worker.ts).
 */

/** Output hop, 20 ms: windows are twice that and overlap by half. */
const HOP_SECONDS = 0.02
/** How far a window may slide to fit, either way. */
const SEEK_SECONDS = 0.012
/** The coarse search compares every DECIMATE-th sample. */
const DECIMATE = 8

/** `channels` played `speed` times faster (0.25..4), same pitch. Each output channel is length / speed. */
export function timeStretch(
  channels: Float32Array[],
  speed: number,
  sampleRate: number,
): Float32Array[] {
  const length = channels[0]?.length ?? 0
  const outLength = Math.max(1, Math.round(length / speed))
  const out = channels.map(() => new Float32Array(outLength))
  if (length === 0) return out
  if (Math.abs(speed - 1) < 1e-6) {
    channels.forEach((c, i) => {
      out[i].set(c.subarray(0, outLength))
    })
    return out
  }
  const hop = Math.max(16, Math.round(sampleRate * HOP_SECONDS))
  const size = hop * 2
  const seek = Math.round(sampleRate * SEEK_SECONDS)
  // Periodic Hann: two windows half a window apart add up to exactly 1.
  const window = new Float32Array(size)
  for (let i = 0; i < size; i++) window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)

  // Mono mix, and a coarse copy of it for the first search.
  const mono = new Float32Array(length)
  for (const c of channels) for (let i = 0; i < length; i++) mono[i] += c[i] / channels.length
  const coarse = new Float32Array(Math.ceil(length / DECIMATE))
  for (let i = 0; i < coarse.length; i++) {
    let sum = 0
    const end = Math.min(length, (i + 1) * DECIMATE)
    for (let j = i * DECIMATE; j < end; j++) sum += mono[j]
    coarse[i] = sum / DECIMATE
  }

  const maxPos = Math.max(0, length - size)
  /** Similarity of the windows starting at a and b (over the first half). */
  const fine = (a: number, b: number) => {
    let sum = 0
    const n = Math.min(hop, length - Math.max(a, b))
    for (let i = 0; i < n; i += 2) sum += mono[a + i] * mono[b + i]
    return sum
  }
  const rough = (a: number, b: number) => {
    let sum = 0
    const ca = Math.floor(a / DECIMATE)
    const cb = Math.floor(b / DECIMATE)
    const n = Math.min(Math.floor(hop / DECIMATE), coarse.length - Math.max(ca, cb))
    for (let i = 0; i < n; i++) sum += coarse[ca + i] * coarse[cb + i]
    return sum
  }

  let prev = 0
  for (let k = 0; ; k++) {
    const at = k * hop
    if (at >= outLength) break
    let pos = Math.min(maxPos, Math.round(at * speed))
    if (k > 0) {
      // Where the last window would naturally go on: find the read position that matches it best.
      const natural = Math.min(maxPos, prev + hop)
      const lo = Math.max(0, pos - seek)
      const hi = Math.min(maxPos, pos + seek)
      let best = pos
      let bestScore = Number.NEGATIVE_INFINITY
      for (let p = lo; p <= hi; p += DECIMATE) {
        const score = rough(natural, p)
        if (score > bestScore) {
          bestScore = score
          best = p
        }
      }
      const flo = Math.max(lo, best - DECIMATE)
      const fhi = Math.min(hi, best + DECIMATE)
      bestScore = Number.NEGATIVE_INFINITY
      for (let p = flo; p <= fhi; p++) {
        const score = fine(natural, p)
        if (score > bestScore) {
          bestScore = score
          best = p
        }
      }
      pos = best
    }
    const n = Math.min(size, outLength - at, length - pos)
    for (let c = 0; c < channels.length; c++) {
      const src = channels[c]
      const dst = out[c]
      for (let i = 0; i < n; i++) dst[at + i] += src[pos + i] * window[i]
    }
    prev = pos
  }
  // The very first half window has no partner before it: undo its fade in.
  const head = Math.min(hop, outLength)
  for (const dst of out) for (let i = 0; i < head; i++) dst[i] /= Math.max(window[i], 1e-3)
  return out
}
