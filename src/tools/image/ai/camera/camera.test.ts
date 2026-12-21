import { describe, expect, it } from 'vitest'
import {
  cameraSummary,
  DEFAULT_CAMERA,
  heightName,
  sanitizeCamera,
  snapAim,
  snapHeight,
  TILT_MAX,
} from './camera'
import { cameraPrompt } from './shot'

describe('camera', () => {
  it('snaps the height to 5 cm, and to a mark close by', () => {
    expect(snapHeight(112)).toBe(110)
    expect(snapHeight(158)).toBe(160)
    expect(snapHeight(-20)).toBe(0)
    expect(snapHeight(999)).toBe(220)
  })

  it('names the nearest height', () => {
    expect(heightName(160)).toBe('Eye')
    expect(heightName(5)).toBe('Ground')
  })

  it('levels an aim near zero and keeps it in range', () => {
    expect(snapAim(2, TILT_MAX)).toBe(0)
    expect(snapAim(-200, TILT_MAX)).toBe(-TILT_MAX)
  })

  it('reads anything back into valid settings', () => {
    expect(sanitizeCamera(undefined)).toEqual(DEFAULT_CAMERA)
    const c = sanitizeCamera({ direction: 400, height: 'x', tilt: 99, pan: -99, lens: '200mm' })
    expect(c.height).toBe(DEFAULT_CAMERA.height)
    expect(c.tilt).toBeLessThanOrEqual(TILT_MAX)
    expect(c.lens).toBe(DEFAULT_CAMERA.lens)
    expect(c.direction).toBeGreaterThanOrEqual(-180)
    expect(c.direction).toBeLessThanOrEqual(180)
  })

  it('describes the shot in two lines and as a prompt', () => {
    expect(cameraSummary(DEFAULT_CAMERA)).toHaveLength(2)
    const prompt = cameraPrompt({ ...DEFAULT_CAMERA, height: 30, tilt: 25 })
    expect(prompt).toMatch(/CAMERA:/)
    expect(prompt).toMatch(/VIEW:/)
  })
})
