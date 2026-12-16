/**
 * "Fast" vocal separation without AI: frequency-domain center extraction.
 * Lead vocals are usually mixed dead center, so in each STFT bin the part
 * that is the same in both channels (high L/R correlation) is taken as vocal,
 * limited to the vocal band. Music is the mix minus the vocal, so the two
 * always add back up to the original. Works only on stereo sources.
 */
import { fft, hann } from './fft'

export interface CenterOptions {
  /** 0..1: how readily a bin counts as center (vocal). */
  strength: number
  /** Vocal band in Hz: outside it everything stays in the music. */
  lowCut: number
  highCut: number
}

export const defaultCenterOptions: CenterOptions = { strength: 0.6, lowCut: 150, highCut: 12000 }

const N = 4096
const HOP = 1024

/** Soft band-pass gain with half-octave slopes. */
function bandGain(freq: number, low: number, high: number): number {
  const rise = Math.min(1, Math.max(0, Math.log2(freq / low) * 2 + 1))
  const fall = Math.min(1, Math.max(0, Math.log2(high / freq) * 2 + 1))
  return Math.min(rise, fall)
}

export function extractCenter(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  options: CenterOptions = defaultCenterOptions,
  onProgress?: (ratio: number) => void,
): { vocals: [Float32Array, Float32Array]; music: [Float32Array, Float32Array] } {
  const total = left.length
  const window = hann(N)
  const outL = new Float64Array(total + N)
  const outR = new Float64Array(total + N)
  const norm = new Float64Array(total + N)
  const lr = new Float64Array(N)
  const li = new Float64Array(N)
  const rr = new Float64Array(N)
  const ri = new Float64Array(N)
  const gains = new Float64Array(N / 2 + 1)
  for (let k = 0; k <= N / 2; k++) {
    gains[k] = bandGain(Math.max(k, 1) * (sampleRate / N), options.lowCut, options.highCut)
  }
  // Correlation needed to count as center: 0.95 at strength 0, 0.35 at strength 1.
  const threshold = 0.95 - 0.6 * Math.min(Math.max(options.strength, 0), 1)

  const frames = Math.ceil(total / HOP) + 1
  for (let f = 0; f < frames; f++) {
    const start = f * HOP - N / 2
    for (let i = 0; i < N; i++) {
      const s = start + i
      const inside = s >= 0 && s < total
      lr[i] = inside ? left[s] * window[i] : 0
      rr[i] = inside ? right[s] * window[i] : 0
      li[i] = 0
      ri[i] = 0
    }
    fft(lr, li)
    fft(rr, ri)
    for (let k = 0; k <= N / 2; k++) {
      const energy = lr[k] * lr[k] + li[k] * li[k] + rr[k] * rr[k] + ri[k] * ri[k]
      // 1 when both channels are identical, 0 when unrelated, -1 when opposite.
      const corr = energy > 1e-12 ? (2 * (lr[k] * rr[k] + li[k] * ri[k])) / energy : 0
      const x = Math.min(1, Math.max(0, (corr - threshold) / (1 - threshold)))
      const mask = x * x * (3 - 2 * x) * gains[k]
      lr[k] *= mask
      li[k] *= mask
      rr[k] *= mask
      ri[k] *= mask
      if (k > 0 && k < N / 2) {
        lr[N - k] = lr[k]
        li[N - k] = -li[k]
        rr[N - k] = rr[k]
        ri[N - k] = -ri[k]
      }
    }
    fft(lr, li, true)
    fft(rr, ri, true)
    for (let i = 0; i < N; i++) {
      const s = start + i
      if (s < 0 || s >= total) continue
      outL[s] += lr[i] * window[i]
      outR[s] += rr[i] * window[i]
      norm[s] += window[i] * window[i]
    }
    if (onProgress && f % 64 === 0) onProgress(f / frames)
  }

  const vocalsL = new Float32Array(total)
  const vocalsR = new Float32Array(total)
  const musicL = new Float32Array(total)
  const musicR = new Float32Array(total)
  for (let s = 0; s < total; s++) {
    const n = norm[s] > 1e-9 ? norm[s] : 1
    vocalsL[s] = outL[s] / n
    vocalsR[s] = outR[s] / n
    musicL[s] = left[s] - vocalsL[s]
    musicR[s] = right[s] - vocalsR[s]
  }
  onProgress?.(1)
  return { vocals: [vocalsL, vocalsR], music: [musicL, musicR] }
}
