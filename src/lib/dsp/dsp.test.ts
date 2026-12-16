import { describe, expect, it } from 'vitest'
import { extractCenter } from './center'
import { fft } from './fft'
import { analyzeKey, chromaProfile, midiToHz, noteName, pitchTrack, rankKeys, yin } from './key'
import { chunkWindow, planChunks } from './overlap'
import { deinterleave, encodeWav, interleaveF32 } from './wav'

const sine = (hz: number, seconds: number, rate: number, amp = 0.5) =>
  Float32Array.from(
    { length: Math.round(seconds * rate) },
    (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / rate),
  )

/** A melody: each MIDI note held for `noteSeconds`. */
function melody(notes: number[], noteSeconds: number, rate: number): Float32Array {
  const parts = notes.map((n) => sine(midiToHz(n), noteSeconds, rate, 0.4))
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

const rms = (x: Float32Array) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length)

describe('fft', () => {
  it('turns an impulse into a flat spectrum and back', () => {
    const re = new Float64Array(8)
    const im = new Float64Array(8)
    re[0] = 1
    fft(re, im)
    for (const v of re) expect(v).toBeCloseTo(1)
    fft(re, im, true)
    expect(re[0]).toBeCloseTo(1)
    expect(re[3]).toBeCloseTo(0)
  })

  it('puts a sine in its bin', () => {
    const n = 64
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / n))
    const im = new Float64Array(n)
    fft(re, im)
    expect(re[5]).toBeCloseTo(n / 2)
    expect(Math.abs(re[6])).toBeLessThan(1e-9)
  })

  it('rejects sizes that are not powers of two', () => {
    expect(() => fft(new Float64Array(6), new Float64Array(6))).toThrow()
  })
})

describe('wav', () => {
  it('writes a valid 16-bit header and clips samples', async () => {
    const blob = encodeWav([Float32Array.of(0, 1, -2), Float32Array.of(0, 0.5, 0)], 44100)
    const view = new DataView(await blob.arrayBuffer())
    expect(blob.size).toBe(44 + 3 * 2 * 2)
    expect(view.getUint16(22, true)).toBe(2)
    expect(view.getUint32(24, true)).toBe(44100)
    expect(view.getInt16(48, true)).toBe(0x7fff)
    expect(view.getInt16(52, true)).toBe(-0x8000)
  })

  it('interleaves and splits channels symmetrically', () => {
    const l = Float32Array.of(1, 2, 3)
    const r = Float32Array.of(4, 5, 6)
    const bytes = interleaveF32([l, r])
    expect(Array.from(new Float32Array(bytes.buffer))).toEqual([1, 4, 2, 5, 3, 6])
    const [l2, r2] = deinterleave(new Float32Array(bytes.buffer), 2)
    expect(Array.from(l2)).toEqual([1, 2, 3])
    expect(Array.from(r2)).toEqual([4, 5, 6])
  })
})

describe('chunks', () => {
  it('covers the whole track with overlapping chunks', () => {
    const chunks = planChunks(1000, 400, 0.25)
    expect(chunks.map((c) => c.offset)).toEqual([0, 300, 600])
    expect(chunks.at(-1)).toEqual({ offset: 600, length: 400 })
    expect(planChunks(100, 400, 0.25)).toEqual([{ offset: 0, length: 100 }])
  })

  it('fades only over the overlap and never reaches zero', () => {
    const w = chunkWindow(400, 0.25)
    expect(w[0]).toBeGreaterThan(0)
    expect(w[200]).toBe(1)
    expect(w[399]).toBeGreaterThan(0)
    expect(w[50]).toBeLessThan(1)
  })
})

