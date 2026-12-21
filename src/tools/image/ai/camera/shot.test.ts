import { describe, expect, it, vi } from 'vitest'
import { makeNode } from '../workflow/nodes'
import { characterSpecOf } from '../workflow/run'
import { DEFAULT_CAMERA } from './camera'
import { classify, describeShot, distanceFor, STANDING_ADULT } from './shot'
import { characterSubject } from './subject'

// The image engine runs ffmpeg.wasm, which has no Node build; nothing here calls it.
vi.mock('@/wasm/image/client', () => ({}))

const camera = (change: Partial<typeof DEFAULT_CAMERA>) => ({ ...DEFAULT_CAMERA, ...change })

describe('describeShot', () => {
  it('names an eye-height camera an eye-level shot, and level', () => {
    const shot = describeShot(camera({ height: 160 }))
    expect(shot.kind).toBe('eye')
    expect(shot.level).toBe(true)
    expect(shot.words).toMatch(/^CAMERA: eye-level shot\./)
  })

  it('looks up from the floor and down from above', () => {
    expect(describeShot(camera({ height: 10, tilt: 30 })).kind).toBe('worm')
    expect(describeShot(camera({ height: 60, tilt: 20 })).kind).toBe('low')
    // Bird's-eye only straight down: tilted 60° from 2 m away is a steep high angle.
    expect(describeShot(camera({ height: 215, tilt: -60 })).kind).toBe('extremeHigh')
    expect(describeShot(camera({ height: 215, tilt: -90 })).kind).toBe('bird')
    expect(describeShot(camera({ height: 215, tilt: -20 })).words).toMatch(/above the head/)
  })

  it('says how the camera is aimed', () => {
    expect(describeShot(camera({ tilt: 0 })).words).toMatch(/held level/)
    expect(describeShot(camera({ tilt: 20 })).words).toMatch(/tilted 20° up/)
    expect(describeShot(camera({ pan: -15 })).words).toMatch(/off-centre toward the right/)
  })

  it('sets the distance from the lens and the frame, and the angle from the distance', () => {
    expect(distanceFor('85mm', 180)).toBeCloseTo(425)
    const near = { ...STANDING_ADULT, frameCm: 190 }
    // The same waist-high camera: steeper up close with a wide lens than far back with a long one.
    const wide = describeShot(camera({ height: 100, lens: '24mm' }), near)
    const long = describeShot(camera({ height: 100, lens: '85mm' }), near)
    expect(wide.elevation).toBeGreaterThan(long.elevation)
    expect(wide.words).toMatch(/about 1\.3 m from the subject/)
  })

  it('classifies by angle, not height alone', () => {
    expect(classify(3, 160, 0, STANDING_ADULT)).toBe('eye')
    // Nearly level from far away, but not at the eyes: straight on, not eye level.
    expect(classify(3, 100, 0, STANDING_ADULT)).toBe('straight')
    // Above the head and tilted well down reads as high, whatever the angle to the eyes.
    expect(classify(-9, 200, -30, STANDING_ADULT)).toBe('high')
    expect(classify(-25, 200, -10, STANDING_ADULT)).toBe('high')
  })
})

describe('characterSubject', () => {
  it('uses the person’s own eye height and the framing’s frame', () => {
    const child = makeNode('character-create', 'c', 0, 0)
    child.params = { ...child.params, cm: 110, age: 6, framing: 'half' }
    const subject = characterSubject(characterSpecOf(child))
    expect(subject.eyeCm).toBeLessThan(110)
    expect(subject.eyeCm).toBeGreaterThan(90)
    expect(subject.frameCm).toBeLessThan(110)
    // An adult's eye height is well above a 6-year-old's eyes: a high angle for them.
    expect(describeShot(camera({ height: 160 }), subject).kind).toMatch(/high|extremeHigh/)
  })
})
