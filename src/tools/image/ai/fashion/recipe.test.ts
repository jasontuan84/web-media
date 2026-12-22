import { describe, expect, it } from 'vitest'
import { models } from '../prompt/options'
import {
  buildFlatLayPrompt,
  buildMannequinPrompt,
  cleanHeight,
  cleanHeights,
  DEFAULT_HEIGHTS,
  extractCost,
  extractSize,
  flatLayCost,
  flatLaySize,
  mannequinProportions,
  noteOfOutfit,
  parseOutfit,
  titleFor,
} from './recipe'

describe('flatLaySize', () => {
  it('keeps the longest side and the shape, in multiples of 16', () => {
    expect(flatLaySize('2:3', '2k')).toMatchObject({ width: 1360, height: 2048, ratio: '2:3' })
    expect(flatLaySize('3:4', 'hd')).toMatchObject({ width: 1152, height: 1536 })
    expect(flatLaySize('1:1', '1k')).toMatchObject({ width: 1024, height: 1024 })
  })
})

describe('buildFlatLayPrompt', () => {
  it('asks for a grey flat lay with no person and no text', () => {
    const prompt = buildFlatLayPrompt()
    expect(prompt).toMatch(/flat lay/)
    expect(prompt).toMatch(/No person/)
    expect(prompt).toMatch(/light neutral grey/)
    expect(prompt).toMatch(/no text anywhere/i)
    expect(prompt).not.toMatch(/Also:/)
  })

  it('adds the details, trimmed', () => {
    expect(buildFlatLayPrompt('  leave out the bag ')).toMatch(/Also: leave out the bag\n/)
  })
})

describe('flatLayCost', () => {
  it('is the model price plus the photo sent, per megapixel', () => {
    const out = { width: 1360, height: 2048 }
    const photo = { width: 1000, height: 1000 }
    expect(flatLayCost('nano-banana-pro', out, photo)).toBe(models['nano-banana-pro'].price(out))
    expect(flatLayCost('dev', out, photo)).toBeCloseTo(models.dev.price(out) + 0.012)
  })
})

describe('mannequin mode', () => {
  const answer = `Here: {"subject":"the woman","items":[
    {"role":"Shoes","text":"white lace-up leather sneakers."},
    {"role":"outer layer","text":"heather grey fleece zip-up hoodie, worn open, slipped off the shoulder on the right side of the frame"},
    {"role":"Bag","text":"black leather bag hanging at the hip on the right side of the frame"},
    {"role":"Cape","text":"red wool cape"},
    {"role":"Bottom","text":""}],
    "handheld":["phone"],"background":["brick wall","street"],"bagInHand":false,"label":"Grey hoodie look."}`

  it('reads the outfit, in the prompt order, dropping empty items', () => {
    const reading = parseOutfit(answer)
    expect(reading?.items.map((i) => i.role)).toEqual(['Outer layer', 'Shoes', 'Bag', 'Other'])
    expect(reading?.items[1].text).toBe('white lace-up leather sneakers')
    expect(reading?.label).toBe('Grey hoodie look')
    expect(parseOutfit('{"items":[]}')).toBeUndefined()
    expect(parseOutfit('no json')).toBeUndefined()
  })

  it('dresses the mannequin of image 1 in the outfit of image 2', () => {
    const reading = parseOutfit(answer)
    const prompt = buildMannequinPrompt('female', 'tuck in the top', reading)
    expect(prompt).toMatch(
      /^Edit the first image: dress the glossy white faceless slender feminine/,
    )
    expect(prompt).toMatch(/worn by the woman in the second image/)
    expect(prompt).toMatch(/- Outer layer: heather grey fleece/)
    expect(prompt).toMatch(/- Bag: black leather bag .*, not held in the hand\./)
    expect(prompt).toMatch(/the shoes stand firmly on the grey floor/)
    expect(prompt).toMatch(/No hair, face, human skin, phone, brick wall, street, text/)
    expect(prompt).toMatch(/Also: tuck in the top\n/)
    expect(prompt).toMatch(/Photorealistic product photography\.$/)
  })

  it('keeps the bare feet when there are no shoes, and works without a reading', () => {
    const barefoot = buildMannequinPrompt('male', '', {
      subject: 'the man',
      items: [{ role: 'Top', text: 'black t-shirt' }],
      handheld: [],
      background: [],
      bagInHand: false,
      label: 'Tee',
    })
    expect(barefoot).toMatch(/athletic masculine/)
    expect(barefoot).toMatch(/bare feet/)
    const plain = buildMannequinPrompt('female')
    expect(plain).toMatch(/every garment, the shoes and every accessory/)
    expect(plain).toMatch(/the original background/)
  })

  it('sizes and prices: the mannequin shape, plus the mannequin image', () => {
    expect(extractSize('mannequin', '1:1', '2k')).toMatchObject({ width: 1280, height: 2048 })
    expect(extractSize('flatlay', '1:1', '1k')).toMatchObject({ width: 1024, height: 1024 })
    const out = { width: 1280, height: 2048 }
    const photo = { width: 1000, height: 1000 }
    expect(extractCost('mannequin', 'dev', out, photo)).toBeGreaterThan(
      extractCost('flatlay', 'dev', out, photo),
    )
    expect(titleFor('mannequin', 'male')).toBe('Outfit on a male mannequin')
    expect(titleFor('flatlay', 'female')).toBe('Fashion flat lay')
  })
})

describe('mannequin height', () => {
  it('defaults to tall fashion-model heights and checks saved ones', () => {
    expect(DEFAULT_HEIGHTS).toEqual({ female: 175, male: 192 })
    expect(cleanHeights(undefined)).toEqual({ female: 175, male: 192 })
    expect(cleanHeights({ female: 160.4, male: '185' })).toEqual({ female: 160, male: 185 })
    expect(cleanHeight(90, 'male')).toBe(192)
    expect(cleanHeight('abc', 'female')).toBe(175)
  })

  it('says the height as proportions in the prompt, and on the result', () => {
    const prompt = buildMannequinPrompt('female', '', undefined, 175)
    expect(prompt).toMatch(/The mannequin is 175 cm tall, shown through its proportions/)
    expect(prompt).toMatch(/about 8 head lengths tall/)
    expect(prompt).toMatch(/its exact body proportions and height/)
    expect(buildMannequinPrompt('male')).toMatch(/192 cm tall/)
    expect(noteOfOutfit(undefined, 192)).toBe('192 cm')
    expect(
      noteOfOutfit(
        { subject: '', items: [], handheld: [], background: [], bagInHand: false, label: 'Look' },
        175,
      ),
    ).toBe('Look · 175 cm')
  })

  it('a shorter mannequin has fewer head lengths', () => {
    expect(mannequinProportions(155, 'female').heads).toBeLessThan(
      mannequinProportions(175, 'female').heads,
    )
  })
})
