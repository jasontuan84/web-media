import { describe, expect, it } from 'vitest'
import { models } from '../prompt/options'
import {
  AREAS,
  applyMouth,
  buildCloneExpressionPrompt,
  cloneExpressionCost,
  DESCRIBE_PROMPT,
  type ExpressionReading,
  expressionPhrase,
  faceCrop,
  labelOfNote,
  MANNEQUIN_SIZE,
  mannequinUrl,
  mouthPhrase,
  NO_READING,
  NoFaceError,
  noteOf,
  parseLocation,
  parseMouth,
  parseReading,
} from './recipe'

/**
 * The beaming smile that came out as a laugh with teeth: eyes squeezed shut,
 * cheeks puffed high, a wide smile with the lips sealed.
 */
const beaming: ExpressionReading = {
  subject: 'the young woman',
  label: 'Beaming eyes-closed smile',
  emotion: 'happy',
  mood: 'joyful and bubbly',
  areas: {
    forehead: 'relaxed and smooth',
    eyebrows: 'softly raised and arched in a happy curve',
    eyes: 'squeezed into closed crescent shapes, the cheeks puffed up beneath them',
    nose: 'at rest',
    mouth: 'a wide smile, the corners turned up high into the cheeks',
    chin: 'rounded and soft',
  },
  lips: 'sealed',
  teeth: 'none',
  tears: false,
  crowd: false,
}

const ANSWER = JSON.stringify({
  forehead: 'relaxed and smooth.',
  eyebrows: 'softly raised',
  eyes: 'squeezed shut, the cheeks puffed up beneath them',
  nose: 'hidden',
  mouth: 'a wide smile, the corners up',
  lips: 'Sealed',
  teeth: 'upper',
  chin: 'at rest',
  tears: false,
  emotion: 'Happy',
  mood: 'joyful',
  label: 'Beaming smile.',
  subject: 'the young woman',
})

describe('parseLocation', () => {
  it('reads the face count and box', () => {
    expect(
      parseLocation(
        '```json\n{"faces":2,"face_box":{"left":300,"top":100,"right":600,"bottom":700}}\n```',
      ),
    ).toEqual({ faces: 2, box: { left: 300, top: 100, right: 600, bottom: 700 } })
  })

  it('stops the run when there is no face, and drops a box it cannot use', () => {
    expect(() => parseLocation('{"faces":0}')).toThrow(NoFaceError)
    expect(
      parseLocation('{"faces":1,"face_box":{"left":700,"top":0,"right":600,"bottom":400}}'),
    ).toEqual({ faces: 1 })
    expect(parseLocation('no idea')).toBeUndefined()
  })
})

describe('parseLocation and the mouth box', () => {
  it('keeps a mouth box inside the face, and drops one outside it', () => {
    const face = '"face_box":{"left":300,"top":100,"right":600,"bottom":700}'
    expect(
      parseLocation(
        `{"faces":1,${face},"mouth_box":{"left":400,"top":500,"right":500,"bottom":560}}`,
      )?.mouth,
    ).toEqual({ left: 400, top: 500, right: 500, bottom: 560 })
    expect(
      parseLocation(
        `{"faces":1,${face},"mouth_box":{"left":700,"top":500,"right":800,"bottom":560}}`,
      )?.mouth,
    ).toBeUndefined()
  })
})

describe('parseReading', () => {
  it('reads one phrase per area, leaving out hidden ones', () => {
    const reading = parseReading(`Here you go: ${ANSWER}`)
    expect(reading?.areas).toEqual({
      forehead: 'relaxed and smooth',
      eyebrows: 'softly raised',
      eyes: 'squeezed shut, the cheeks puffed up beneath them',
      mouth: 'a wide smile, the corners up',
      chin: 'at rest',
    })
    expect(reading?.label).toBe('Beaming smile')
    expect(reading?.emotion).toBe('happy')
  })

  it('shows no teeth behind sealed lips, whatever the teeth key says', () => {
    expect(parseReading(ANSWER)?.lips).toBe('sealed')
    expect(parseReading(ANSWER)?.teeth).toBe('none')
  })

  it('stops the run when the model saw no face, and gives nothing without any area', () => {
    expect(() => parseReading('{"faces":0}')).toThrow(NoFaceError)
    expect(parseReading('{"label":"Smile"}')).toBeUndefined()
    expect(parseReading('nothing')).toBeUndefined()
  })
})

