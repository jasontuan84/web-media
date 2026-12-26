import { describe, expect, it } from 'vitest'
import { bodyProportions, typicalHeight } from '../remix/body'
import { figureBands, fitFigure, MANNEQUINS, mannequinFor } from './figure'
import {
  customPick,
  freshPick,
  labelFrom,
  type PosePick,
  pickExpression,
  pickPose,
  pickTitle,
  refSets,
  refSize,
  refUrl,
  withLiveDetail,
} from './refs'
import {
  askedProportions,
  buildCharacterPrompt,
  buildOf,
  buildRefinePrompt,
  type CharacterSpec,
  characterSize,
  characterTitle,
  closeShot,
  defaultOutfit,
  describesSkin,
  expandTags,
  faceHidden,
  HEAD_OVERSHOOT,
  hairLine,
  hairReminder,
  isSideView,
  missingInput,
  normalizeAngle,
  outfitLine,
  outfitReminder,
  personWords,
  planImages,
  poseLine,
  poseOf,
  proportionsOf,
  skinWords,
  snapAngle,
  tagName,
  tagsIn,
  uniqueTag,
  usesGuide,
  viewOf,
} from './spec'

const adult: CharacterSpec = {
  cm: 170,
  age: 25,
  gender: 'female',
  framing: 'full',
  angle: 0,
  turnaround: false,
  expression: 'neutral',
  description: '',
}

describe('proportions by age', () => {
  it('keeps adults exactly as before', () => {
    expect(bodyProportions(175, 'male', 30)).toEqual(bodyProportions(175, 'male'))
    expect(bodyProportions(162, 'female', 18).heads).toBe(7.5)
  })

  it('gives a toddler a big head and short legs', () => {
    const p = bodyProportions(87, 'male', 2)
    expect(p.heads).toBe(4.5)
    expect(p.legShare).toBeCloseTo(0.4, 2)
    expect(p.age).toBe(2)
  })

  it('grows toward the adult build with age', () => {
    const heads = [3, 6, 10, 14, 17].map((age) => {
      const { mean } = typicalHeight(age, 'female')
      return bodyProportions(mean, 'female', age).heads
    })
    for (let i = 1; i < heads.length; i++) expect(heads[i]).toBeGreaterThan(heads[i - 1])
    expect(heads[heads.length - 1]).toBeLessThanOrEqual(7.5)
  })

  it('nudges a tall child, within limits', () => {
    const usual = bodyProportions(128, 'female', 8)
    const tall = bodyProportions(140, 'female', 8)
    const extreme = bodyProportions(200, 'female', 8)
    expect(tall.heads).toBeGreaterThan(usual.heads)
    expect(extreme.heads).toBeLessThanOrEqual(usual.heads + 0.75)
    expect(extreme.legShare).toBeLessThanOrEqual(0.5)
  })

  it('widens boys’ shoulders only from puberty', () => {
    expect(bodyProportions(128, 'male', 8).shoulderShare).toBe(
      bodyProportions(127, 'female', 8).shoulderShare,
    )
    expect(bodyProportions(173, 'male', 16).shoulderShare).toBeGreaterThan(
      bodyProportions(162, 'female', 16).shoulderShare,
    )
  })
})

describe('view angle', () => {
  it('snaps near the special angles and keeps others', () => {
    expect(snapAngle(8)).toBe(0)
    expect(snapAngle(52)).toBe(45)
    expect(snapAngle(-97)).toBe(-90)
    expect(snapAngle(60)).toBe(60)
    expect(snapAngle(-178)).toBe(180)
    expect(normalizeAngle(270)).toBe(-90)
    expect(normalizeAngle(-180)).toBe(180)
  })

  it('names the view and the side the person faces', () => {
    expect(viewOf(0).name).toBe('Front')
    expect(viewOf(180).name).toBe('Back')
    expect(viewOf(90).name).toBe('Profile · facing right')
    expect(viewOf(-45).name).toBe('¾ front · facing left')
    expect(viewOf(60).name).toBe('Turned 60° right')
    expect(viewOf(-90).prompt).toContain('left edge')
    expect(viewOf(180).prompt).toContain('face is not visible')
    expect(viewOf(45).prompt).toContain(
      "point toward the right edge of the image (the viewer's right)",
    )
    expect(viewOf(45).prompt).toContain(
      'their right shoulder, arm, hip and cheek) is nearer the camera',
    )
    expect(viewOf(-90).prompt).toContain('their left shoulder')
    expect(viewOf(0).prompt).not.toContain('Do not mirror')
  })
})

describe('form checks', () => {
  it('asks for height, age and gender in turn', () => {
    expect(missingInput({})).toMatch(/height/)
    expect(missingInput({ cm: 30 })).toMatch(/between/)
    expect(missingInput({ cm: 170 })).toMatch(/age/)
    expect(missingInput({ cm: 170, age: 1 })).toMatch(/between/)
    expect(missingInput({ cm: 170, age: 25 })).toMatch(/gender/)
    expect(missingInput({ cm: 170, age: 25, gender: 'male' })).toBeNull()
  })
})

