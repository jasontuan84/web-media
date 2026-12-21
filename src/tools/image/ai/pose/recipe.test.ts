import { describe, expect, it } from 'vitest'
import { models } from '../prompt/options'
import {
  buildClonePosePrompt,
  clonePoseCost,
  labelOfNote,
  MANNEQUIN_SIZE,
  NO_READING,
  noteOf,
  type PoseReading,
  parseReading,
  seatOfNote,
} from './recipe'

const crouch: PoseReading = {
  subject: 'the young woman',
  pose: 'seated low, crouching/squatting with knees raised close to the chest, right elbow propped on the right knee',
  camera: 'slightly high, close eye-level selfie-style angle',
  crop: 'at the knees and forearms',
  props: [],
  remove: ['Bracelets', 'brick wall', 'hair'],
  floor: false,
  label: 'Crouching, chin on hand',
  seat: 'floor',
}

describe('parseReading', () => {
  it('reads the JSON out of an answer, even wrapped in a code fence', () => {
    const answer =
      '```json\n{"subject":"the woman","pose":"standing.","camera":"eye level","crop":"cropped at the waist","props":["the cup in her left hand",""],"remove":["saucer",3],"floor":true}\n```'
    expect(parseReading(answer)).toEqual({
      subject: 'the woman',
      pose: 'standing',
      camera: 'eye level',
      crop: 'at the waist',
      props: ['the cup in her left hand'],
      remove: ['saucer'],
      floor: true,
      label: 'Pose',
      seat: 'none',
    })
  })

  it('gives nothing without a pose or a JSON object', () => {
    expect(parseReading('I cannot help with that.')).toBeUndefined()
    expect(parseReading('{"subject":"the woman"}')).toBeUndefined()
    expect(parseReading('{broken')).toBeUndefined()
  })

  it('reads the pose name and what it rests on, standing when unsure', () => {
    const reading = parseReading(
      '{"pose":"sitting","label":"Seated, legs crossed.","seat":"Chair"}',
    )
    expect(reading).toMatchObject({ label: 'Seated, legs crossed', seat: 'chair' })
    expect(parseReading('{"pose":"sitting","seat":"sofa"}')?.seat).toBe('none')
  })

  it('falls back to "the person" without a subject', () => {
    expect(parseReading('{"pose":"kneeling"}')?.subject).toBe('the person')
  })
})

describe('buildClonePosePrompt', () => {
  it('fills the template with the reading', () => {
    const prompt = buildClonePosePrompt('female', '', crouch)
    expect(prompt).toMatch(
      /^Recreate the first image exactly, but replace the young woman with the faceless glossy white mannequin from the second image/,
    )
    expect(prompt).toMatch(/same slender feminine proportions/)
    expect(prompt).toMatch(/Match the young woman's pose precisely: seated low, crouching/)
    expect(prompt).toMatch(
      /Keep the exact same camera angle \(slightly high, close eye-level selfie-style angle\), lens perspective, framing, crop at the knees and forearms, and figure size/,
    )
    expect(prompt).toMatch(/no other objects/)
    expect(prompt).not.toMatch(/floor/)
    // Lower-cased and not repeated.
    expect(prompt).toMatch(/no hair, no clothing, .*no bracelets, no brick wall, no text/)
    const removeLine = prompt.split('\n').find((l) => l.startsWith('Remove everything else'))
    expect(removeLine?.match(/no hair/g)).toHaveLength(1)
    expect(prompt).toMatch(/medium neutral gray/)
    expect(prompt).not.toMatch(/Also:/)
  })

  it('names the props and the floor when there are some', () => {
    const prompt = buildClonePosePrompt('male', '', {
      ...crouch,
      props: ['the round café table she leans on', 'the cup in her left hand'],
      floor: true,
    })
    expect(prompt).toMatch(
      /The round café table she leans on and the cup in her left hand are rendered as clean 3D objects/,
    )
    expect(prompt).toMatch(/gray floor, with a soft natural contact shadow/)
    expect(prompt).toMatch(/same athletic masculine proportions/)
    expect(prompt).not.toMatch(/no other objects/)
  })

  it('still makes a whole prompt without a reading', () => {
    const prompt = buildClonePosePrompt('female')
    expect(prompt).toMatch(/replace the person with/)
    expect(prompt).toMatch(/Keep the exact same camera angle, lens perspective, framing, crop, and/)
    expect(buildClonePosePrompt('female', '', NO_READING)).toBe(prompt)
  })

  it('adds the details, trimmed', () => {
    expect(buildClonePosePrompt('female', ' no chair ', crouch)).toMatch(/Also: no chair\n/)
  })
})

describe('clonePoseCost', () => {
  it('is the model price plus both images sent, per megapixel', () => {
    const out = { width: 1536, height: 2048 }
    const photo = { width: 1000, height: 1000 }
    expect(clonePoseCost('nano-banana-pro', out, photo)).toBe(models['nano-banana-pro'].price(out))
    const mp = 1 + (MANNEQUIN_SIZE.width * MANNEQUIN_SIZE.height) / 1e6
    expect(clonePoseCost('dev', out, photo)).toBeCloseTo(models.dev.price(out) + 0.012 * mp)
  })
})

describe('the note and saving to my poses', () => {
  it('names the pose and what it rests on, as the custom poses do', () => {
    expect(noteOf(crouch)).toBe('Crouching, chin on hand · on the floor')
    expect(noteOf({ ...crouch, seat: 'block' })).toBe('Crouching, chin on hand · on a seat')
  })

  it('saves under the name, with the seat read back from the note', () => {
    const note = noteOf({ ...crouch, seat: 'chair' })
    expect(labelOfNote(note)).toBe('Crouching, chin on hand')
    expect(seatOfNote(note)).toBe('chair')
    expect(seatOfNote(undefined)).toBe('none')
    expect(labelOfNote(undefined)).toBe('Pose')
  })
})