describe('the reading prompt', () => {
  it('asks for every area, the nose and chin included, and the mouth facts apart', () => {
    for (const area of AREAS) expect(DESCRIBE_PROMPT).toContain(`"${area}":`)
    expect(DESCRIBE_PROMPT).toContain('"lips":')
    expect(DESCRIBE_PROMPT).toContain('"teeth":')
    expect(DESCRIBE_PROMPT).toContain('its SHAPE only')
  })

  it('asks for what is seen, not what the emotion usually looks like', () => {
    expect(DESCRIBE_PROMPT).toContain('never what this emotion usually looks like')
    expect(DESCRIBE_PROMPT).toContain('Make-up')
    expect(DESCRIBE_PROMPT).toContain('a wide, happy smile often keeps the lips sealed')
  })
})

describe('the mouth close-up', () => {
  it('reads the four facts, and nothing when one is missing', () => {
    expect(
      parseMouth(
        '{"look":"lips touch all along","lips":"Sealed","gap":"none","teeth":"none","corners":"up"}',
      ),
    ).toEqual({ lips: 'sealed', gap: 'none', teeth: 'none', corners: 'up' })
    expect(parseMouth('{"lips":"sealed","gap":"none","teeth":"none"}')).toBeUndefined()
  })

  it('overrides the face reading: sealed lips close the mouth and hide the teeth', () => {
    const laugh: ExpressionReading = { ...beaming, lips: 'parted', gap: 'wide', teeth: 'both' }
    const fixed = applyMouth(laugh, { lips: 'sealed', gap: 'wide', teeth: 'both', corners: 'up' })
    expect(fixed).toMatchObject({
      lips: 'sealed',
      gap: 'none',
      teeth: 'none',
      corners: 'up',
      mouthChecked: true,
    })
  })

  it('keeps what the close-up sees through parted lips', () => {
    const fixed = applyMouth(beaming, {
      lips: 'parted',
      gap: 'narrow',
      teeth: 'upper',
      corners: 'up',
    })
    expect(fixed).toMatchObject({ lips: 'parted', gap: 'narrow', teeth: 'upper' })
  })
})

describe('mouthPhrase', () => {
  it('says a sealed mouth positively, never naming teeth', () => {
    const phrase = mouthPhrase(beaming)
    expect(phrase).toBe(
      'a wide smile, the corners turned up high into the cheeks, the upper and lower lips sealed together all along in one continuous line',
    )
    expect(phrase).not.toMatch(/teeth|open|laugh/i)
  })

  it('replaces a shape that opens the mouth by the corners seen, when the lips are sealed', () => {
    const guessed = { ...beaming, areas: { mouth: 'a big open grin showing teeth' } }
    expect(mouthPhrase({ ...guessed, corners: 'up' })).toBe(
      'a smile, the corners turned up into the cheeks, the upper and lower lips sealed together all along in one continuous line',
    )
    expect(mouthPhrase(guessed)).toBe(
      'the upper and lower lips sealed together all along in one continuous line',
    )
  })

  it('parts the lips a sliver, or shows only the teeth seen', () => {
    expect(mouthPhrase({ ...beaming, lips: 'parted', gap: 'narrow', teeth: 'none' })).toContain(
      'the lips parted only a sliver, a thin dark line between them',
    )
    expect(mouthPhrase({ ...beaming, lips: 'parted', gap: 'narrow', teeth: 'upper' })).toContain(
      'the lips slightly parted, showing only the upper teeth',
    )
    expect(mouthPhrase({ ...beaming, lips: 'parted', gap: 'wide', teeth: 'both' })).toContain(
      'the mouth open, showing both rows of teeth',
    )
  })

  it('keeps the shape alone when the lips were not read', () => {
    expect(mouthPhrase({ ...beaming, lips: undefined })).toBe(beaming.areas.mouth)
  })
})

describe('expressionPhrase', () => {
  it('names each area in order, forehead to chin', () => {
    const phrase = expressionPhrase(beaming)
    const at = (word: string) => phrase.indexOf(word)
    expect(phrase.startsWith('forehead relaxed and smooth, eyebrows softly raised')).toBe(true)
    expect(at('forehead')).toBeLessThan(at('eyebrows'))
    expect(at('eyebrows')).toBeLessThan(at('eyes squeezed'))
    expect(at('eyes squeezed')).toBeLessThan(at('nose at rest'))
    expect(at('nose at rest')).toBeLessThan(at('mouth in a wide smile'))
    expect(at('mouth in a wide smile')).toBeLessThan(at('chin rounded'))
    expect(
      expressionPhrase({ ...beaming, areas: { mouth: 'the lips pressed' }, lips: undefined }),
    ).toBe('mouth with the lips pressed')
  })

  it('leaves out the areas not read, and is empty without a reading', () => {
    expect(expressionPhrase({ ...beaming, areas: { eyes: 'wide open' }, lips: undefined })).toBe(
      'eyes wide open',
    )
    expect(expressionPhrase(NO_READING)).toBe('')
  })
})