describe('prompt', () => {
  it('describes the person, body, outfit, view, framing and the fixed backdrop', () => {
    const prompt = buildCharacterPrompt({ ...adult, expression: 'smile' })
    expect(prompt).toContain('a 25-year-old woman')
    expect(prompt).toContain('170 cm tall')
    // 7.75 heads at 170 cm, asked a little smaller-headed: see askedProportions.
    expect(prompt).toContain('1:8.25')
    expect(prompt).toContain('1/8.25 of the height and no more')
    expect(prompt).toContain('hair volume does not count')
    expect(prompt).toContain('"QT"')
    expect(prompt).toContain('fitted short shorts')
    expect(prompt).toContain('Front view')
    expect(prompt).toContain('Full-body shot')
    expect(prompt).toContain('closed-mouth smile')
    expect(prompt).toContain('medium-grey studio backdrop')
    expect(prompt).toContain('135 mm')
    expect(prompt).toContain('camera at waist height')
    expect(prompt).not.toContain('IDENTITY')
  })

  it("asks an adult's head smaller in a full-body picture, by what the model adds", () => {
    const woman = { cm: 175, age: 24, gender: 'female' as const }
    const own = proportionsOf(woman)
    const asked = askedProportions(woman)
    expect(own.heads).toBe(8)
    expect(asked.heads).toBe(8.5)
    expect(asked.headCm).toBe(20.6)
    // The legs and shoulders stay the person's own.
    expect(asked.legShare).toBe(own.legShare)
    expect(asked.legCm).toBe(own.legCm)
    expect(asked.shoulderCm).toBe(own.shoulderCm)
    // What comes out, if the head is again 7% longer than asked: about 8 heads.
    expect(asked.heads / HEAD_OVERSHOOT).toBeCloseTo(own.heads, 0)
    // Nothing was measured on children: they keep their own.
    const child = { cm: 127, age: 8, gender: 'female' as const }
    expect(askedProportions(child).heads).toBe(proportionsOf(child).heads)
    // The words and the guide say the same; a half-body shot keeps the person's own head.
    const full = buildCharacterPrompt({ ...adult, ...woman })
    expect(full).toContain('the head is 20.6 cm, 1/8.5 of the height')
    expect(full).toContain('Legs: floor to crotch 48% of the height (about 84 cm)')
    const half = buildCharacterPrompt({ ...adult, ...woman, framing: 'half' })
    expect(half).toContain('the head is 21.9 cm, 1/8 of')
  })

  it('tells the bald, barefoot guide from a person with hair and shoes', () => {
    const spec = { ...adult, cm: 175, age: 24 }
    const { numbers } = planImages({ spec, character: {} })
    const prompt = buildCharacterPrompt(spec, numbers)
    expect(prompt).toContain('PROPORTION GUIDE: image 2')
    expect(prompt).toContain('the hair rises above that line')
    expect(prompt).toContain('the soles of the shoes come below them')
    expect(prompt).toContain('do not draw the head bigger to show it')
  })

  it('names the build from the height for the age and gender', () => {
    expect(buildOf(175, 24, 'female')).toBe('tall')
    expect(buildOf(162, 24, 'female')).toBe('average')
    expect(buildOf(150, 24, 'female')).toBe('petite')
    expect(buildOf(175, 24, 'male')).toBe('average')
    const tall = buildCharacterPrompt({ ...adult, cm: 175, age: 24 })
    expect(tall).toContain('fashion-model physique')
    expect(tall).toContain('Head-to-body ratio 1:8.5:')
    expect(tall).toContain('realistic female pelvis')
    expect(tall).toContain('in every image, view, pose and outfit')
    expect(tall).not.toContain('Landmarks')
    const child = buildCharacterPrompt({ ...adult, cm: 160, age: 10 })
    expect(child).not.toContain('model physique')
    expect(child).toContain('age-appropriate 10-year-old anatomy')
  })

  it('refines a result: keeps the picture, fixes the body, no lines', () => {
    const plan = { spec: adult, result: {}, character: {} }
    const { order, numbers } = planImages(plan)
    expect(order.map((o) => o.role)).toEqual(['result', 'character', 'guide'])
    const prompt = buildRefinePrompt(adult, numbers)
    expect(prompt).toContain('Refine the person in image 1')
    expect(prompt).toContain('Change only the anatomy')
    expect(prompt).toContain('bring them back to the person in image 2')
    expect(prompt).toContain('image 3 is a grey mannequin')
    expect(prompt).toContain('keep the pose and view of image 1')
    expect(prompt).not.toContain('view below')
    expect(prompt).toContain('a real 170 cm tall 25-year-old woman')
    expect(prompt).toContain('no text or lines')
    expect(prompt).toContain('no measuring lines, rulers, numbers or labels')
    expect(prompt).toContain('not a mannequin or a doll')
    expect(prompt).toContain('soft-tissue')
  })

  it('dresses children in the relaxed set and keeps it modest', () => {
    const prompt = buildCharacterPrompt({ ...adult, cm: 128, age: 8 })
    expect(prompt).toContain('an 8-year-old girl')
    expect(prompt).toContain('knee-length shorts')
    expect(prompt).not.toContain('short shorts')
    expect(prompt).toContain('age-appropriate')
    expect(prompt).not.toMatch(/\bbust\b/)
    expect(defaultOutfit(17).prompt).toContain('knee-length')
    expect(defaultOutfit(18).prompt).toContain('short shorts')
  })

  it('numbers the photos and the guide as they are sent', () => {
    const plan = { spec: adult, character: {} as never, outfit: {} as never }
    const { order, numbers } = planImages(plan)
    expect(order.map((o) => o.role)).toEqual(['character', 'outfit', 'guide'])
    const prompt = buildCharacterPrompt(adult, numbers)
    expect(prompt).toContain('the one in image 1')
    expect(prompt).toContain('the parting and its side')
    expect(prompt).toContain('every mole')
    expect(prompt).toContain('outfit from image 2')
    expect(prompt).toContain('not a similar outfit of the same style')
    expect(prompt).toContain('layer by layer')
    expect(prompt).toContain('leave out any mannequin, dress form or hanger')
    expect(prompt).not.toContain('fitted to their body')
    expect(prompt).toContain('train spreads on the floor')
    expect(outfitLine(1, { framing: 'half', turnaround: false })).not.toContain('train spreads')
    expect(prompt).toContain('image 3 is a grey mannequin')
  })

  it('holds the outfit: shoes, accessories, logos, and nothing invented', () => {
    const { numbers } = planImages({ spec: adult, character: {}, outfit: {} })
    const prompt = buildCharacterPrompt(adult, numbers)
    expect(prompt).toContain('the same garments, shoes and accessories')
    expect(prompt).toContain('The shoes are part of the outfit: copy them exactly')
    expect(prompt).toContain('the belt, bag, gloves, scarf, hat, glasses, watch and jewellery')
    // A logo on a shoe or a print on a shirt stays; only what lies over the photo goes.
    expect(prompt).toContain(
      'A logo, lettering or print that is on a garment, shoe or bag belongs to it',
    )
    expect(prompt).not.toMatch(/ignore any[^.]*logo/)
    expect(prompt).toContain('watermark, caption or text laid over the photo')
    expect(prompt).toContain('with no new garment, pattern, logo or ornament invented')
    expect(prompt).toContain('The outfit comes from image 2 alone')
    // Said again at the end, before the framing.
    expect(prompt.split('\n\n').at(-1)).toBe(outfitReminder(2, adult))
    expect(outfitReminder(2, adult)).toContain('garments, shoes and accessories of image 2')
    const half = { framing: 'half', turnaround: false } as const
    expect(outfitLine(1, half)).not.toMatch(/shoes/)
    expect(outfitReminder(1, half)).not.toMatch(/shoes/)
    const posedHalf = buildCharacterPrompt({ ...adult, framing: 'half' }, numbers).split('\n\n')
    expect(posedHalf.at(-2)).toBe(outfitReminder(2, half))
    expect(posedHalf.at(-1)).toMatch(/^FRAMING, again/)
    expect(buildCharacterPrompt(adult)).not.toContain('OUTFIT, again')
  })

  it('puts a hair photo before the character photo, the outfit and the words', () => {
    const spec = { ...adult, description: 'short black hair, freckles' }
    const { order, numbers } = planImages({ spec, character: {}, hair: {}, outfit: {} })
    expect(order.map((i) => i.role).slice(0, 3)).toEqual(['character', 'hair', 'outfit'])
    expect(numbers).toMatchObject({ character: 1, hair: 2, outfit: 3 })
    const parts = buildCharacterPrompt(spec, numbers).split('\n\n')
    const at = (start: string) => parts.findIndex((p) => p.startsWith(start))
    // Said before the description, so its words about hair do not win.
    expect(at('HAIR (highest priority)')).toBeGreaterThan(at('IDENTITY'))
    expect(at('HAIR (highest priority)')).toBeLessThan(at('APPEARANCE'))
    const hair = parts[at('HAIR (highest priority)')]
    expect(hair).toContain(
      'exactly the hairstyle of image 2, and every accessory worn in that hair',
    )
    expect(hair).toContain(
      'It replaces the hair of the person in image 1, any hair or wig in image 3, anything the description says about the hair: where they differ, image 2 wins.',
    )
    expect(hair).toContain('each in the same place, size, shape, colour and number')
    // A Clone Hair sheet: three views of one head on a mannequin.
    expect(hair).toContain('these are views of one hairstyle, not several people')
    expect(hair).toContain('never its white material, its blank face')
    expect(hair).toContain('the face stays that of image 1')
    // The character photo gives the face only; the outfit brings no hair.
    const identity = parts[at('IDENTITY')]
    expect(identity).toContain('The hair is not taken from image 1')
    expect(identity).not.toContain('Copy the hair exactly')
    expect(identity).not.toContain('or restyle the face or hair')
    const outfit = parts[at('OUTFIT:')]
    expect(outfit).toContain('HAIR: the outfit brings no hair.')
    expect(outfit).not.toContain('that hair is part of the outfit')
    // Said again at the end, after the outfit.
    expect(parts.at(-2)).toBe(outfitReminder(3, spec, 2))
    expect(parts.at(-2)).not.toContain('its hair and hair ornaments')
    expect(parts.at(-1)).toBe(hairReminder(2))
  })

  it('takes a hair photo alone, and keeps it through a refine', () => {
    const { numbers } = planImages({ spec: adult, hair: {} })
    expect(numbers.hair).toBe(1)
    const prompt = buildCharacterPrompt(adult, numbers)
    expect(prompt).toContain(hairLine(1, adult))
    expect(hairLine(1, adult)).toContain('Nothing else in this prompt changes it.')
    expect(hairLine(1, { framing: 'full', turnaround: true })).toContain(
      'each view of the sheet from the matching one',
    )
    // Without one, nothing about it is said.
    expect(buildCharacterPrompt(adult)).not.toContain('HAIR (highest priority)')
    expect(buildCharacterPrompt(adult)).not.toContain('HAIR, again')
    // A refine brings the hair back to the hair photo, not to the character photo.
    const refine = planImages({ spec: adult, result: {}, character: {}, hair: {} })
    expect(refine.numbers).toMatchObject({ result: 1, character: 2, hair: 3 })
    const refined = buildRefinePrompt(adult, refine.numbers)
    expect(refined).toContain(
      'IDENTITY: if the face drifted, bring it back to the person in image 2',
    )
    expect(refined).toContain('HAIR: image 3 is the hairstyle the person wears in image 1')
    expect(refined).not.toContain('if the face or hair drifted')
  })

  it('takes a hairstyle and hair ornaments shown with the outfit', () => {
    const { numbers } = planImages({ spec: adult, character: {}, outfit: {} })
    const prompt = buildCharacterPrompt(adult, numbers)
    expect(prompt).toContain("that hair is part of the outfit and replaces the person's own")
    expect(prompt).toContain('copy it exactly, its colour, its length')
    expect(prompt).toContain('each piece in the same place, size, colour and number')
    expect(prompt).toContain('Only the face stays that of the person in image 1.')
    // A bald or headless mannequin: the person's own hair, nothing invented.
    expect(prompt).toContain(
      'the person keeps their own hair, exactly as in image 1, and no hairstyle or hair ornament is invented',
    )
    // The character photo's hair gives way to it, and only then.
    expect(prompt).toContain(
      'This is the hair unless the head in image 2 has hair of its own: then the HAIR part of OUTFIT replaces it',
    )
    expect(prompt).toContain('its hair and hair ornaments if its head has hair')
    expect(prompt).toContain('no shoes are added')
    const alone = buildCharacterPrompt(adult, planImages({ spec: adult, character: {} }).numbers)
    expect(alone).not.toContain('HAIR part of OUTFIT')
    expect(outfitLine(1, adult)).not.toContain('Only the face stays')
  })

  it('names the outfit and the place in a refine', () => {
    const { numbers } = planImages({
      spec: adult,
      result: {},
      character: {},
      outfit: {},
      setting: {},
    })
    const prompt = buildRefinePrompt(adult, numbers)
    expect(prompt).toContain('OUTFIT: image 3 is the outfit the person wears in image 1')
    expect(prompt).toContain('Where the clothes of image 1 drifted from image 3, bring them back')
    expect(prompt).toContain('PLACE: image 4 is the place of image 1')
    expect(prompt).toContain('unless the head in image 3 has hair of its own')
  })

  it('crops a half-body shot at the waist, framed close', () => {
    const half = buildCharacterPrompt({ ...adult, framing: 'half' })
    expect(half).toContain('cutting across the waist')
    expect(half).toContain('The hips, thighs, knees and legs are not in the picture')
    expect(half).toContain('the lens at chest height')
    expect(half).not.toContain('from far away')
    expect(buildCharacterPrompt(adult)).toContain('from far away')
  })

  it('pins the crop with a lens, a distance and a frame size', () => {
    // 175 cm woman, 8 heads: 42 cm and 75 cm frames, 1.0 m and 1.8 m on 85 mm.
    const tall = { ...adult, cm: 175 }
    expect(closeShot(tall, 'face')).toEqual({ frameCm: 42, metres: '1.0' })
    expect(closeShot(tall, 'half')).toEqual({ frameCm: 75, metres: '1.8' })
    const face = buildCharacterPrompt({ ...tall, framing: 'face' })
    expect(face).toContain('85 mm portrait lens at f/2.8 from about 1.0 m, the lens at eye level')
    expect(face).toContain('the frame is only about 42 cm tall on the person')
    expect(face).toContain('not a bust shot or a medium close-up')
    const half = buildCharacterPrompt({ ...tall, framing: 'half' })
    expect(half).toContain('85 mm lens from about 1.8 m, the lens at chest height')
    expect(half).toContain('the frame is only about 75 cm tall on the person')
    expect(half).toContain('not a three-quarter, cowboy or full-length shot')
    expect(half).toContain('Do not step back')
    // A child is smaller: the camera comes closer for the same crop.
    expect(Number(closeShot({ cm: 120, age: 7, gender: 'female' }, 'half').metres)).toBeLessThan(
      1.8,
    )
  })

  it('frames a half-body shot like its guide, with no legs to show', () => {
    const half = buildCharacterPrompt({ ...adult, framing: 'half' }, { guide: 1 })
    expect(half).toContain('PROPORTION AND FRAMING GUIDE')
    expect(half).toContain('cut off at the waist')
    expect(half).not.toContain('leg length')
    expect(half).not.toContain('Legs: floor to crotch')
    expect(half).not.toContain('knees at the right height')
    expect(half).not.toContain('long-limbed')
    expect(half).toContain('the hands below the bottom edge')
    const full = buildCharacterPrompt(adult, { guide: 1 })
    expect(full).toContain('leg length')
    expect(full).toContain('Legs: floor to crotch')
    expect(full).not.toContain('FRAMING GUIDE')
  })

  it('names the shot first and again at the end', () => {
    expect(
      buildCharacterPrompt({ ...adult, framing: 'half' }, { character: 1, outfit: 2 }),
    ).toMatch(
      /^A photorealistic medium shot of a 25-year-old woman wearing the outfit from image 2, cropped at the waist/,
    )
    expect(buildCharacterPrompt({ ...adult, framing: 'half' })).toContain('detailed fabric texture')
    expect(buildCharacterPrompt({ ...adult, framing: 'face' })).not.toContain(
      'detailed fabric texture',
    )
    const face = buildCharacterPrompt({ ...adult, framing: 'face' })
    expect(face).toMatch(
      /^A photorealistic close-up headshot of a 25-year-old woman wearing a white "QT" T-shirt: a tight head-and-shoulders crop/,
    )
    expect(face).toContain('catchlights')
    expect(face).not.toContain('long-limbed')
    expect(face).not.toContain('floor')
    expect(face).not.toContain('arms hanging')
    expect(buildCharacterPrompt({ ...adult, framing: 'half' })).not.toContain('shadow on the floor')
    expect(buildCharacterPrompt(adult)).toContain('a soft shadow on the floor')
    expect(face.trim().split('\n\n').at(-1)).toMatch(
      /^FRAMING, again: a head-and-shoulders headshot/,
    )
    const half = buildCharacterPrompt({ ...adult, framing: 'half' })
    expect(half).toMatch(
      /^A photorealistic medium shot of a 25-year-old woman wearing the white "QT" studio set, cropped at the waist/,
    )
    expect(half.trim().split('\n\n').at(-1)).toContain('no hips, thighs, knees or legs')
    expect(half).not.toContain('catchlights')
    const full = buildCharacterPrompt(adult)
    expect(full).toMatch(
      /^A photorealistic full-length studio photo of a 25-year-old woman wearing the white "QT" studio set, head to toe\./,
    )
    expect(full).not.toContain('FRAMING, again')
    expect(buildCharacterPrompt({ ...adult, turnaround: true })).toMatch(
      /^Create a photorealistic character turnaround sheet/,
    )
  })

  it('crops a close-up at the upper chest, with no whole-body numbers', () => {
    const face = buildCharacterPrompt({ ...adult, framing: 'face' }, { outfit: 1 })
    expect(face).toContain('cropped at the upper chest')
    expect(face).toContain('no waist, belt, sash')
    expect(face).toContain('the shoulders about')
    expect(face).not.toContain('Legs: floor to crotch')
    expect(face).not.toContain('length of the hem')
    expect(face).toContain('neckline and collar')
    expect(face).toContain('do not widen the shot')
    const half = buildCharacterPrompt({ ...adult, framing: 'half' }, { outfit: 1 })
    expect(half).toContain('do not widen the shot')
    expect(half).not.toContain('Legs: floor to crotch')
    expect(half).not.toContain('length of the hem')
    expect(buildCharacterPrompt(adult, { outfit: 1 })).toContain('length of the hem')
    expect(buildCharacterPrompt(adult, { outfit: 1 })).not.toContain('do not widen the shot')
  })

  it('sends no guide for a close-up or a turnaround', () => {
    expect(usesGuide({ framing: 'full', turnaround: false, angle: 90 })).toBe(false)
    expect(usesGuide({ framing: 'full', turnaround: false, angle: -90 })).toBe(false)
    expect(usesGuide({ framing: 'half', turnaround: false, angle: 70 })).toBe(false)
    expect(usesGuide({ framing: 'full', turnaround: false, angle: 45 })).toBe(true)
    expect(usesGuide({ framing: 'full', turnaround: false, angle: 180 })).toBe(true)
    const side = planImages({ spec: { ...adult, angle: -90 }, character: {} })
    expect(side.order.map((o) => o.role)).toEqual(['character'])
    expect(isSideView(-90) && isSideView(270) && !isSideView(45)).toBe(true)
    expect(viewOf(-90).prompt).toContain('True side profile')
    expect(viewOf(-90).prompt).toContain('Both feet point toward the left edge')
    expect(usesGuide({ framing: 'face', turnaround: false })).toBe(false)
    expect(usesGuide({ framing: 'full', turnaround: true })).toBe(false)
    expect(planImages({ spec: { ...adult, framing: 'face' } }).order).toEqual([])
    const sheet = buildCharacterPrompt({ ...adult, turnaround: true })
    expect(sheet).toContain('turnaround sheet')
    expect(sheet).toContain('side profile facing right')
    expect(sheet).not.toContain('VIEW:')
  })

  it('reads well in a title and in words', () => {
    expect(characterTitle({ ...adult, angle: 90 })).toBe(
      'Female · 170 cm · 25 y · Full body · Profile · facing right · Neutral',
    )
    expect(personWords(16, 'male')).toBe('a 16-year-old teenage boy')
    expect(personWords(11, 'female')).toBe('an 11-year-old girl')
  })
})