describe('fast center extraction', () => {
  const rate = 22050
  it('takes centered sound as vocal and side sound as music', () => {
    const center = sine(440, 1, rate)
    const side = sine(660, 1, rate)
    const left = center.map((c, i) => c + side[i])
    const right = center.map((c, i) => c - side[i])
    const { vocals, music } = extractCenter(left, right, rate, {
      strength: 0.6,
      lowCut: 100,
      highCut: 8000,
    })
    const mid = (x: Float32Array) => x.subarray(4096, x.length - 4096)
    const vocalMono = vocals[0].map((v, i) => (v + vocals[1][i]) / 2)
    const vocalSide = vocals[0].map((v, i) => (v - vocals[1][i]) / 2)
    expect(rms(mid(vocalMono))).toBeGreaterThan(0.9 * rms(mid(center)))
    expect(rms(mid(vocalSide))).toBeLessThan(0.1 * rms(mid(side)))
    // Vocal + music is always the original.
    expect(vocals[0][5000] + music[0][5000]).toBeCloseTo(left[5000])
  })

  it('keeps everything outside the vocal band in the music', () => {
    const bass = sine(60, 1, rate)
    const { vocals } = extractCenter(bass, bass, rate, { strength: 1, lowCut: 200, highCut: 8000 })
    expect(rms(vocals[0].subarray(4096, 18000))).toBeLessThan(0.05 * rms(bass))
  })
})

describe('pitch', () => {
  const rate = 11025
  it('finds the pitch of a sine with YIN', () => {
    const hz = yin(sine(220, 0.1, rate).subarray(0, 1024), rate)
    expect(hz).not.toBeNull()
    expect(Math.abs((hz as number) - 220)).toBeLessThan(2)
  })

  it('returns no pitch for noise or silence', () => {
    let seed = 1
    const noise = Float32Array.from({ length: 1024 }, () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647 - 0.5
    })
    expect(yin(noise, rate)).toBeNull()
    expect(yin(new Float32Array(1024), rate)).toBeNull()
  })

  it('tracks a melody note by note', () => {
    const { midi } = pitchTrack(melody([60, 64, 67], 0.5, rate), rate)
    const at = (seconds: number) => midi[Math.floor((seconds * rate) / 512)]
    expect(at(0.25)).toBeCloseTo(60, 0)
    expect(at(0.75)).toBeCloseTo(64, 0)
    expect(at(1.25)).toBeCloseTo(67, 0)
  })

  it('names notes', () => {
    expect(noteName(69)).toBe('A4')
    expect(noteName(60)).toBe('C4')
    expect(noteName(61)).toBe('C♯4')
  })
})

describe('key', () => {
  it('ranks keys from pitch-class profiles', () => {
    // C major scale, tonic and fifth emphasised.
    const cMajor = [4, 0, 2, 0, 3, 2, 0, 3, 0, 2, 0, 1]
    expect(rankKeys(cMajor)[0].name).toBe('C major')
    // A natural minor, A and E emphasised.
    const aMinor = [2, 0, 1, 0, 3, 1, 0, 1, 0, 4, 0, 1]
    expect(rankKeys(aMinor)[0].name).toBe('A minor')
  })

  it('finds the key and vocal range of a sung melody over chords', () => {
    const rate = 22050
    // G major melody G4 A4 B4 D5 B4 G4 D4 G4, twice.
    const notes = [67, 69, 71, 74, 71, 67, 62, 67]
    const vocal = melody([...notes, ...notes], 0.4, rate)
    // I-IV-V-I underneath: G, C, D, G.
    const chord = (ns: number[], seconds: number) => {
      const parts = ns.map((n) => sine(midiToHz(n), seconds, rate, 0.2))
      return parts[0].map((_, i) => parts.reduce((s, p) => s + p[i], 0))
    }
    const progression = [
      [55, 59, 62],
      [48, 52, 55],
      [50, 54, 57],
      [55, 59, 62],
    ].map((ns) => chord(ns, 1.6))
    const music = new Float32Array(progression.reduce((s, p) => s + p.length, 0))
    progression.forEach((p, i) => {
      music.set(p, i * p.length)
    })
    const result = analyzeKey(vocal, music, rate)
    expect(result.key.name).toBe('G major')
    expect(result.range).not.toBeNull()
    expect(result.range?.low).toBe(62)
    expect(result.range?.high).toBe(74)
    expect(result.voicedSeconds).toBeGreaterThan(5)
  })

  it('sums the chroma of a chord into its pitch classes', () => {
    const rate = 11025
    const c = sine(midiToHz(60), 1, rate)
    const e = sine(midiToHz(64), 1, rate)
    const profile = chromaProfile(
      c.map((v, i) => v + e[i]),
      rate,
    )
    const top = profile
      .map((v, i) => [v, i])
      .sort((a, b) => b[0] - a[0])
      .slice(0, 2)
      .map(([, i]) => i)
      .sort()
    expect(top).toEqual([0, 4])
  })
})
