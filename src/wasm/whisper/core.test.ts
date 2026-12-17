import { describe, expect, it } from 'vitest'
import { createTokenizer, logMel, melFilters } from './core'

describe('whisper features', () => {
  it('builds 80 mel filters over 201 FFT bins', () => {
    const filters = melFilters(80)
    expect(filters).toHaveLength(80)
    expect(filters[0]).toHaveLength(201)
    // Every filter is a triangle: non-negative and not all zero.
    for (const f of filters) {
      expect(Math.min(...f)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...f)).toBeGreaterThan(0)
    }
  })

  it('makes 80 x 3000 normalised log-mel features', () => {
    const tone = new Float32Array(16000)
    for (let i = 0; i < tone.length; i++) tone[i] = 0.5 * Math.sin((2 * Math.PI * 440 * i) / 16000)
    const mel = logMel(tone, 80)
    expect(mel).toHaveLength(80 * 3000)
    let max = -Infinity
    let min = Infinity
    for (const v of mel) {
      if (v > max) max = v
      if (v < min) min = v
    }
    // Clamped to 8 below the max, then (x + 4) / 4.
    expect(max - min).toBeLessThanOrEqual(2 + 1e-6)
  })
})

describe('whisper tokenizer', () => {
  it('decodes byte-level BPE pieces and skips special tokens', () => {
    // GPT-2 byte map: space is Ġ; "à" is the bytes C3 A0, i.e. "Ã" and "ł".
    const tok = createTokenizer({
      model: { vocab: { Xin: 0, Ġch: 1, Ã: 2, ł: 3, o: 4, '<|en|>': 5 } },
      added_tokens: [{ id: 5, content: '<|en|>' }],
    })
    expect(tok.decode([5, 0, 1, 2, 3, 4])).toBe('Xin chào')
  })
})