describe('seen from behind', () => {
  it('asks no expression of a face the picture does not show', () => {
    const back = buildCharacterPrompt({ ...adult, angle: 180, expression: 'smile' })
    expect(back).not.toContain('closed-mouth smile')
    expect(back).toContain('the face is turned away from the camera and not visible')
    expect(faceHidden({ angle: 135 })).toBe(true)
    expect(faceHidden({ angle: 90 })).toBe(false)
    // A turnaround sheet shows the front too.
    expect(faceHidden({ angle: 180, turnaround: true })).toBe(false)
  })
})

describe('size', () => {
  it('follows the framing’s shape', () => {
    expect(characterSize('full', false, 'hd').ratio).toBe('9:16')
    expect(characterSize('half', false, 'hd').ratio).toBe('3:4')
    expect(characterSize('face', false, 'hd').ratio).toBe('4:5')
    const sheet = characterSize('full', true, '2k')
    expect(sheet.ratio).toBe('16:9')
    expect(sheet.width).toBe(2048)
  })
})

describe('mannequin figure', () => {
  it('shows children on the male mannequin', () => {
    expect(mannequinFor('female', 10)).toBe('male')
    expect(mannequinFor('female', 14)).toBe('female')
    expect(mannequinFor('male', 30)).toBe('male')
  })

  it('puts the chin one head length down and the soles at the bottom', () => {
    const p = bodyProportions(170, 'female', 25)
    const f = figureBands(p, 'female', 25, { cx: 100, top: 10, height: 300 })
    const [head, torso, legs] = f.bands
    expect(head.clipTop).toBe(10)
    expect(head.clipBottom).toBeCloseTo(10 + 300 / p.heads)
    expect(torso.clipBottom).toBeCloseTo(10 + 300 * (1 - p.legShare))
    expect(legs.clipBottom).toBeCloseTo(310)
    // The photo's own sole lands on the figure's soles.
    const m = MANNEQUINS.female
    expect(legs.y + (m.sole / m.height) * legs.height).toBeCloseTo(310)
    expect(f.headLines).toHaveLength(6)
  })

  it('fits the crop to the frame', () => {
    const p = bodyProportions(170, 'male', 30)
    const full = fitFigure(p, 'male', 30, { width: 90, height: 160 }, 'full')
    expect(full.bands[0].clipTop + full.height).toBeLessThanOrEqual(160)
    const face = fitFigure(p, 'male', 30, { width: 80, height: 100 }, 'face')
    expect(face.height).toBeGreaterThan(160)
  })
})

