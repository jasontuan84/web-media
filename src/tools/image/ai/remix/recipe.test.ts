import { describe, expect, it } from 'vitest'
import {
  buildBlendPrompt,
  buildRemixPrompt,
  canKeepOriginal,
  imageNumbers,
  keptSize,
  outputSize,
  ratioLabel,
  recipeLines,
  remixCost,
  remixSize,
  remixSteps,
  remixTitle,
  type SwapRole,
} from './recipe'

const swaps = (...roles: SwapRole[]) => new Set(roles)

describe('image numbers', () => {
  it('keep the template as image 1, then person and outfit; the setting is never sent', () => {
    expect(imageNumbers(swaps('person', 'outfit', 'setting'))).toEqual({ person: 2, outfit: 3 })
    expect(imageNumbers(swaps('setting', 'person'))).toEqual({ person: 2 })
    expect(imageNumbers(swaps('outfit'))).toEqual({ outfit: 2 })
  })
})

describe('steps', () => {
  it('swap on the template, then cut out and blend only for a setting', () => {
    expect(remixSteps(swaps('person'))).toEqual(['swap'])
    expect(remixSteps(swaps('person', 'outfit'))).toEqual(['swap'])
    expect(remixSteps(swaps('person', 'outfit', 'setting'))).toEqual(['swap', 'cutout', 'blend'])
    expect(remixSteps(swaps('outfit', 'setting'))).toEqual(['swap', 'cutout', 'blend'])
    expect(remixSteps(swaps('setting'))).toEqual(['cutout', 'blend'])
    expect(remixSteps(swaps('setting'), 'golden hour')).toEqual(['cutout', 'blend'])
    expect(remixSteps(swaps(), 'add sunglasses')).toEqual(['swap'])
    expect(remixSteps(swaps())).toEqual([])
  })

  it('keep the template only for an outfit swap, and only when asked', () => {
    expect(remixSteps(swaps('outfit'), '', true)).toEqual(['swap', 'keep'])
    expect(remixSteps(swaps('outfit'), 'red lipstick', true)).toEqual(['swap', 'keep'])
    expect(remixSteps(swaps('outfit'))).toEqual(['swap'])
    expect(remixSteps(swaps('person', 'outfit'), '', true)).toEqual(['swap'])
    expect(remixSteps(swaps('outfit', 'setting'), '', true)).toEqual(['swap', 'cutout', 'blend'])
    expect(canKeepOriginal(swaps('outfit'))).toBe(true)
    expect(canKeepOriginal(swaps('person'))).toBe(false)
  })

  it('a kept run has the template’s own size', () => {
    expect(keptSize(1025, 1536)).toMatchObject({ width: 1025, height: 1536, label: 'Original 2:3' })
  })

  it('a height reshapes the body: the swap step runs, the template is not kept', () => {
    expect(remixSteps(swaps('outfit'), 'nữ, cao 1m75', true)).toEqual(['swap'])
    expect(canKeepOriginal(swaps('outfit'), '175cm')).toBe(false)
    expect(remixSteps(swaps('setting'), '175cm')).toEqual(['swap', 'cutout', 'blend'])
  })

  it('sends a height as proportions, and lets the body change size in the frame', () => {
    const prompt = buildRemixPrompt(swaps('outfit'), 'nữ, cao 1m75')
    expect(prompt).toContain('Head-to-body ratio')
    expect(prompt).toContain('Only their body takes the proportions below')
    expect(prompt).not.toContain('at the same place and size')
    // With a setting the details go to the blend step, the proportions still to the swap.
    expect(buildRemixPrompt(swaps('setting'), '', '175cm')).toContain('Head-to-body ratio')
    expect(buildRemixPrompt(swaps('outfit'))).not.toContain('Head-to-body')
  })

  it('price every FLUX.2 step: output plus inputs', () => {
    const out = { width: 1000, height: 1000 }
    const inputs = [out, out]
    expect(remixCost('turbo', ['swap'], out, inputs)).toBeCloseTo(0.008 + 0.016)
    expect(remixCost('turbo', ['cutout', 'blend'], out, inputs)).toBeCloseTo(0.008 + 0.008)
    expect(remixCost('turbo', ['swap', 'cutout', 'blend'], out, inputs)).toBeCloseTo(0.04)
  })
})

