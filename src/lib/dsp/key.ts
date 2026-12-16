/**
 * Key and vocal range estimation, run on the separated stems.
 * - Vocal melody: YIN pitch tracking on the isolated vocal.
 * - Harmony: a chroma profile of the music stem.
 * Both 12-bin pitch-class profiles are blended and matched against the
 * Krumhansl-Kessler major and minor key profiles (24 keys).
 */
import { fft, hann } from './fft'

export type Mode = 'major' | 'minor'

export interface KeyCandidate {
  tonic: number
  mode: Mode
  name: string
  score: number
}

export interface KeyAnalysis {
  key: KeyCandidate
  /** Next best key, often the relative major or minor. */
  alternative: KeyCandidate
  /** 0..1, how clearly the best key wins. */
  confidence: number
  /** Vocal range, null when too little singing was found. */
  range: { low: number; high: number; median: number } | null
  /** Seconds of detected singing. */
  voicedSeconds: number
  /** Blended pitch-class profile, sums to 1 (C first). */
  profile: number[]
}

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88]
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17]
const MAJOR_NAMES = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']
const MINOR_NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B']
const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']

export const keyName = (tonic: number, mode: Mode) =>
  `${(mode === 'major' ? MAJOR_NAMES : MINOR_NAMES)[tonic]} ${mode}`

/** "A4" for MIDI 69. */
export const noteName = (midi: number) =>
  `${NOTE_NAMES[((Math.round(midi) % 12) + 12) % 12]}${Math.floor(Math.round(midi) / 12) - 1}`

export const midiToHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)
export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440)

/** Box-filtered decimation: cheap and good enough for pitch and chroma. */
export function downsample(x: Float32Array, factor: number): Float32Array {
  const out = new Float32Array(Math.floor(x.length / factor))
  for (let i = 0; i < out.length; i++) {
    let sum = 0
    for (let j = 0; j < factor; j++) sum += x[i * factor + j]
    out[i] = sum / factor
  }
  return out
}

/**
 * YIN fundamental frequency of one frame, or null when the frame is not
 * clearly periodic. `frame` length must exceed sampleRate / minHz.
 */
export function yin(
  frame: Float32Array,
  sampleRate: number,
  minHz = 70,
  maxHz = 1100,
  threshold = 0.15,
): number | null {
  const tauMax = Math.min(Math.floor(sampleRate / minHz), Math.floor(frame.length / 2))
  const tauMin = Math.max(2, Math.floor(sampleRate / maxHz))
  const w = frame.length - tauMax
  const d = new Float64Array(tauMax + 1)
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0
    for (let i = 0; i < w; i++) {
      const diff = frame[i] - frame[i + tau]
      sum += diff * diff
    }
    d[tau] = sum
  }
  // Cumulative mean normalized difference.
  let running = 0
  const cmnd = new Float64Array(tauMax + 1)
  cmnd[0] = 1
  for (let tau = 1; tau <= tauMax; tau++) {
    running += d[tau]
    cmnd[tau] = running > 0 ? (d[tau] * tau) / running : 1
  }
  let tau = tauMin
  for (; tau < tauMax; tau++) {
    if (cmnd[tau] < threshold) {
      while (tau + 1 < tauMax && cmnd[tau + 1] < cmnd[tau]) tau++
      break
    }
  }
  if (tau >= tauMax) return null
  // Parabolic interpolation around the minimum.
  const a = cmnd[tau - 1]
  const b = cmnd[tau]
  const c = cmnd[tau + 1] ?? b
  const denom = a - 2 * b + c
  const shift = denom !== 0 ? (0.5 * (a - c)) / denom : 0
  return sampleRate / (tau + Math.max(-1, Math.min(1, shift)))
}

/** MIDI pitch per frame (NaN where nothing is sung). */
export function pitchTrack(
  mono: Float32Array,
  sampleRate: number,
  { frame = 1024, hop = 512, silence = 0.01 } = {},
): { midi: Float32Array; frameSeconds: number } {
  const count = Math.max(0, Math.floor((mono.length - frame) / hop) + 1)
  const raw = new Float32Array(count).fill(Number.NaN)
  // Silence gate relative to the loudest frames, so quiet mixes still work.
  const rms = new Float32Array(count)
  for (let f = 0; f < count; f++) {
    let sum = 0
    for (let i = 0; i < frame; i += 4) sum += mono[f * hop + i] ** 2
    rms[f] = Math.sqrt(sum / (frame / 4))
  }
  const sorted = [...rms].sort((x, y) => x - y)
  const loud = sorted[Math.floor(sorted.length * 0.95)] ?? 0
  const gate = Math.max(silence * loud, 1e-4)
  for (let f = 0; f < count; f++) {
    if (rms[f] < gate) continue
    const hz = yin(mono.subarray(f * hop, f * hop + frame), sampleRate)
    if (hz) raw[f] = hzToMidi(hz)
  }
  // Median of 5 removes single-frame octave jumps; short blips are dropped.
  const midi = new Float32Array(count).fill(Number.NaN)
  for (let f = 0; f < count; f++) {
    if (Number.isNaN(raw[f])) continue
    const around: number[] = []
    for (let j = Math.max(0, f - 2); j <= Math.min(count - 1, f + 2); j++) {
      if (!Number.isNaN(raw[j])) around.push(raw[j])
    }
    if (around.length < 3) continue
    around.sort((x, y) => x - y)
    midi[f] = around[Math.floor(around.length / 2)]
  }
  return { midi, frameSeconds: hop / sampleRate }
}