describe('setting and objects', () => {
  it('makes tag names from typed text and file names', () => {
    expect(tagName('Red car.jpg')).toBe('Red-car')
    expect(tagName('  xe máy  ')).toBe('xe-máy')
    expect(tagName('@guitar!')).toBe('guitar')
    expect(tagName('a'.repeat(40))).toHaveLength(20)
    expect(uniqueTag('car', ['Car'])).toBe('car2')
    expect(uniqueTag('car', ['car', 'car2'])).toBe('car3')
    expect(uniqueTag('', [])).toBe('object')
  })

  it('finds and expands @tags, case-insensitive, leaving unknown ones', () => {
    expect(tagsIn('on @xe-máy next to @Car')).toEqual(['xe-máy', 'Car'])
    expect(
      expandTags('sitting on @xe-máy next to @car and @boat', [
        { name: 'xe-máy', n: 3 },
        { name: 'CAR', n: 4 },
      ]),
    ).toBe('sitting on the xe máy (image 3) next to the CAR (image 4) and @boat')
  })

  it('numbers the setting and objects before the guide', () => {
    const { order, numbers } = planImages({
      spec: adult,
      character: {},
      setting: {},
      objects: [{ name: 'car' }, { name: 'dog' }],
    })
    expect(order.map((o) => o.role)).toEqual(['character', 'setting', 'object', 'object', 'guide'])
    expect(numbers).toMatchObject({
      character: 1,
      setting: 2,
      objects: [
        { name: 'car', n: 3 },
        { name: 'dog', n: 4 },
      ],
      guide: 5,
    })
  })

  it('sends no objects to a refine: they are in the picture already', () => {
    const { order } = planImages({ spec: adult, result: {}, objects: [{ name: 'car' }] })
    expect(order.map((o) => o.role)).toEqual(['result', 'guide'])
  })

  it('puts the person in the setting instead of the studio', () => {
    const prompt = buildCharacterPrompt({ ...adult, framing: 'half' }, { setting: 1, guide: 2 })
    expect(prompt).toContain('in the place shown in image 1')
    expect(prompt).toContain('SETTING: the background is the place in image 1')
    expect(prompt).toContain('not its grey background')
    expect(prompt).not.toContain('grey studio backdrop')
    expect(prompt).not.toContain('grey photo studio')
  })

  it('keeps the studio without a setting', () => {
    const prompt = buildCharacterPrompt(adult, {})
    expect(prompt).toContain('studio photo')
    expect(prompt).toContain('Nothing else in the picture: no props')
    expect(prompt).not.toContain('SETTING')
  })

  it('copies tagged objects at real scale and lets the description pose with them', () => {
    const prompt = buildCharacterPrompt(
      { ...adult, description: 'Sitting on @vespa, smiling' },
      { objects: [{ name: 'vespa', n: 1 }] },
    )
    expect(prompt).toContain('SCENE AND APPEARANCE: Sitting on the vespa (image 1), smiling')
    expect(prompt).toContain('OBJECTS: put these exact things in the picture: image 1 is the vespa')
    expect(prompt).toContain('true size next to a 170 cm tall person')
    expect(prompt).toContain('unless the description asks for another pose')
    expect(prompt).toContain('besides the objects above')
  })

  it('does not widen a close-up for a large object', () => {
    const prompt = buildCharacterPrompt(
      { ...adult, framing: 'face' },
      { objects: [{ name: 'car', n: 1 }] },
    )
    expect(prompt).toContain('show only the part of a large object that fits')
  })
})

