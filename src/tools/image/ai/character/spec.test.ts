import { describe, expect, it } from 'vitest'
import { bodyProportions, typicalHeight } from '../remix/body'
import { figureBands, fitFigure, MANNEQUINS, mannequinFor } from './figure'
import {
  buildCharacterPrompt,
  buildOf,
  buildRefinePrompt,
  type CharacterSpec,
  characterSize,
  characterTitle,
  closeShot,
  defaultOutfit,
  isSideView,
  missingInput,
  normalizeAngle,
  outfitLine,
  personWords,
  planImages,
  snapAngle,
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
    expect(prompt).toContain('1:7.75')
    expect(prompt).toContain('1/7.75 of the height and no more')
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

  it('names the build from the height for the age and gender', () => {
    expect(buildOf(175, 24, 'female')).toBe('tall')
    expect(buildOf(162, 24, 'female')).toBe('average')
    expect(buildOf(150, 24, 'female')).toBe('petite')
    expect(buildOf(175, 24, 'male')).toBe('average')
    const tall = buildCharacterPrompt({ ...adult, cm: 175, age: 24 })
    expect(tall).toContain('fashion-model physique')
    expect(tall).toContain('Head-to-body ratio 1:8')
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
    expect(order).toEqual(['result', 'character', 'guide'])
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
    expect(order).toEqual(['character', 'outfit', 'guide'])
    const prompt = buildCharacterPrompt(adult, numbers)
    expect(prompt).toContain('the one in image 1')
    expect(prompt).toContain('the parting and its side')
    expect(prompt).toContain('every mole')
    expect(prompt).toContain('outfit from image 2')
    expect(prompt).toContain('not a similar outfit of the same style')
    expect(prompt).toContain('layer by layer')
    expect(prompt).toContain('ignore any mannequin, dress form, hanger')
    expect(prompt).not.toContain('fitted to their body')
    expect(prompt).toContain('train spreads on the floor')
    expect(outfitLine(1, { framing: 'half', turnaround: false })).not.toContain('train spreads')
    expect(prompt).toContain('image 3 is a grey mannequin')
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
    expect(planImages({ spec: { ...adult, angle: -90 }, character: {} }).order).toEqual([
      'character',
    ])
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
