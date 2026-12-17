import { describe, expect, it } from 'vitest'
import {
  animate,
  animateAt,
  applyEdit,
  clearKeys,
  contentTime,
  easeAt,
  editAt,
  flattenPath,
  interpolate,
  type Keyframe,
  keyTimes,
  moveKeys,
  removeKeysAt,
  setEaseAt,
  stepKey,
  timelineTime,
  toggleKey,
  trackState,
  unflattenPath,
  visibleKeyTimes,
} from './keyframes'
import {
  cornerPoint,
  defaultMask,
  defaultShape,
  insertPoint,
  type PathPoint,
  segmentAt,
  toggleSmooth,
} from './mask'
import { addChannel, emptyProject, splitClips, textClip, type VClip } from './project'
import { layersAt } from './scene'
import { newTextData, textPresets } from './text'

const clipAt = (start = 2, duration = 4): VClip =>
  textClip('ch', newTextData(textPresets[0], 'hi'), start, duration)

/** Content time of timeline time `t` for the test clip. */
const ctOf = (c: VClip, t: number) => contentTime(c, t)

/** A clip moving right by 100 px over its first two seconds. */
function moving(ease: Keyframe['ease'] = 'linear'): VClip {
  let c = clipAt()
  c = toggleKey(c, 'position', ctOf(c, 2))
  c = setEaseAt(c, ctOf(c, 2), ease)
  c = editAt({ ...emptyProject(), clips: [c] }, c.id, { transform: { ...c.transform, x: 100 } }, 4)
    .clips[0]
  return c
}

describe('easing', () => {
  it('starts at 0 and ends at 1', () => {
    for (const e of ['linear', 'smooth', 'in', 'out'] as const) {
      expect(easeAt(e, 0)).toBeCloseTo(0)
      expect(easeAt(e, 1)).toBeCloseTo(1)
    }
    expect(easeAt('in', 0.5)).toBeLessThan(0.5)
    expect(easeAt('out', 0.5)).toBeGreaterThan(0.5)
    expect(easeAt('smooth', 0.5)).toBeCloseTo(0.5)
    expect(easeAt('hold', 0.99)).toBe(0)
  })

  it('interpolates between keyframes and holds outside them', () => {
    const keys: Keyframe[] = [
      { t: 1, v: [0, 10], ease: 'linear' },
      { t: 3, v: [100, 30], ease: 'linear' },
    ]
    expect(interpolate(keys, 0)).toEqual([0, 10])
    expect(interpolate(keys, 2)).toEqual([50, 20])
    expect(interpolate(keys, 9)).toEqual([100, 30])
  })

  it('holds outlines whose point counts differ', () => {
    const keys: Keyframe[] = [
      { t: 0, v: [1, 2, 3, 4, 5, 6], ease: 'linear' },
      { t: 1, v: [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1], ease: 'linear' },
    ]
    expect(interpolate(keys, 0.5)).toEqual(keys[0].v)
  })
})