describe('pose and expression references', () => {
  const chair = pickPose('female', 'chair', 3)
  const floor = pickPose('male', 'floor', 9)
  const standing = pickPose('female', 'standing', 1)
  const laugh = pickExpression('female', 'set-1', 4)

  it('reads the women’s and men’s sheets as separate lists', () => {
    for (const gender of ['female', 'male'] as const) {
      expect(refSets(gender, 'pose').map((s) => s.id)).toEqual([
        // The order the sheets were cut in; the picker sorts its tabs from A to Z.
        ...(gender === 'female'
          ? [
              'kungfu',
              'dance',
              'chinese-dance',
              'sword-dance',
              'spear-dance',
              'dresses',
              'flowers',
              'dreamy-portrait',
              'singer',
              'sports-ball',
              'sports-athletics',
              'viral-standing',
              'viral-floor',
              'fashion',
            ]
          : []),
        'standing',
        'playful',
        'chair',
        'seated',
        'floor',
      ])
      expect(refSets(gender, 'expression')).toHaveLength(3)
      // Fashion is five sheets in one set.
      for (const set of [...refSets(gender, 'pose'), ...refSets(gender, 'expression')])
        expect(set.items).toHaveLength(set.id === 'fashion' ? 75 : 15)
    }
    expect(refSets('male', 'pose')[1].items).toContain('Dab')
    expect(pickPose('female', 'fashion', 46)).toMatchObject({
      label: 'Elegant crossed legs',
      seat: 'chair',
    })
    expect(pickPose('female', 'fashion', 75)?.detail).toContain('curb')
    expect(pickPose('female', 'fashion', 76)).toBeUndefined()
    expect(refSets('female', 'pose').find((s) => s.id === 'playful')?.items).not.toContain('Dab')
    expect(pickPose('female', 'kungfu', 14)).toMatchObject({
      label: 'Flying side kick',
      seat: 'none',
    })
    expect(pickPose('female', 'kungfu', 2)?.detail).toMatch(
      /^Left and right are the figure's own\. Front view/,
    )
    expect(pickPose('male', 'kungfu', 1)).toBeUndefined()
    // A sheet that mixes them gives each cell its own seat.
    expect(pickPose('female', 'singer', 8)).toMatchObject({ label: 'Stool vocal', seat: 'chair' })
    expect(pickPose('female', 'singer', 9)?.seat).toBe('floor')
    expect(pickPose('female', 'singer', 1)?.seat).toBe('none')
    expect(pickPose('female', 'viral-floor', 1)).toMatchObject({
      label: 'Street squat',
      seat: 'floor',
    })
    expect(pickPose('female', 'viral-floor', 13)).toMatchObject({
      label: 'Freeze-frame jump',
      seat: 'none',
    })
    expect(pickPose('female', 'sports-athletics', 15)?.label).toBe('Victory pose')
    expect(chair).toMatchObject({ label: 'Elbow over the backrest', seat: 'chair' })
    expect(pickPose('female', 'seated', 1)?.seat).toBe('block')
    expect(pickPose('female', 'seated', 12)).toMatchObject({ label: 'Cross-legged', seat: 'floor' })
    expect(floor?.seat).toBe('floor')
    expect(pickPose('female', 'chair', 16)).toBeUndefined()
    expect(refUrl('pose', { gender: 'male', set: 'floor', n: 9 })).toBe(
      '/character-refs/male/pose/floor-09.webp',
    )
    expect(refUrl('expression', { gender: 'female', set: 'set-1', n: 4 }, true)).toBe(
      '/character-refs/female/expression/set-1-04.thumb.webp',
    )
  })

  it('leaves the prompt as it was when nothing is picked', () => {
    const prompt = buildCharacterPrompt(adult, planImages({ spec: adult }).numbers)
    expect(prompt).toContain('POSE AND EXPRESSION: standing upright and relaxed')
    expect(prompt).not.toContain('mannequin in image')
  })

  it('sends the pose and the face after the objects, and drops the standing guide', () => {
    const spec = { ...adult, pose: chair, face: laugh }
    const { order, numbers } = planImages({ spec, character: {}, objects: [{ name: 'cup' }] })
    expect(order.map((o) => o.role)).toEqual(['character', 'object', 'pose', 'face'])
    expect(numbers).toMatchObject({ character: 1, pose: 3, face: 4 })
    expect(usesGuide(spec)).toBe(false)
    expect(usesGuide({ ...adult })).toBe(true)
  })

  it('carries each cell in words', () => {
    const salute = pickPose('female', 'playful', 5)
    expect(salute?.detail).toContain('salute')
    expect(pickExpression('male', 'set-1', 1)?.detail).toMatch(/^Neutral/)
    // The women's remade sheets keep their words as written, with the figure's own sides.
    expect(pickPose('female', 'playful', 9)?.detail).toMatch(
      /^Left and right are the figure's own\. Three-quarter back view/,
    )
    for (const g of ['female', 'male'] as const)
      for (const kind of ['pose', 'expression'] as const)
        for (const set of refSets(g, kind)) expect(set.details).toHaveLength(set.items.length)
    const old = { gender: 'female' as const, set: 'playful', n: 5, label: 'Salute' }
    expect(freshPick<PosePick>('pose', { ...old, seat: 'none' }).detail).toBe(salute?.detail)
  })

  it('ignores the pose on a turnaround sheet and on a refine', () => {
    const spec = { ...adult, turnaround: true, pose: chair, face: laugh }
    expect(poseOf(spec)).toBeUndefined()
    expect(planImages({ spec }).order.map((o) => o.role)).toEqual(['face'])
    const refine = planImages({ spec: { ...adult, pose: chair, face: laugh }, result: {} })
    expect(refine.order.map((o) => o.role)).toEqual(['result'])
  })

  it('copies a seated pose in full body, with its chair in the studio', () => {
    const spec = { ...adult, pose: chair }
    const prompt = buildCharacterPrompt(spec, planImages({ spec }).numbers)
    expect(prompt).toContain(
      'POSE: the person takes exactly the pose of the white mannequin in image 1',
    )
    expect(prompt).toContain('Where these words and image 1 differ, image 1 is right.')
    expect(prompt).toContain('plain white wooden chair like the one in image 1')
    expect(prompt).toContain('Nothing else in the picture besides the white chair')
    expect(prompt).toContain('the whole person in the pose')
    expect(prompt).not.toContain('both feet on the floor')
    expect(prompt).not.toContain('standing upright')
    expect(prompt).toContain('level with the middle of the seated person')
    expect(prompt).toContain(
      'VIEW: the camera sees the person from the same side and angle as image 1',
    )
    expect(prompt).toContain('EXPRESSION: a calm, neutral expression')
  })

  it('reads the whole pose, hips and legs too, before the face, body and outfit', () => {
    const salute = pickPose('female', 'playful', 5)
    const spec = { ...adult, pose: salute, face: laugh }
    const prompt = buildCharacterPrompt(
      spec,
      planImages({ spec, character: {}, outfit: {} }).numbers,
    )
    const [first, second] = prompt.split('\n\n')
    expect(first).toContain('in the exact pose of the figure in image 3')
    expect(second).toMatch(/^POSE: the person takes exactly the pose of the white mannequin/)
    // The cell's words say whose left and right they mean, once and the right way.
    expect(second).toContain(
      "The pose in words, left and right are the mannequin's own (facing the camera, its right hand is on the left of image 3): Front view. Right hand at the forehead in a salute",
    )
    expect(second).not.toContain('as seen in image 3')
    expect(second).not.toContain("figure's own")
    const male = poseLine(3, pickPose('male', 'playful', 1) as PosePick, { framing: 'full' })
    expect(male).toContain(
      'The pose in words, left and right as seen in image 3: Facing the camera',
    )
    expect(prompt).toContain('which hip is higher and pushed out to the side')
    expect(prompt).toContain('Do not fall back to a neutral, symmetrical stance')
    expect(prompt.indexOf('POSE:')).toBeLessThan(prompt.indexOf('IDENTITY:'))
    expect(prompt).toContain('they never change the stance or bring the legs together')
    expect(prompt).toContain('Exactly two arms and two hands')
    expect(prompt).toContain('no hand or arm is added to hold it')
    expect(prompt).toContain("The person wears the outfit's shoes in every pose")
    expect(prompt).toContain('Bent, tucked or kicked legs keep their full length')
    expect(prompt).toContain('the hem does not drop toward the knee')
    expect(prompt).toContain('the expression does not change the pose')
    expect(prompt).not.toContain('let the body language fit it')
    expect(prompt).not.toContain('arms reaching mid-thigh')
  })

  it('takes the seat from the setting when there is one', () => {
    const spec = { ...adult, pose: chair }
    const prompt = buildCharacterPrompt(spec, planImages({ spec, setting: {} }).numbers)
    expect(prompt).toContain('a chair or seat that fits the place')
    expect(prompt).not.toContain('plain white wooden chair')
  })

  it('shows only the part of the pose the framing holds', () => {
    const half = { ...adult, framing: 'half' as const, pose: chair }
    expect(buildCharacterPrompt(half, planImages({ spec: half }).numbers)).toContain(
      'Only the upper body is in the picture, waist up',
    )
    const face = { ...adult, framing: 'face' as const, pose: chair }
    expect(buildCharacterPrompt(face, planImages({ spec: face }).numbers)).toContain(
      'Only the head and shoulders are in the picture',
    )
  })

  it('turns a posed person from the pose image, not from the front', () => {
    const spec = { ...adult, pose: standing, angle: 90 }
    const prompt = buildCharacterPrompt(spec, planImages({ spec }).numbers)
    expect(prompt).toContain('then turn the whole posed person 90°')
    expect(prompt).not.toContain('True side profile')
  })

  it('copies the expression onto the person’s own face', () => {
    const spec = { ...adult, framing: 'face' as const, face: laugh }
    const prompt = buildCharacterPrompt(spec, planImages({ spec, character: {} }).numbers)
    expect(prompt).toContain(
      'EXPRESSION: copy the facial expression of the white mannequin face in image 2 exactly.',
    )
    expect(prompt).toContain('do not soften, tone down or prettify it')
    expect(prompt.indexOf('EXPRESSION:')).toBeLessThan(prompt.indexOf('CAMERA:'))
    expect(prompt).toContain("on the person's own face from image 1")
    expect(prompt).toContain('bald head')
    expect(prompt).toContain('POSE: upright and relaxed')
    expect(prompt).not.toContain('POSE AND EXPRESSION')
  })

  it('makes seated and floor poses squarer in full body only', () => {
    expect(characterSize('full', false, '1k', 'floor').width).toBe(
      characterSize('full', false, '1k', 'floor').height,
    )
    const seated = characterSize('full', false, '1k', 'chair')
    expect(seated.width / seated.height).toBeCloseTo(0.8, 1)
    expect(characterSize('half', false, '1k', 'floor')).toEqual(characterSize('half', false, '1k'))
  })

  it('names the pose and the face in the title', () => {
    expect(characterTitle({ ...adult, pose: chair, face: laugh })).toBe(
      'Female · 170 cm · 25 y · Full body · Front · Elbow over the backrest · Laughing',
    )
  })
})

