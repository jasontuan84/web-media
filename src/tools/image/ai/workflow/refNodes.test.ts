import { describe, expect, it } from 'vitest'
import { pickExpression, pickPose } from '../character/refs'
import type { Workflow } from './graph'
import { makeNode } from './nodes'
import { characterGenderFor, pickFor } from './refNodes'

describe('Pose and Expression follow the character', () => {
  it('take the gender of the Character Create they feed', () => {
    const pose = makeNode('pose', 'p', 0, 0)
    const ch = makeNode('character-create', 'c', 0, 0)
    ch.params.gender = 'male'
    const w: Workflow = {
      nodes: [pose, ch],
      edges: [{ id: 'e', from: { node: 'p', port: 'pose' }, to: { node: 'c', port: 'pose' } }],
    }
    expect(characterGenderFor(w, pose)).toBe('male')
    expect(characterGenderFor({ ...w, edges: [] }, pose)).toBeUndefined()
  })

  it('move a sheet pick to the same place on the other gender’s sheet', () => {
    const female = pickPose('female', 'chair', 3)
    const male = pickPose('male', 'chair', 3)
    expect(female && pickFor('pose', female, 'male')).toMatchObject({
      gender: 'male',
      set: 'chair',
      n: 3,
      label: male?.label,
    })
    const face = pickExpression('female', 'set-2', 5)
    expect(face && pickFor('expression', face, 'male')).toMatchObject({ gender: 'male', n: 5 })
    // Out of the sheet: no pick.
    expect(
      pickFor('pose', { ...(female as NonNullable<typeof female>), n: 99 }, 'male'),
    ).toBeUndefined()
  })
})
