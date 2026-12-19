import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PANES,
  MAIN_MIN,
  PANE_LIMITS,
  PREVIEW_MIN,
  parsePanes,
  resizePane,
  SPLITTER_WIDTH,
} from './layout'

describe('resizePane', () => {
  it('sets the size of one pane and keeps the others', () => {
    expect(resizePane(DEFAULT_PANES, 'left', 300)).toEqual({ ...DEFAULT_PANES, left: 300 })
    expect(resizePane(DEFAULT_PANES, 'right', 400)).toEqual({ ...DEFAULT_PANES, right: 400 })
    expect(resizePane(DEFAULT_PANES, 'timeline', 250)).toEqual({ ...DEFAULT_PANES, timeline: 250 })
  })

  it('holds each pane within its range', () => {
    for (const side of ['left', 'right', 'timeline'] as const) {
      expect(resizePane(DEFAULT_PANES, side, 10)[side]).toBe(PANE_LIMITS[side].min)
      expect(resizePane(DEFAULT_PANES, side, 5000)[side]).toBe(PANE_LIMITS[side].max)
    }
  })

  it('leaves the Preview its minimum width when the row width is known', () => {
    // 1100 - 340 (right) - 16 (splitters) - 320 (Preview) leaves 424 for the left pane.
    const total = 1100
    const next = resizePane({ ...DEFAULT_PANES, right: 340 }, 'left', 500, total)
    expect(next.left).toBe(424)
    expect(total - next.left - next.right - 2 * SPLITTER_WIDTH).toBe(PREVIEW_MIN)
  })

  it('leaves the row above its minimum height when the Timeline grows', () => {
    const total = 700
    expect(resizePane(DEFAULT_PANES, 'timeline', 600, total).timeline).toBe(total - MAIN_MIN)
  })

  it('never goes below the minimum, even in a narrow row', () => {
    expect(resizePane(DEFAULT_PANES, 'right', 500, 600).right).toBe(PANE_LIMITS.right.min)
    expect(resizePane(DEFAULT_PANES, 'timeline', 500, 300).timeline).toBe(PANE_LIMITS.timeline.min)
  })

  it('rounds to whole pixels', () => {
    expect(resizePane(DEFAULT_PANES, 'left', 300.6).left).toBe(301)
  })
})

describe('parsePanes', () => {
  it('falls back to the defaults for missing or bad values', () => {
    expect(parsePanes(null)).toEqual(DEFAULT_PANES)
    expect(parsePanes({ left: 'wide', right: Number.NaN })).toEqual(DEFAULT_PANES)
  })

  it('keeps stored sizes, clamped to their range', () => {
    expect(parsePanes({ left: 300, right: 9999, timeline: 200 })).toEqual({
      left: 300,
      right: PANE_LIMITS.right.max,
      timeline: 200,
    })
  })

  it('takes widths stored before the Timeline was resizable', () => {
    expect(parsePanes({ left: 300, right: 500 })).toEqual({
      left: 300,
      right: 500,
      timeline: DEFAULT_PANES.timeline,
    })
  })
})