describe('custom pose and expression images', () => {
  const item = { id: 'abc', gender: 'male' as const, label: 'my jump', width: 900, height: 1200 }

  it('names an image from its file name', () => {
    expect(labelFrom('my-pose_02.png')).toBe('my pose 02')
    expect(labelFrom('.png')).toBe('Custom')
    expect(labelFrom(`${'a'.repeat(60)}.jpg`)).toHaveLength(40)
  })

  it('picks a custom image with its size and seat', () => {
    const pick = customPick({ ...item, seat: 'floor' })
    expect(pick).toMatchObject({ set: 'custom', n: 0, seat: 'floor', custom: { id: 'abc' } })
    expect(customPick(item).seat).toBe('none')
    expect(refSize('pose', pick)).toEqual({ width: 900, height: 1200 })
    expect(pickTitle('pose', pick)).toBe('Custom · my jump')
  })

  it('copies only the pose from a custom image, not the figure in it', () => {
    const spec = { ...adult, gender: 'male' as const, pose: customPick({ ...item, seat: 'chair' }) }
    const prompt = buildCharacterPrompt(spec, planImages({ spec }).numbers)
    expect(prompt).toContain('the pose of the person or figure in image 1;')
    expect(prompt).toContain("not that figure's face, identity")
    expect(prompt).toContain('They sit on a plain chair')
    expect(prompt).toContain('besides the chair')
    expect(prompt).not.toContain('white mannequin')
  })

  it('sends the words of a custom pose or face saved from a clone', () => {
    const detail =
      'Turned about 45° toward the right of the picture. The arm on the left of the picture reaching toward the camera.'
    const pose = customPick({ ...item, detail })
    expect(pose.detail).toBe(detail)
    expect(customPick(item)).not.toHaveProperty('detail')
    const spec = { ...adult, gender: 'male' as const, pose }
    const prompt = buildCharacterPrompt(spec, planImages({ spec }).numbers)
    expect(prompt).toContain(`The pose in words, left and right as seen in image 1: ${detail}`)

    const { seat: _seat, ...face } = customPick({
      ...item,
      detail: 'Wink: the eye on the left of the picture shut.',
    })
    const faced = { ...adult, gender: 'male' as const, framing: 'face' as const, face }
    expect(buildCharacterPrompt(faced, planImages({ spec: faced }).numbers)).toContain(
      'In words, left and right as seen in image 1: Wink: the eye on the left of the picture shut.',
    )
  })

  it('gives a custom pick the words its image has now', () => {
    const pick = customPick(item)
    const later = withLiveDetail(pick, [{ id: 'abc', detail: 'Arms up.' }])
    expect(later.detail).toBe('Arms up.')
    expect(withLiveDetail(later, [{ id: 'abc' }])).not.toHaveProperty('detail')
    expect(withLiveDetail(pick, [])).toBe(pick)
    const sheet = { gender: 'male' as const, set: 'standing', n: 1, label: 'x', detail: 'Sheet.' }
    expect(withLiveDetail(sheet, [{ id: 'abc', detail: 'Other.' }])).toBe(sheet)
  })

  it('copies only the expression from a custom face, not the face itself', () => {
    const { seat: _seat, ...face } = customPick(item)
    const spec = { ...adult, gender: 'male' as const, framing: 'face' as const, face }
    const prompt = buildCharacterPrompt(spec, planImages({ spec, character: {} }).numbers)
    expect(prompt).toContain('copy the facial expression of the face in image 2 exactly.')
    expect(prompt).toContain('not the face itself: not its identity')
    expect(prompt).not.toContain('bald head')
  })
})

