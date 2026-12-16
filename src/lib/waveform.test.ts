import { describe, expect, it, vi } from 'vitest'

vi.mock('@/wasm', () => ({ ffmpegEngine: {} }))
const { peaksFromSamples } = await import('./waveform')

describe('peaksFromSamples', () => {
  it('returns one normalized peak per bar', () => {
    const samples = new Float32Array([0.1, -0.5, 0.2, 0.25, 0, -0.05])
    const peaks = Array.from(peaksFromSamples([samples], 3))
    // Float32 precision: compare approximately.
    for (const [i, expected] of [1, 0.5, 0.1].entries()) {
      expect(peaks[i]).toBeCloseTo(expected, 5)
    }
  })

  it('takes the louder channel and handles silence', () => {
    const left = new Float32Array([0, 0, 0, 0])
    const right = new Float32Array([0, 0.4, 0, 0.8])
    expect(Array.from(peaksFromSamples([left, right], 2))).toEqual([0.5, 1])
    expect(Array.from(peaksFromSamples([left], 2))).toEqual([0, 0])
  })
})
