import { describe, expect, it } from 'vitest'
import type { CameraSettings } from './camera'
import { cameraConflicts } from './conflicts'
import { cameraParts, describeShot, facingOf, withCamera } from './shot'

const PLAIN: CameraSettings = {
  direction: 0,
  level: 'eye',
  lens: 'normal',
  place: 'center',
  shot: 'auto',
}

const low = { ...PLAIN, level: 'ground' as const }
const high = { ...PLAIN, level: 'high' as const }
const back = { ...PLAIN, direction: 180 }

describe('cameraConflicts', () => {
  it('finds an eye level that a low or high camera contradicts', () => {
    expect(cameraConflicts('close-up portrait at eye level', low).map((c) => c.phrase)).toContain(
      'eye level',
    )
    expect(cameraConflicts('shot from below', high)).toHaveLength(1)
    expect(cameraConflicts('a calm street at dusk', low)).toEqual([])
  })

  it('finds a face asked of a back view', () => {
    const found = cameraConflicts('smiling, looking at the camera', back).map((c) => c.phrase)
    expect(found).toContain('looking at the camera')
  })

  it('finds a place in the frame the camera does not give', () => {
    const left = { ...PLAIN, place: 'left' as const }
    expect(cameraConflicts('a fox, centered', left).map((c) => c.phrase)).toEqual(['centered'])
    expect(cameraConflicts('a fox on the right', left)).toHaveLength(1)
    expect(cameraConflicts('a fox on the left', left)).toEqual([])
    expect(cameraConflicts('a fox, centered', PLAIN)).toEqual([])
    expect(cameraConflicts('a fox, centered', left, true)).toEqual([])
  })

  it('leaves shot sizes to a tool with its own framing', () => {
    const close = { ...PLAIN, shot: 'close' as const }
    expect(cameraConflicts('full body, head to toe', close)).not.toEqual([])
    expect(cameraConflicts('full body, head to toe', close, true)).toEqual([])
  })
})

describe('the camera from behind', () => {
  it('says nothing of a face the picture does not show', () => {
    expect(facingOf(180)).toBe('back')
    expect(facingOf(-150)).toBe('back')
    expect(facingOf(90)).toBe('side')
    const words = describeShot({ ...low, direction: 180 }).words
    expect(words).not.toMatch(/\b(chin|face)\b/)
    expect(words).toMatch(/back of the head/)
  })
})

describe('shot size and prompt order', () => {
  it('names the size and frames on it', () => {
    const shot = describeShot({ ...PLAIN, shot: 'full' })
    expect(shot.sizeWords).toMatch(/full-body/)
    expect(shot.distanceCm).toBeGreaterThan(0)
    expect(describeShot(PLAIN).sizeWords).toBeUndefined()
  })

  it('puts the angle first, the prompt next, the CAMERA block last', () => {
    expect(withCamera('a red bicycle')).toBe('a red bicycle')
    const lines = withCamera('a red bicycle', low).split('\n')
    expect(lines[0]).toBe(cameraParts(low).lead)
    expect(lines[1]).toBe('a red bicycle')
    expect(lines[2]).toMatch(/^CAMERA: /)
  })
})