describe('skin and limbs', () => {
  it('finds skin words in English and Vietnamese', () => {
    expect(describesSkin('very fair, porcelain-white skin')).toBe(true)
    expect(describesSkin('da trắng mịn, dáng chuẩn')).toBe(true)
    expect(describesSkin('Làn da trắng hồng')).toBe(true)
    expect(describesSkin('dáng chuẩn, tóc dài')).toBe(false)
    expect(describesSkin('long dark hair')).toBe(false)
  })

  it('puts the skin words in English', () => {
    expect(skinWords('da trắng mịn, dáng chuẩn')).toContain('porcelain-white')
    expect(skinWords('fair skin')).not.toContain('flawless')
    expect(skinWords('áo trắng, da ngăm')).toBeUndefined()
    expect(skinWords('dáng chuẩn')).toBeUndefined()
  })

  it('takes the skin tone from the words, not the character photo', () => {
    const { numbers } = planImages({ spec: adult, character: {} })
    const plain = buildCharacterPrompt(adult, numbers)
    expect(plain).toContain('the skin tone and texture')
    expect(plain).toContain('natural skin texture')
    const fair = buildCharacterPrompt({ ...adult, description: 'da trắng mịn' }, numbers)
    expect(fair).not.toContain('the skin tone and texture')
    expect(fair).toContain('not taken from that photo or its light')
    expect(fair).toContain('not warmer, darker or more yellow')
    expect(fair).toContain('neutral white balance')
    expect(fair).toContain('SKIN: very fair, porcelain-white skin')
    expect(fair).toContain('a smooth, even, flawless complexion')
    expect(fair).toContain('as the SKIN line says')
    expect(fair.indexOf('APPEARANCE:')).toBeLessThan(fair.indexOf('SKIN:'))
    const tan = buildCharacterPrompt({ ...adult, description: 'da ngăm khỏe khoắn' }, numbers)
    expect(tan).not.toContain('SKIN:')
    expect(tan).toContain('as the APPEARANCE says')
    const close = buildCharacterPrompt({ ...adult, framing: 'face', description: 'fair skin' })
    expect(close).not.toContain('visible skin pores')
  })

  it('asks a woman for slender limbs, never athletic', () => {
    for (const cm of [150, 162, 175]) {
      const prompt = buildCharacterPrompt({ ...adult, cm })
      expect(prompt).not.toContain('athletic,')
      expect(prompt).not.toContain('natural muscle')
      expect(prompt).not.toContain('natural skin,')
    }
    const full = buildCharacterPrompt(adult)
    expect(full).toContain('slender arms and slim thighs and calves')
    expect(full).not.toContain('small hands')
    expect(full).toContain('thick or muscular arms and legs')
    const half = buildCharacterPrompt({ ...adult, framing: 'half' })
    expect(half).toContain('not narrow shoulders')
    expect(half).not.toContain('small hands')
    const man = buildCharacterPrompt({ ...adult, gender: 'male', cm: 192 })
    expect(man).toContain('male-model physique')
    expect(man).not.toContain('thick or muscular')
  })
})