describe('notes', () => {
  it('shows what was read, the mouth zoomed, and what fal billed', () => {
    expect(noteOf({ ...beaming, mouthChecked: true }, 0.0512)).toBe(
      'Beaming eyes-closed smile · happy · lips sealed · mouth zoomed · image $0.051',
    )
    expect(noteOf({ ...beaming, lips: 'parted', gap: 'narrow', teeth: 'upper' })).toBe(
      'Beaming eyes-closed smile · happy · lips parted · upper teeth',
    )
  })

  it('saves under the name alone', () => {
    expect(labelOfNote('Beaming eyes-closed smile · happy · lips sealed')).toBe(
      'Beaming eyes-closed smile',
    )
    expect(labelOfNote(undefined)).toBe('Expression')
  })
})

describe('faceCrop', () => {
  it('cuts a square around a small face, inside the photo', () => {
    const crop = faceCrop({ left: 520, top: 140, right: 720, bottom: 560 }, 1536, 1024)
    expect(crop).toBeDefined()
    if (!crop) return
    expect(crop.side).toBe(Math.round(0.42 * 1024 * 1.6))
    expect(crop.x + crop.side).toBeLessThanOrEqual(1536)
    expect(crop.y + crop.side).toBeLessThanOrEqual(1024)
  })

  it('leaves a photo the face already fills', () => {
    expect(faceCrop({ left: 100, top: 100, right: 900, bottom: 900 }, 1024, 1024)).toBeUndefined()
  })
})

describe('buildCloneExpressionPrompt', () => {
  const prompt = buildCloneExpressionPrompt('female', 'same', '', beaming)

  it('follows the six parts: roles, framing, expression, material, what not to take, light', () => {
    const order = [
      'Using the second image (the glossy white faceless feminine mannequin) as the subject and material reference, and the first image',
      'perfectly frontal, straight-on camera',
      'with the exact facial expression cloned from the first image: forehead relaxed and smooth',
      'seamless glossy white mannequin material',
      "Do not copy the young woman's identity",
      'Dark charcoal grey studio backdrop',
    ]
    const at = order.map((part) => prompt.indexOf(part))
    expect(at.every((n) => n >= 0)).toBe(true)
    expect([...at].sort((a, b) => a - b)).toEqual(at)
  })

  it('keeps a beaming sealed smile sealed, and never names teeth or tears', () => {
    expect(prompt).toContain(
      'the upper and lower lips sealed together all along in one continuous line',
    )
    expect(prompt).not.toMatch(/teeth|tears|laugh/i)
  })

  it('makes the teeth white material only when they show', () => {
    const smile = buildCloneExpressionPrompt('male', 'same', '', {
      ...beaming,
      lips: 'parted',
      gap: 'narrow',
      teeth: 'upper',
    })
    expect(smile).toContain('faceless masculine mannequin')
    expect(smile).toContain('the features, the teeth included, are sculpted into the white surface')
  })

  it('draws tears only when the face has them', () => {
    expect(buildCloneExpressionPrompt('female', 'same', '', { ...beaming, tears: true })).toContain(
      'Clear glossy tears run down the cheeks',
    )
  })

  it('sets the intensity without adding movements', () => {
    expect(buildCloneExpressionPrompt('female', 'softer', '', beaming)).toContain(
      'a little more subtly than in the first image: the same movements, none added',
    )
    expect(buildCloneExpressionPrompt('female', 'stronger', '', beaming)).toContain(
      'not a caricature',
    )
  })

  it('copies every area from the image without a reading', () => {
    expect(buildCloneExpressionPrompt('female')).toContain(
      'the forehead, eyebrows, eyes and the cheeks below them, nose, mouth and chin exactly as in the first image',
    )
  })

  it('ends with the details', () => {
    expect(
      buildCloneExpressionPrompt('female', 'same', 'a tiny dimple', beaming).endsWith(
        'Also: a tiny dimple',
      ),
    ).toBe(true)
  })
})

describe('the mannequin and the price', () => {
  it('sculpts the faceless mannequin of Clone Pose', () => {
    expect(mannequinUrl.female).toContain('mannequin-female')
    expect(mannequinUrl.male).toContain('mannequin-male')
  })

  it('bills the result and the two images sent', () => {
    const output = { width: 928, height: 1024 }
    const photo = { width: 1024, height: 1024 }
    expect(cloneExpressionCost('pro', output, photo)).toBeCloseTo(
      models.pro.price(output) +
        0.015 * (1.048576 + (MANNEQUIN_SIZE.width * MANNEQUIN_SIZE.height) / 1e6),
    )
    expect(cloneExpressionCost('nano-banana-3', output, photo)).toBeGreaterThan(
      models['nano-banana-3'].price(output),
    )
  })
})
