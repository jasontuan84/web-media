import { describe, expect, it } from 'vitest'
import {
  clipAt,
  historyReducer,
  initialTimeline,
  mergeWithNext,
  moveCut,
  setRemoved,
  snapPoints,
  snapTo,
  splitAt,
  splitEvenly,
  splitRange,
  type Timeline,
} from './clips'

const spans = (t: Timeline | null) => t?.clips.map((c) => [c.start, c.end])

describe('clips', () => {
  it('splits the clip under the playhead and selects the right half', () => {
    const t = splitAt(initialTimeline(60), 20)
    expect(spans(t)).toEqual([
      [0, 20],
      [20, 60],
    ])
    expect(t?.selected).toBe(1)
    expect(spans(splitAt(t as Timeline, 40))).toEqual([
      [0, 20],
      [20, 40],
      [40, 60],
    ])
  })

  it('refuses splits that leave a tiny clip', () => {
    const t = splitAt(initialTimeline(60), 20) as Timeline
    expect(splitAt(t, 20)).toBeNull()
    expect(splitAt(t, 20.05)).toBeNull()
    expect(splitAt(t, 0.05)).toBeNull()
    expect(splitAt(t, 59.95)).toBeNull()
  })

  it('keeps the removed flag on both halves', () => {
    const t = setRemoved(initialTimeline(60), 0, true)
    expect(splitAt(t, 30)?.clips.every((c) => c.removed)).toBe(true)
  })

  it('applies a range: two cuts and the middle clip selected', () => {
    const t = splitRange(initialTimeline(60), 10, 25.5)
    expect(spans(t)).toEqual([
      [0, 10],
      [10, 25.5],
      [25.5, 60],
    ])
    expect(t?.selected).toBe(1)
  })

  it('reuses existing cuts and file edges in a range', () => {
    const base = splitAt(initialTimeline(60), 10) as Timeline
    expect(spans(splitRange(base, 10, 30))).toEqual([
      [0, 10],
      [10, 30],
      [30, 60],
    ])
    const fromStart = splitRange(initialTimeline(60), 0, 15)
    expect(spans(fromStart)).toEqual([
      [0, 15],
      [15, 60],
    ])
    expect(fromStart?.selected).toBe(0)
    expect(splitRange(initialTimeline(60), 30, 30.05)).toBeNull()
    // Start and end swapped still works.
    expect(spans(splitRange(initialTimeline(60), 40, 20))?.[1]).toEqual([20, 40])
  })

  it('moves a cut between neighbours only', () => {
    const t = splitRange(initialTimeline(60), 10, 30) as Timeline
    expect(spans(moveCut(t, 0, 12))?.slice(0, 2)).toEqual([
      [0, 12],
      [12, 30],
    ])
    expect(spans(moveCut(t, 0, 50))?.[1]).toEqual([29.9, 30])
    expect(moveCut(t, 2, 5)).toBe(t)
  })

  it('merges with the next clip', () => {
    const t = splitRange(initialTimeline(60), 10, 30) as Timeline
    const merged = mergeWithNext(setRemoved(t, 1, true), 0)
    expect(spans(merged)).toEqual([
      [0, 30],
      [30, 60],
    ])
    expect(merged.clips[0].removed).toBe(false)
  })

  it('splits evenly', () => {
    expect(spans(splitEvenly(10, 4))).toEqual([
      [0, 2.5],
      [2.5, 5],
      [5, 7.5],
      [7.5, 10],
    ])
    expect(splitEvenly(10, 1)).toBeNull()
    expect(splitEvenly(0.3, 4)).toBeNull()
  })

  it('finds the clip under a time; boundaries belong to the next clip', () => {
    const t = splitAt(initialTimeline(60), 20) as Timeline
    expect(clipAt(t.clips, 5)).toBe(0)
    expect(clipAt(t.clips, 20)).toBe(1)
    expect(clipAt(t.clips, 60)).toBe(1)
  })
})

describe('history', () => {
  it('undoes and redoes commits but not previews or selection', () => {
    let h = historyReducer(
      { past: [], present: initialTimeline(60), future: [] },
      { type: 'reset', timeline: initialTimeline(60) },
    )
    const split = splitAt(h.present, 20) as Timeline
    h = historyReducer(h, { type: 'commit', timeline: split })
    h = historyReducer(h, { type: 'preview', timeline: moveCut(split, 0, 25) })
    h = historyReducer(h, { type: 'select', index: 0 })
    expect(h.past).toHaveLength(1)
    h = historyReducer(h, { type: 'undo' })
    expect(h.present.clips).toHaveLength(1)
    h = historyReducer(h, { type: 'redo' })
    expect(h.present.clips).toHaveLength(2)
    expect(historyReducer(h, { type: 'redo' })).toBe(h)
  })
})

describe('snapping', () => {
  it('lists file edges and cuts', () => {
    const t = splitRange(initialTimeline(60), 10, 30) as Timeline
    expect(snapPoints(t.clips)).toEqual([0, 10, 30, 60])
  })

  it('snaps to the nearest point within the threshold only', () => {
    expect(snapTo(10.3, [0, 10, 30, 60], 0.5)).toBe(10)
    expect(snapTo(10.6, [0, 10, 30, 60], 0.5)).toBeNull()
    expect(snapTo(10.4, [0, 10, 10.6, 60], 0.5)).toBe(10.6)
    expect(snapTo(59.8, [0, 60], 0.5)).toBe(60)
  })
})