describe('head size under a pose', () => {
  const posed: CharacterSpec = {
    ...adult,
    framing: 'half',
    pose: pickPose('female', 'playful', 13),
    face: pickExpression('female', 'set-1', 3),
  }
  const { numbers } = planImages({ spec: posed, character: {} })
  const prompt = buildCharacterPrompt(posed, numbers)

  it('lets a posed waist-up shot step back instead of pinning the head in the frame', () => {
    expect(numbers.guide).toBeUndefined()
    expect(prompt).toContain('The camera stands as far back as the pose needs')
    expect(prompt).not.toContain('a quarter of the picture height')
    expect(prompt).not.toContain('Do not step back')
    expect(prompt).toContain('PROPORTIONS, again')
    const plain = buildCharacterPrompt({ ...adult, framing: 'half' })
    expect(plain).toContain('a quarter of the picture height')
    expect(plain).toContain('Do not step back')
  })

  it('keeps a posed full-body shot at one scale', () => {
    const full = buildCharacterPrompt({ ...posed, framing: 'full' }, numbers)
    expect(full).toContain('never draw the head bigger to fill the frame')
    expect(full).toContain('standing straight, the whole body is')
    expect(full).toContain('- Legs, standing straight: floor to crotch')
    expect(full).toContain('a hand or foot held toward the camera is not enlarged')
    expect(full).toContain('the legs keep their full length in the pose')
    const standing = buildCharacterPrompt(adult)
    expect(standing).not.toContain('standing straight')
    expect(standing).not.toContain('PROPORTIONS, again')
  })

  it('takes the scale of the body parts from the adult pose mannequin', () => {
    expect(prompt).toContain('the mannequin is drawn at true adult proportions')
    const child = buildCharacterPrompt({ ...posed, cm: 128, age: 8 }, numbers)
    expect(child).not.toContain('true adult proportions')
    expect(child).toContain("not the mannequin's white plastic body")
  })

  it('says the head against the shoulders as a ratio, and that the face reference gives no size', () => {
    expect(prompt).toMatch(/the shoulders are 1\.\d times as wide as the head is long/)
    expect(buildCharacterPrompt(adult)).toMatch(/the shoulders are \d\.\d times as wide/)
    expect(prompt).toContain('it says nothing about size')
    expect(prompt).toContain('no warm or yellow cast')
  })
})