/** Pitch-class histogram of a pitch track, weighted toward in-tune frames. */
export function melodyProfile(midi: Float32Array): number[] {
  const bins = new Array(12).fill(0)
  for (const m of midi) {
    if (Number.isNaN(m)) continue
    const nearest = Math.round(m)
    bins[((nearest % 12) + 12) % 12] += 1 - Math.min(1, 2 * Math.abs(m - nearest))
  }
  return bins
}

/** Chroma (pitch-class energy) summed over the track. */
export function chromaProfile(mono: Float32Array, sampleRate: number): number[] {
  const n = 4096
  const hop = 2048
  const window = hann(n)
  const re = new Float64Array(n)
  const im = new Float64Array(n)
  const bins = new Array(12).fill(0)
  const classOf = new Int8Array(n / 2).fill(-1)
  for (let k = 1; k < n / 2; k++) {
    const hz = (k * sampleRate) / n
    if (hz >= 55 && hz <= 2000) classOf[k] = ((Math.round(hzToMidi(hz)) % 12) + 12) % 12
  }
  for (let start = 0; start + n <= mono.length; start += hop) {
    for (let i = 0; i < n; i++) {
      re[i] = mono[start + i] * window[i]
      im[i] = 0
    }
    fft(re, im)
    const frame = new Array(12).fill(0)
    let total = 0
    for (let k = 1; k < n / 2; k++) {
      const pc = classOf[k]
      if (pc < 0) continue
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k])
      frame[pc] += mag
      total += mag
    }
    // Each frame votes equally, so loud passages do not dominate.
    if (total > 1e-6) for (let pc = 0; pc < 12; pc++) bins[pc] += frame[pc] / total
  }
  return bins
}

const normalize = (v: number[]) => {
  const sum = v.reduce((a, b) => a + b, 0)
  return sum > 0 ? v.map((x) => x / sum) : v.map(() => 0)
}

function pearson(a: number[], b: number[]): number {
  const ma = a.reduce((s, x) => s + x, 0) / a.length
  const mb = b.reduce((s, x) => s + x, 0) / b.length
  let num = 0
  let da = 0
  let db = 0
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb)
    da += (a[i] - ma) ** 2
    db += (b[i] - mb) ** 2
  }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0
}

/** All 24 keys ranked by correlation with a pitch-class profile. */
export function rankKeys(profile: number[]): KeyCandidate[] {
  const out: KeyCandidate[] = []
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const mode of ['major', 'minor'] as const) {
      const template = mode === 'major' ? MAJOR : MINOR
      const rotated = template.map((_, i) => template[(i - tonic + 12) % 12])
      out.push({ tonic, mode, name: keyName(tonic, mode), score: pearson(profile, rotated) })
    }
  }
  return out.sort((a, b) => b.score - a.score)
}

/** Full analysis from the separated stems (mono, any sample rate; 44.1 kHz is decimated). */
export function analyzeKey(
  vocals: Float32Array,
  music: Float32Array | null,
  sampleRate: number,
): KeyAnalysis {
  const factor = Math.max(1, Math.round(sampleRate / 11025))
  const rate = sampleRate / factor
  const v = downsample(vocals, factor)
  const { midi, frameSeconds } = pitchTrack(v, rate)
  const voiced = [...midi].filter((m) => !Number.isNaN(m))
  const voicedSeconds = voiced.length * frameSeconds

  const melody = normalize(melodyProfile(midi))
  const harmony = music ? normalize(chromaProfile(downsample(music, factor), rate)) : null
  // Lean on the melody when there is enough singing, on the harmony otherwise.
  const melodyWeight = harmony ? Math.min(0.6, voicedSeconds / 30) : 1
  const profile = harmony
    ? melody.map((m, i) => melodyWeight * m + (1 - melodyWeight) * harmony[i])
    : melody

  const ranked = rankKeys(profile)
  const [best, second] = ranked
  // Softmax over correlations: 1 when the best key clearly wins.
  const exps = ranked.map((k) => Math.exp(12 * (k.score - best.score)))
  const confidence = 1 / exps.reduce((a, b) => a + b, 0)

  let range: KeyAnalysis['range'] = null
  if (voicedSeconds >= 2) {
    const sorted = voiced.sort((a, b) => a - b)
    const at = (p: number) => Math.round(sorted[Math.floor(p * (sorted.length - 1))])
    range = { low: at(0.03), high: at(0.97), median: at(0.5) }
  }
  return {
    key: best,
    alternative: second,
    confidence,
    range,
    voicedSeconds,
    profile: normalize(profile),
  }
}
