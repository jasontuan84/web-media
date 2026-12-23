import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentToasts, dismissToast, showToast, TOAST_MS } from './Toast'

describe('toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    for (const toast of currentToasts()) dismissToast(toast.id)
    vi.useRealTimers()
  })

  it('leave by themselves after five seconds', () => {
    expect(TOAST_MS).toBe(5000)
    showToast('Added the image to Outfit / No category.', {
      label: 'Open Outfit',
      to: '/gallery/outfit',
    })
    expect(currentToasts().map((t) => t.message)).toEqual([
      'Added the image to Outfit / No category.',
    ])
    vi.advanceTimersByTime(TOAST_MS - 1)
    expect(currentToasts()).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(currentToasts()).toEqual([])
  })

  it('can be dismissed sooner, and keep only the newest three', () => {
    const first = showToast('one')
    dismissToast(first)
    expect(currentToasts()).toEqual([])
    for (const text of ['a', 'b', 'c', 'd']) showToast(text)
    expect(currentToasts().map((t) => t.message)).toEqual(['b', 'c', 'd'])
  })
})
