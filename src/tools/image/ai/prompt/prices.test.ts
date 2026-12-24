import { describe, expect, it } from 'vitest'
import { dealLabel, dealOf, formatPrice } from './prices'

describe('deals', () => {
  it('tells a free run and a sale from the list price', () => {
    expect(dealOf(0.04, 0)).toEqual({ kind: 'free' })
    expect(dealOf(0.04, 0.02)).toEqual({ kind: 'sale', percent: 50 })
    expect(dealOf(0.04, 0.04)).toBeUndefined()
    // Rounding is no sale.
    expect(dealOf(0.04, 0.0395)).toBeUndefined()
    expect(dealOf(0, 0)).toBeUndefined()
    expect(dealOf(0.04, Number.NaN)).toBeUndefined()
  })

  it('labels them', () => {
    expect(dealLabel({ kind: 'free' })).toBe('Free now')
    expect(dealLabel({ kind: 'sale', percent: 50 })).toBe('50% off')
    expect(formatPrice(0)).toBe('Free')
  })
})
