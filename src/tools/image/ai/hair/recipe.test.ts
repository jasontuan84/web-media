import { describe, expect, it } from 'vitest'
import {
  buildCloneHairPrompt,
  cloneHairCost,
  framingFor,
  type HairReading,
  labelOfNote,
  NO_READING,
  noteOf,
  parseReading,
  resolveFraming,
  sheetSize,
  titleFor,
  viewBox,
} from './recipe'

const reading: HairReading = {
  label: 'High ponytail',
  length: 'chest',
  style: 'Long straight black hair pulled back into a high ponytail that reaches the chest',
  front: 'From the front the hair is smooth over the head with no fringe.',
  side: 'In profile the ponytail leaves the crown and falls behind the shoulder.',
  back: 'From behind the ponytail hangs straight down the middle of the back.',
  profile: 'right',
  accessories: ['a red ribbon bow at the base of the ponytail'],
  holds: ['the ponytail is gathered at the crown'],
  remove: ['Earrings', 'sunglasses'],
}

describe('framing', () => {
  it('fits the hair’s length', () => {
    expect(framingFor('short')).toBe('head')
    expect(framingFor('shoulder')).toBe('head')
    expect(framingFor('chest')).toBe('bust')
    expect(framingFor('waist')).toBe('half')
    expect(framingFor('hip')).toBe('half')
  })

  it('is the chosen one, or the reading’s with Auto', () => {
    expect(resolveFraming('auto', reading)).toBe('bust')
    expect(resolveFraming('head', reading)).toBe('head')
    expect(resolveFraming('auto', { ...reading, length: 'hip' })).toBe('half')
    // Nothing read: the middle framing.
    expect(resolveFraming('auto', NO_READING)).toBe('bust')
  })
})

describe('sheetSize', () => {
  it('is wide, taller for longer hair, and divides into three views', () => {
    expect(sheetSize('head', '2k')).toMatchObject({ width: 2016, height: 1136, ratio: '16:9' })
    expect(sheetSize('bust', '2k')).toMatchObject({ width: 2016, height: 1344, ratio: '3:2' })
    expect(sheetSize('half', '2k')).toMatchObject({ width: 2016, height: 1520, ratio: '4:3' })
    for (const framing of ['head', 'bust', 'half'] as const)
      for (const res of ['1k', 'hd', '2k'] as const) {
        const { width, height } = sheetSize(framing, res)
        expect(width % 48).toBe(0)
        expect(height % 16).toBe(0)
        expect(width).toBeGreaterThan(height)
      }
  })

  it('cuts into three equal views', () => {
    const sheet = sheetSize('bust', '2k')
    expect([0, 1, 2].map((i) => viewBox(sheet, i))).toEqual([
      { x: 0, y: 0, width: 672, height: 1344 },
      { x: 672, y: 0, width: 672, height: 1344 },
      { x: 1344, y: 0, width: 672, height: 1344 },
    ])
  })
})

describe('parseReading', () => {
  it('reads the fields out of an answer with text around it', () => {
    const answer = `Here you go:\n\`\`\`json\n${JSON.stringify({
      ...reading,
      length: 'Waist',
      label: 'High ponytail.',
    })}\n\`\`\``
    expect(parseReading(answer)).toEqual({ ...reading, length: 'waist' })
  })

  it('falls back field by field, and gives up without a style', () => {
    expect(parseReading('{"style":"Short curls","length":"knee","profile":"up"}')).toMatchObject({
      label: 'Hairstyle',
      length: 'chest',
      profile: 'left',
      accessories: [],
      holds: [],
    })
    expect(parseReading('{"label":"Bob"}')).toBeUndefined()
    expect(parseReading('no json here')).toBeUndefined()
    expect(parseReading('{broken')).toBeUndefined()
  })
})

describe('buildCloneHairPrompt', () => {
  it('asks for one sheet of three views of the mannequin, last of the images', () => {
    const lines = buildCloneHairPrompt('female', 'bust', false, '', reading).split('\n')
    expect(lines[0]).toContain('Image 1 is a photo of a person')
    expect(lines[0]).toContain('Image 2 is a faceless glossy white mannequin')
    expect(lines[0]).toContain('front view, side view, back view')
    expect(lines.find((l) => l.startsWith('Left column'))).toContain(reading.front)
    expect(lines.find((l) => l.startsWith('Middle column'))).toContain(
      'its right side to the camera',
    )
    expect(lines.find((l) => l.startsWith('Right column'))).toContain(reading.back)
    expect(lines.join('\n')).toContain('down to the bottom of the ribs')
    expect(lines.join('\n')).toContain('slender feminine')
  })

  it('numbers the mannequin after every photo of the hair', () => {
    const prompt = buildCloneHairPrompt('male', 'head', false, '', reading, 3)
    expect(prompt).toContain('Images 1 to 3 are photos of the same person')
    expect(prompt).toContain('Image 4 is a faceless glossy white mannequin')
    expect(prompt).toContain('The mannequin is the one of image 4')
    expect(prompt).toContain('athletic masculine')
  })

  it('leaves the accessories out, and keeps what they held in shape', () => {
    const prompt = buildCloneHairPrompt('female', 'bust', false, '', reading)
    expect(prompt).toContain('No hair accessories')
    expect(prompt).toContain('the ponytail is gathered at the crown, held by a thin plain elastic')
    expect(prompt).not.toContain('red ribbon bow')
  })

  it('keeps the accessories when asked, if there are any', () => {
    const kept = buildCloneHairPrompt('female', 'bust', true, '', reading)
    expect(kept).toContain('Keep the hair accessories exactly as in the photo')
    expect(kept).toContain('a red ribbon bow at the base of the ponytail')
    expect(kept).not.toContain('No hair accessories')
    const none = buildCloneHairPrompt('female', 'bust', true, '', { ...reading, accessories: [] })
    expect(none).toContain('No hair accessories')
  })

  it('names what else to leave out once, and adds the details', () => {
    const prompt = buildCloneHairPrompt('female', 'half', false, '  the hair in black ', reading)
    expect(prompt).toContain('no earrings')
    expect(prompt.match(/no glasses/g)).toHaveLength(1)
    expect(prompt).toContain('no sunglasses')
    expect(prompt).toContain('Also: the hair in black')
    expect(buildCloneHairPrompt('female', 'half', false, '   ', reading)).not.toContain('Also:')
  })

  it('leaves the hair to the photo without a reading', () => {
    const prompt = buildCloneHairPrompt('female', 'bust', false)
    expect(prompt).toContain('exactly the hairstyle of the first image')
    expect(prompt).toContain('its left side to the camera')
  })
})

describe('notes, titles and cost', () => {
  it('names a result by its style, length and framing', () => {
    expect(noteOf(reading, 'bust', false)).toBe('High ponytail · to the chest · bust')
    expect(noteOf(reading, 'half', true)).toBe(
      'High ponytail · to the chest · half body · with accessories',
    )
    expect(labelOfNote('High ponytail · to the chest · bust')).toBe('High ponytail')
    expect(labelOfNote(undefined)).toBe('Hairstyle')
    expect(titleFor('female', 'High ponytail')).toBe('High ponytail on a female mannequin')
    expect(titleFor('male', NO_READING.label)).toBe('Hairstyle on a male mannequin')
  })

  it('costs more with every photo sent, on a model billed for them', () => {
    const size = sheetSize('bust', '2k')
    const photo = { width: 1152, height: 1536 }
    const one = cloneHairCost('dev', size, [photo])
    expect(one).toBeGreaterThan(0)
    expect(cloneHairCost('dev', size, [photo, photo])).toBeGreaterThan(one)
  })
})
