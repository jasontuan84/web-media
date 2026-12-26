import { describe, expect, it } from 'vitest'
import {
  buildLocalCharacterPrompt,
  buildLocalRefinePrompt,
  estimateTokens,
  LOCAL_BUDGET,
} from './localPrompt'
import { OWN_SIDES, type PosePick, type RefPick } from './refs'
import { buildCharacterPrompt, type CharacterSpec, planImages } from './spec'

const adult: CharacterSpec = {
  cm: 170,
  age: 25,
  gender: 'female',
  framing: 'full',
  angle: 0,
  turnaround: false,
  expression: 'smile',
  description: '',
}

const pose: PosePick = {
  gender: 'female',
  set: 'standing',
  n: 3,
  label: 'Hand on hip',
  seat: 'chair',
  detail: `${OWN_SIDES} The right hand rests on the right hip, the elbow out to the side. The left arm hangs loose. The weight is on the left leg, the right knee bent a little and the right foot turned out. The head tilts slightly to the left. The shoulders are level and the torso is upright, turned a little to the right of the camera.`,
}

const face: RefPick = {
  gender: 'female',
  set: 'faces',
  n: 2,
  label: 'Wink',
  detail:
    'The left eye is shut in a wink, the right eye open and looking ahead. The mouth is closed in a lopsided smile, its right corner higher. The right eyebrow is raised.',
}

// Longer than a description may be: the worst the form can send, in Vietnamese.
const long =
  'Cô gái có làn da trắng mịn, tóc đen dài ngang lưng, mắt nâu to tròn, đeo kính gọng tròn, cầm @guitar và đứng cạnh @xe-may trong ánh nắng chiều. '.repeat(
    7,
  )

const everything = () => {
  const spec = { ...adult, pose, face, description: long }
  const { numbers } = planImages({
    spec,
    character: {},
    outfit: {},
    setting: {},
    objects: [{ name: 'guitar' }, { name: 'xe-may' }],
  })
  return { spec, numbers }
}

describe('the character prompt of the local service', () => {
  it('is a fraction of the cloud prompt and says the same request', () => {
    const { numbers } = planImages({ spec: adult })
    const local = buildLocalCharacterPrompt(adult, numbers)
    expect(local.length).toBeLessThan(buildCharacterPrompt(adult, numbers).length / 3)
    expect(estimateTokens(local)).toBeLessThanOrEqual(LOCAL_BUDGET)
    for (const words of [
      'full-length photo of a 25-year-old woman, 170 cm tall',
      'red letters "QT"',
      'Front view',
      'head to soles',
      'closed-mouth smile',
      'grey studio backdrop',
      `Image ${numbers.guide} is a grey mannequin`,
    ])
      expect(local).toContain(words)
  })

  it('names every image a run sends, by its number', () => {
    const { spec, numbers } = everything()
    const local = buildLocalCharacterPrompt({ ...spec, description: 'holding @guitar' }, numbers)
    const sent = [
      numbers.character,
      numbers.outfit,
      numbers.setting,
      numbers.pose,
      numbers.face,
      ...(numbers.objects ?? []).map((o) => o.n),
    ]
    for (const n of sent) expect(local).toContain(`image ${n}`)
    expect(local).toContain(`holding the guitar (image ${numbers.objects?.[0].n})`)
    expect(local).toContain('sitting on a plain chair')
    expect(local).not.toContain(OWN_SIDES)
  })

  it('fits what the model reads, whatever the form holds', () => {
    const { spec, numbers } = everything()
    const local = buildLocalCharacterPrompt(spec, numbers)
    expect(estimateTokens(local)).toBeLessThanOrEqual(LOCAL_BUDGET)
    // What cannot be left out is still there, after the description was cut short.
    expect(local).toContain(`the pose of the white mannequin in image ${numbers.pose}`)
    expect(local).toContain(`the outfit of image ${numbers.outfit}`)
    expect(local).toContain(`The background is the place of image ${numbers.setting}`)
    expect(local).toContain('Cô gái có làn da trắng mịn')
    expect(local).toContain('…')
    // The words of the pose are the first to go: the image shows it.
    expect(local).not.toContain('The pose: ')
  })

  it('keeps a child modest when room runs out', () => {
    const { spec, numbers } = everything()
    const local = buildLocalCharacterPrompt({ ...spec, age: 10, cm: 138 }, numbers)
    expect(local).toContain('age-appropriate and modest')
    expect(local).toContain('a 10-year-old girl')
  })

  it('lays out a turnaround sheet, and shows a back view without a face', () => {
    const sheet = buildLocalCharacterPrompt({ ...adult, turnaround: true })
    expect(sheet).toContain('turnaround sheet')
    expect(sheet).not.toContain('Front view,')
    const back = buildLocalCharacterPrompt({ ...adult, angle: 180 })
    expect(back).toContain('Back view')
    expect(back).not.toContain('smile')
  })

  it('wears the hair photo, not the hair of the character photo or the outfit', () => {
    const { numbers } = planImages({ spec: adult, character: {}, hair: {}, outfit: {} })
    const prompt = buildLocalCharacterPrompt(adult, numbers)
    expect(prompt).toContain('Their hair is exactly the hairstyle of image 2')
    expect(prompt).toContain('every hair accessory in the same place')
    expect(prompt).toContain('the same face, skin and marks, not beautified')
    expect(prompt).not.toContain('its hairstyle if its head has hair')
    const refined = buildLocalRefinePrompt(
      adult,
      planImages({ spec: adult, result: {}, character: {}, hair: {} }).numbers,
    )
    expect(refined).toContain('If the face drifted, bring it back to the person in image 2')
    expect(refined).toContain('Image 3 is the hairstyle worn')
    // Without a hair photo, as before.
    const plain = buildLocalCharacterPrompt(
      adult,
      planImages({ spec: adult, character: {}, outfit: {} }).numbers,
    )
    expect(plain).toContain('skin, marks and hair')
    expect(plain).toContain('its hairstyle if its head has hair')
  })

  it('refines in few words too', () => {
    const { numbers } = planImages({ spec: adult, result: {}, character: {}, outfit: {} })
    const local = buildLocalRefinePrompt(adult, numbers)
    expect(local).toContain(`Refine the person in image ${numbers.result}`)
    expect(local).toContain(`the person in image ${numbers.character}`)
    expect(estimateTokens(local)).toBeLessThanOrEqual(LOCAL_BUDGET)
  })
})

describe('the token estimate', () => {
  it('counts accented words dearer than plain English', () => {
    expect(estimateTokens('a red fox in the snow')).toBe(6)
    expect(estimateTokens('làn da trắng mịn')).toBeGreaterThan(estimateTokens('fair smooth skin'))
    expect(estimateTokens('image 12.')).toBe(4)
  })
})
