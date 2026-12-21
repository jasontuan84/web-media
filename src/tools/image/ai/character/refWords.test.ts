import { describe, expect, it } from 'vitest'
import { MAX_DETAIL, parseDetail, REF_WORDS_PROMPT } from './refWords'

describe('a saved clone in words', () => {
  it('asks for sides as seen in the picture, as Character Create reads them', () => {
    for (const prompt of Object.values(REF_WORDS_PROMPT)) {
      expect(prompt).toContain('as seen in the picture')
      expect(prompt).toContain('{"detail"')
    }
    expect(REF_WORDS_PROMPT.pose).toContain("never the mannequin's own left or right")
    expect(REF_WORDS_PROMPT.expression).toContain('no eyeballs')
  })

  it('reads the description from the answer', () => {
    expect(parseDetail('```json\n{"detail":"  Facing the camera.\\n Arms up. "}\n```')).toBe(
      'Facing the camera. Arms up.',
    )
    expect(parseDetail('{"detail":"Big smile: teeth showing;"}')).toBe('Big smile: teeth showing.')
  })

  it('takes plain sentences when the model skipped the JSON', () => {
    expect(parseDetail('Facing the camera, both arms raised above the head')).toBe(
      'Facing the camera, both arms raised above the head.',
    )
  })

  it('gives nothing for an unusable answer', () => {
    expect(parseDetail('')).toBeUndefined()
    expect(parseDetail('no json here')).toBeUndefined()
    expect(parseDetail('{"detail":""}')).toBeUndefined()
    expect(parseDetail('{"detail":42}')).toBeUndefined()
    expect(parseDetail('{"detail": broken')).toBeUndefined()
  })

  it('keeps a long description to whole words', () => {
    const detail = parseDetail(JSON.stringify({ detail: 'word '.repeat(200) }))
    expect(detail?.length).toBeLessThanOrEqual(MAX_DETAIL + 1)
    expect(detail).toMatch(/word\.$/)
  })
})