describe('swap prompt', () => {
  it('with only a person, swaps face, hair and body and keeps everything else', () => {
    const prompt = buildRemixPrompt(swaps('person'))
    expect(prompt).toContain('with the person of image 2 in place of the person in it')
    expect(prompt).not.toContain('Edit image 1')
    expect(prompt).toContain('IDENTITY: the person is the one in image 2')
    expect(prompt).toContain('every mole, freckle or mark')
    expect(prompt).toContain('makeup of image 2')
    expect(prompt).toContain('Show the facial expression of image 1 on this face')
    expect(prompt).toContain('HAIR: copy the hair of image 2 exactly')
    expect(prompt).toContain('Do not keep the hairstyle of image 1')
    expect(prompt).toContain('BODY: the build of the person in image 2')
    expect(prompt).toContain('Keep the clothes, shoes, bags and jewellery of image 1 unchanged.')
    expect(prompt).toContain('Keep the background, setting and props of image 1 unchanged.')
    expect(prompt).not.toContain('image 3')
    expect(prompt).not.toContain('BODY PROPORTIONS')
  })

  it('takes a picked character’s height for the body, unless the details give one', () => {
    const prompt = buildRemixPrompt(swaps('person'), '', '', { cm: 165, gender: 'female' })
    expect(prompt).toContain('at the proportions below')
    expect(prompt).toContain('Height: 165 cm, shown only through proportions (female)')
    expect(buildRemixPrompt(swaps('person'), '180 cm', '180 cm', { cm: 165 })).toContain(
      'Height: 180 cm',
    )
    // Without a new person, the template's own body stays.
    expect(buildRemixPrompt(swaps('outfit'), '', '', { cm: 165 })).not.toContain('BODY PROPORTIONS')
  })

  it('lists a picked character’s height as coming from the person', () => {
    const line = recipeLines(swaps('person'), false, '', { cm: 165 }).find((l) =>
      l.what.startsWith('Body proportions'),
    )
    expect(line).toEqual({ what: 'Body proportions for 165 cm', from: 'person' })
    expect(
      recipeLines(swaps('person'), false, '170cm', { cm: 165 }).find((l) =>
        l.what.startsWith('Body proportions'),
      ),
    ).toEqual({ what: 'Body proportions for 170 cm', from: 'details' })
  })

  it('with a person and an outfit, leaves hair accessories with the old hair', () => {
    expect(buildRemixPrompt(swaps('person', 'outfit'))).toContain(
      'hair accessories go with the old hair',
    )
    expect(buildRemixPrompt(swaps('outfit'))).not.toContain('hair accessories')
  })

  it('with only an outfit, keeps the person and the background', () => {
    const prompt = buildRemixPrompt(swaps('outfit'))
    expect(prompt).toContain('Keep the person in image 1 as they are')
    expect(prompt).toContain('outfit from image 2')
    expect(prompt).toContain('Keep the background')
  })

  it('never mentions the setting image, even when one is set', () => {
    const prompt = buildRemixPrompt(swaps('person', 'outfit', 'setting'))
    expect(prompt).toContain('person in image 2')
    expect(prompt).toContain('outfit from image 3')
    expect(prompt).not.toContain('image 4')
    expect(prompt).toContain('Keep the background')
  })

  it('always keeps the template’s camera, light, pose and expression', () => {
    const first = buildRemixPrompt(swaps('person', 'outfit')).split('\n')[0]
    for (const word of ['composition', 'camera angle', 'lighting', 'pose', 'facial expression'])
      expect(first).toContain(word)
  })

  it('adds the user’s details last, before the quality line', () => {
    const lines = buildRemixPrompt(swaps('outfit'), '  add sunglasses ').split('\n')
    expect(lines.at(-2)).toBe('Also: add sunglasses')
    expect(buildRemixPrompt(swaps('outfit'), '   ')).not.toContain('Also:')
  })
})

describe('blend prompt', () => {
  it('keeps the person and the background, and only matches them', () => {
    const prompt = buildBlendPrompt()
    expect(prompt).toContain('composite')
    expect(prompt).toContain('Do not move, turn, resize or redraw them')
    expect(prompt).toContain('Keep the background')
    expect(prompt).toContain('light direction')
    expect(buildBlendPrompt('golden hour').split('\n').at(-2)).toBe('Also: golden hour')
  })
})

describe('recipe and title', () => {
  it('say where each part of the result comes from', () => {
    const lines = recipeLines(swaps('outfit'))
    expect(lines.find((l) => l.what === 'Outfit')?.from).toBe('outfit')
    expect(lines.find((l) => l.what === 'Face, hair & body')?.from).toBe('template')
    expect(lines.find((l) => l.what === 'Pose & expression')?.from).toBe('template')
  })

  it('names the swaps', () => {
    expect(remixTitle(swaps('person'))).toBe('Swap person')
    expect(remixTitle(swaps('person', 'outfit'))).toBe('Swap person and outfit')
    expect(remixTitle(swaps('setting', 'person', 'outfit'))).toBe('Swap person, outfit and setting')
    expect(remixTitle(swaps(), 'make it night')).toBe('make it night')
  })
})

describe('output size', () => {
  it('keeps the template’s shape with the chosen longest side', () => {
    expect(outputSize(3024, 4032, '2k')).toEqual({ width: 1536, height: 2048 })
    expect(outputSize(1080, 1920, 'hd')).toEqual({ width: 864, height: 1536 })
    expect(outputSize(1920, 1080, '1k')).toEqual({ width: 1024, height: 576 })
    expect(outputSize(800, 800, '2k')).toEqual({ width: 2048, height: 2048 })
  })

  it('uses multiples of 16 and never goes under 512', () => {
    const { width, height } = outputSize(1000, 3000, '1k')
    expect(width).toBe(512)
    expect(height).toBe(1024)
    const odd = outputSize(1234, 987, 'hd')
    expect(odd.width % 16).toBe(0)
    expect(odd.height % 16).toBe(0)
  })

  it('labels the shape', () => {
    expect(ratioLabel(1536, 2048)).toBe('3:4')
    expect(ratioLabel(864, 1536)).toBe('9:16')
    expect(ratioLabel(1000, 300)).toBe('3.33:1')
    expect(remixSize(1080, 1920, 'hd').label).toBe('HD 9:16')
  })
})
