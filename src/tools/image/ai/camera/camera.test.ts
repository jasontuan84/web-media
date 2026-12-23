import { describe, expect, it } from 'vitest'
import { cameraSummary, DEFAULT_CAMERA, sanitizeCamera, snapDirection } from './camera'
import { cameraPrompt } from './shot'

describe('camera', () => {
  it('keeps the direction on the dial’s eight marks', () => {
    expect(snapDirection(8)).toBe(0)
    expect(snapDirection(30)).toBe(45)
    expect(snapDirection(-97)).toBe(-90)
    expect(snapDirection(-178)).toBe(180)
    expect(snapDirection(400)).toBe(45)
  })

  it('reads anything back into valid settings', () => {
    expect(sanitizeCamera(undefined)).toEqual(DEFAULT_CAMERA)
    expect(sanitizeCamera({ direction: 'x', level: 'sky', lens: '200mm', place: 3 })).toEqual(
      DEFAULT_CAMERA,
    )
    const kept = { direction: -135, level: 'top', lens: 'tele', place: 'right', shot: 'full' }
    expect(sanitizeCamera(kept)).toEqual(kept)
  })

  it('reads a camera saved in cm, degrees and mm into the nearest steps', () => {
    const old = (height: number, tilt: number, lens = '35mm', pan = 0) =>
      sanitizeCamera({ direction: 0, height, tilt, pan, lens, shot: 'auto' })
    expect(old(160, 0)).toEqual({
      direction: 0,
      level: 'eye',
      lens: 'normal',
      place: 'center',
      shot: 'auto',
    })
    expect(old(10, 30).level).toBe('ground')
    expect(old(60, 20).level).toBe('low')
    expect(old(100, 0).level).toBe('eye')
    expect(old(215, -40).level).toBe('high')
    expect(old(215, -90).level).toBe('top')
    expect(old(160, 0, '24mm').lens).toBe('wide')
    expect(old(160, 0, '50mm').lens).toBe('normal')
    expect(old(160, 0, '85mm').lens).toBe('tele')
    // A pan to the right put the subject on the left.
    expect(old(160, 0, '35mm', 20).place).toBe('left')
    expect(old(160, 0, '35mm', -20).place).toBe('right')
    expect(old(160, 0, '35mm', 4).place).toBe('center')
    expect(sanitizeCamera({ direction: 30, height: 160, tilt: 0 }).direction).toBe(45)
  })

  it('describes the shot in two lines and as a prompt', () => {
    expect(cameraSummary(DEFAULT_CAMERA)).toEqual(['Front · Eye', 'Tele 85 mm · Full body'])
    expect(
      cameraSummary({ direction: 90, level: 'low', lens: 'wide', place: 'left', shot: 'full' })[1],
    ).toBe('Wide 24 mm · Left third · Full body')
    const prompt = cameraPrompt({ ...DEFAULT_CAMERA, level: 'low' })
    expect(prompt).toMatch(/CAMERA:/)
    expect(prompt).toMatch(/VIEW:/)
  })
})
