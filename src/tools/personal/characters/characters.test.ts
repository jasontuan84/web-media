import { describe, expect, it } from 'vitest'
import { characterFrom, characterProblem, newCharacter, withNotes } from './characters'

const photo = { blob: new Blob([new Uint8Array(4)], { type: 'image/jpeg' }), width: 4, height: 5 }

describe('withNotes', () => {
  it('adds the notes once, on their own line', () => {
    expect(withNotes('', 'Mole under the left eye', 100)).toBe('Mole under the left eye')
    expect(withNotes('In a red coat', 'Mole', 100)).toBe('In a red coat\nMole')
    expect(withNotes('In a red coat\nMole', 'Mole', 100)).toBe('In a red coat\nMole')
    expect(withNotes('Keep', '  ', 100)).toBe('Keep')
  })

  it('cuts to the limit', () => {
    expect(withNotes('abc', 'def', 5)).toBe('abc\nd')
  })
})

describe('characterProblem', () => {
  it('asks for a name, a photo and a body in range', () => {
    const c = newCharacter()
    expect(characterProblem(c)).toMatch(/name/)
    expect(characterProblem({ ...c, name: 'Mai' })).toMatch(/photo/)
    expect(characterProblem({ ...c, name: 'Mai', photo, age: 0 })).toMatch(/Age/)
    expect(characterProblem({ ...c, name: 'Mai', photo, cm: 400 })).toMatch(/Height/)
    expect(characterProblem({ ...c, name: 'Mai', photo })).toBeNull()
  })
})

describe('characterFrom', () => {
  it('checks every field read back', () => {
    expect(characterFrom(null)).toBeNull()
    expect(characterFrom({ name: 'x' })).toBeNull()
    const c = characterFrom({ id: 'a', name: 'Mai', gender: 'other', age: 'x', photo: { blob: 1 } })
    expect(c).toMatchObject({ id: 'a', name: 'Mai', gender: 'female', age: 25, notes: '' })
    expect(c?.photo).toBeUndefined()
    expect(characterFrom({ id: 'b', photo })?.photo).toEqual(photo)
  })
})