describe('keyframes on a clip', () => {
  it('animates position between two keyframes', () => {
    const c = moving()
    expect(c.keys?.position).toHaveLength(2)
    expect(animateAt(c, 2).transform.x).toBeCloseTo(0)
    expect(animateAt(c, 3).transform.x).toBeCloseTo(50)
    expect(animateAt(c, 5).transform.x).toBeCloseTo(100)
    // Outside the clip, it shows as at its nearest edge.
    expect(animateAt(c, 100).transform.x).toBeCloseTo(100)
  })

  it('keeps values that are not animated as plain edits', () => {
    const c = moving()
    const ct = ctOf(c, 3)
    const edited = applyEdit(
      c,
      { ...animate(c, ct), transform: { ...animate(c, ct).transform, scale: 2 } },
      ct,
    )
    expect(edited.transform.scale).toBe(2)
    expect(edited.keys?.scale).toBeUndefined()
    // The position keyframes are untouched, and no new one appeared.
    expect(edited.keys?.position).toHaveLength(2)
    expect(edited.transform.x).toBe(0)
  })

  it('adds a keyframe when an animated value changes', () => {
    const c = moving()
    const ct = ctOf(c, 3)
    const shown = animate(c, ct)
    const edited = applyEdit(c, { ...shown, transform: { ...shown.transform, x: -40 } }, ct)
    expect(edited.keys?.position).toHaveLength(3)
    expect(animate(edited, ct).transform.x).toBeCloseTo(-40)
  })

  it('reports where keyframes are and steps between them', () => {
    const c = moving()
    expect(trackState(c, 'position', ctOf(c, 2))).toBe('on')
    expect(trackState(c, 'position', ctOf(c, 3))).toBe('off')
    expect(trackState(c, 'scale', ctOf(c, 3))).toBe('none')
    expect(visibleKeyTimes(c)).toEqual([2, 4])
    const next = stepKey(c, ctOf(c, 2), 1)
    expect(next !== null && timelineTime(c, next)).toBeCloseTo(4)
    expect(stepKey(c, ctOf(c, 2), -1)).toBeNull()
  })

  it('leaves the value in place when the last keyframe goes', () => {
    let c = moving()
    c = toggleKey(c, 'position', ctOf(c, 2))
    expect(c.keys?.position).toHaveLength(1)
    c = toggleKey(c, 'position', ctOf(c, 4))
    expect(c.keys).toBeUndefined()
    expect(c.transform.x).toBe(100)
  })

  it('moves, eases, removes and clears keyframes', () => {
    const c = moving()
    const moved = moveKeys(c, ctOf(c, 4), ctOf(c, 3))
    expect(animateAt(moved, 3).transform.x).toBeCloseTo(100)
    // Moving past the clip's end stops at the end.
    const far = moveKeys(c, ctOf(c, 4), ctOf(c, 50))
    expect(keyTimes(far).map((t) => timelineTime(far, t))).toEqual([2, 6])
    const held = setEaseAt(c, ctOf(c, 2), 'hold')
    expect(animateAt(held, 3.9).transform.x).toBe(0)
    const removed = removeKeysAt(c, ctOf(c, 4))
    expect(removed.keys?.position).toHaveLength(1)
    const cleared = clearKeys(c, ctOf(c, 3))
    expect(cleared.keys).toBeUndefined()
    expect(cleared.transform.x).toBeCloseTo(50)
  })

  it('keeps keyframes on the same picture when a clip is split', () => {
    const c = moving()
    const p = { ...emptyProject(), clips: [c] }
    const { project } = splitClips(p, 3)
    const [left, right] = [...project.clips].sort((a, b) => a.start - b.start)
    expect(animateAt(left, 2.5).transform.x).toBeCloseTo(25)
    expect(animateAt(right, 3.5).transform.x).toBeCloseTo(75)
  })

  it('animates what the scene draws', () => {
    const a = addChannel(emptyProject(), 'visual', 'V')
    const c = { ...moving(), trackId: a.channel.id }
    const p = { ...a.project, clips: [c] }
    const layer = layersAt(p, 3, () => undefined)[0]
    expect(layer.kind === 'clip' && layer.clip.transform.x).toBeCloseTo(50)
  })

  it('animates a shape mask', () => {
    let c: VClip = { ...clipAt(), mask: { ...defaultMask, kind: 'shape', shape: defaultShape } }
    c = toggleKey(c, 'mask.size', ctOf(c, 2))
    const at4 = animate(c, ctOf(c, 4))
    const mask = at4.mask
    if (!mask) throw new Error('no mask')
    c = applyEdit(
      c,
      { ...at4, mask: { ...mask, shape: { ...mask.shape, width: 1, height: 1 } } },
      ctOf(c, 4),
    )
    expect(animateAt(c, 3).mask?.shape.width).toBeCloseTo(0.8)
  })
})

describe('pen outlines', () => {
  const square: PathPoint[] = [
    cornerPoint(-0.2, -0.2),
    cornerPoint(0.2, -0.2),
    cornerPoint(0.2, 0.2),
    cornerPoint(-0.2, 0.2),
  ]

  it('flatten and come back', () => {
    expect(unflattenPath(flattenPath(square))).toEqual(square)
  })

  it('morphs between two outlines of the same points', () => {
    const big = square.map((p) => ({ ...p, x: p.x * 2, y: p.y * 2 }))
    let c: VClip = {
      ...clipAt(),
      mask: {
        ...defaultMask,
        kind: 'shape',
        shape: { ...defaultShape, shape: 'pen', path: square },
      },
    }
    c = toggleKey(c, 'mask.path', ctOf(c, 2))
    const at4 = animate(c, ctOf(c, 4))
    const mask = at4.mask
    if (!mask) throw new Error('no mask')
    c = applyEdit(c, { ...at4, mask: { ...mask, shape: { ...mask.shape, path: big } } }, ctOf(c, 4))
    expect(animateAt(c, 3).mask?.shape.path?.[0].x).toBeCloseTo(-0.3)
  })

  it('adds a point on a line without changing the outline', () => {
    const curved = toggleSmooth(square, 0)
    const mid = segmentAt(curved[0], curved[1], 0.5)
    const next = insertPoint(curved, 0, 0.5)
    expect(next).toHaveLength(5)
    expect(next[1].x).toBeCloseTo(mid.x)
    expect(next[1].y).toBeCloseTo(mid.y)
    // Halves of the old segment trace the same curve.
    const q = segmentAt(curved[0], curved[1], 0.25)
    const r = segmentAt(next[0], next[1], 0.5)
    expect(r.x).toBeCloseTo(q.x)
    expect(r.y).toBeCloseTo(q.y)
  })

  it('turns points smooth and back to corners', () => {
    const smooth = toggleSmooth(square, 1)
    expect(smooth[1].outX).not.toBe(0)
    expect(toggleSmooth(smooth, 1)[1]).toEqual(square[1])
  })
})
