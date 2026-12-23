import { describe, expect, it, vi } from 'vitest'
import { makeNode } from '../workflow/nodes'
import { characterSpecOf } from '../workflow/run'
import { type CameraSettings, DEFAULT_CAMERA, LEVEL_ORDER } from './camera'
import { cameraParts, describeShot, distanceFor, STANDING_ADULT } from './shot'
import { characterSubject } from './subject'

// The image engine runs ffmpeg.wasm, which has no Node build; nothing here calls it.
vi.mock('@/wasm/image/client', () => ({}))

/** One setting at a time: a plain camera, not the fashion shot a new Camera starts with. */
const PLAIN: CameraSettings = {
  direction: 0,
  level: 'eye',
  lens: 'normal',
  place: 'center',
  shot: 'auto',
}

const camera = (change: Partial<CameraSettings>) => ({ ...PLAIN, ...change })

describe('describeShot', () => {
  it('names an eye-height camera an eye-level shot, and level', () => {
    const shot = describeShot(PLAIN)
    expect(shot.kind).toBe('eye')
    expect(shot.level).toBe(true)
    expect(shot.lead).toBeUndefined()
    expect(shot.perspective).toBeUndefined()
    expect(shot.words).toMatch(/^CAMERA: eye-level shot\./)
    expect(shot.words).toMatch(/level with a standing adult's eyes/)
    expect(shot.words).toMatch(/held level/)
  })

  it('has one named shot for each height, from the floor to straight down', () => {
    expect(LEVEL_ORDER.map((level) => describeShot(camera({ level })).kind)).toEqual([
      'worm',
      'low',
      'eye',
      'high',
      'bird',
    ])
    expect(describeShot(camera({ level: 'ground' })).words).toMatch(/on the floor/)
    expect(describeShot(camera({ level: 'low' })).words).toMatch(
      /level with a standing adult's hips/,
    )
    expect(describeShot(camera({ level: 'high' })).words).toMatch(/above the head of the subject/)
    expect(describeShot(camera({ level: 'top' })).words).toMatch(/pointing straight down/)
    // Only eye level is level: every other height changes the body's look.
    for (const level of LEVEL_ORDER) {
      const shot = describeShot(camera({ level }))
      expect(shot.level).toBe(level === 'eye')
      expect(!!shot.lead).toBe(level !== 'eye')
      expect(!!shot.perspective).toBe(level !== 'eye')
    }
  })

  it('says where the camera is by the body, with no cm or degrees', () => {
    for (const level of LEVEL_ORDER) {
      const words = describeShot(camera({ level })).words
      expect(words).not.toMatch(/\d+ ?cm above the floor/)
      expect(words).not.toMatch(/°/)
    }
  })

  it('names each lens with its focal length and its look', () => {
    expect(describeShot(camera({ lens: 'wide' })).words).toMatch(
      /24 mm wide-angle lens.*Wide-angle/,
    )
    expect(describeShot(camera({ lens: 'normal' })).words).toMatch(
      /a 50 mm lens.*Natural perspective/,
    )
    expect(describeShot(camera({ lens: 'tele' })).words).toMatch(
      /85 mm telephoto lens.*portrait lens/,
    )
  })

  it('sets the distance from the lens and the frame', () => {
    expect(distanceFor('tele', 180)).toBeCloseTo(425)
    const near = { ...STANDING_ADULT, frameCm: 190 }
    const wide = describeShot(camera({ level: 'low', lens: 'wide' }), near)
    const long = describeShot(camera({ level: 'low', lens: 'tele' }), near)
    expect(wide.distanceCm).toBeLessThan(long.distanceCm as number)
    expect(wide.words).toMatch(/about 1\.3 m from the subject/)
    expect(wide.words).toMatch(/the frame is about 190 cm tall/)
    // Straight down the frame lies on the floor: no distance, no frame on the subject.
    const top = describeShot(camera({ level: 'top' }), near)
    expect(top.distanceCm).toBeUndefined()
    expect(top.words).not.toMatch(/m from the subject|cm tall/)
  })

  it('places the subject as a result in the picture, once, in the lead', () => {
    expect(describeShot(PLAIN).placeWords).toBeUndefined()
    const left = camera({ place: 'left' })
    expect(describeShot(left).placeWords).toBe(
      'The subject is in the left third of the frame, with open space on the right.',
    )
    const parts = cameraParts(camera({ place: 'right', level: 'low', shot: 'medium' }))
    expect(parts.lead).toBe(
      'Shot as a medium shot, from the head to the waist, photographed from a low angle, looking up. The subject is in the right third of the frame, with open space on the left.',
    )
    expect(parts.words).not.toMatch(/third of the frame/)
    expect(cameraParts(left).lead).toMatch(/^The subject is in the left third/)
  })

  it('says nothing of legs or floor in a close-up or a waist-up frame', () => {
    for (const level of ['ground', 'low', 'high'] as const) {
      expect(describeShot(camera({ level, shot: 'full' })).words).toMatch(/legs/)
      expect(describeShot(camera({ level })).words).toMatch(/legs/)
      for (const shot of ['close', 'medium'] as const) {
        const words = describeShot(camera({ level, shot })).words
        expect(words).not.toMatch(/\b(legs|smaller feet|floor shows|floor fills)\b/)
      }
    }
  })

  it('leaves the frame and the place to a tool that frames on its own', () => {
    const own = { ...STANDING_ADULT, frameCm: 95 }
    const shot = describeShot(camera({ place: 'left', shot: 'full' }), own)
    expect(shot.placeWords).toBeUndefined()
    expect(shot.sizeWords).toBeUndefined()
    expect(shot.words).toMatch(/about 95 cm tall/)
  })
})

describe('the default camera', () => {
  it('is a fashion model shot: full body, front, level, long lens, centred', () => {
    expect(DEFAULT_CAMERA).toEqual({
      direction: 0,
      level: 'eye',
      lens: 'tele',
      place: 'center',
      shot: 'full',
    })
    const parts = cameraParts(DEFAULT_CAMERA)
    expect(parts.lead).toBe('Shot as a full-body shot, head to toe, nothing cropped.')
    expect(parts.words).toMatch(/^CAMERA: eye-level shot, a full-body shot/)
    expect(parts.words).toMatch(/about 4\.6 m from the subject, with an 85 mm telephoto lens/)
    expect(parts.words).toMatch(/Front view/)
  })
})

describe('characterSubject', () => {
  it('uses the person’s own body and the framing’s frame', () => {
    const child = makeNode('character-create', 'c', 0, 0)
    child.params = { ...child.params, cm: 110, age: 6, framing: 'half' }
    const subject = characterSubject(characterSpecOf(child))
    expect(subject.eyeCm).toBeLessThan(110)
    expect(subject.eyeCm).toBeGreaterThan(90)
    expect(subject.frameCm).toBeLessThan(110)
    // Eye level is the child's own eyes, not an adult's.
    const shot = describeShot(PLAIN, subject)
    expect(shot.kind).toBe('eye')
    expect(shot.words).toMatch(/level with their eyes/)
    expect(describeShot(camera({ level: 'low' }), subject).words).toMatch(/low, level with their/)
  })
})
