import { describe, expect, it } from 'vitest'
import { sourceAt, splitClips, trimClip } from '../../audio/edit/project'
import { contentTime, timelineTime } from './keyframes'
import {
  addChannel,
  audioView,
  emptyProject,
  setClipSpeed,
  stretchKey,
  type VClip,
  type VProject,
} from './project'
import { layersAt } from './scene'
import { timeStretch } from './stretch'

/** A 10 s video at 2 s on a channel, and a clip right after it. */
function setup(): { p: VProject; id: string; nextId: string } {
  const ch = addChannel(emptyProject(), 'visual')
  const base = {
    trackId: ch.channel.id,
    sourceId: 'm1',
    name: 'v',
    kind: 'video' as const,
    offset: 1,
    gain: 1,
    fadeIn: 0,
    fadeOut: 0,
    transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, flipX: false, flipY: false },
    filter: {
      preset: 'original',
      intensity: 1,
      adjust: { brightness: 0, contrast: 0, saturation: 0, temperature: 0 },
    },
    background: { mode: 'off' },
    transition: null,
    detachAudio: false,
    effects: [],
  } as unknown as Omit<VClip, 'id' | 'start' | 'duration'>
  const a = { ...base, id: 'a', start: 2, duration: 4 } as VClip
  const b = { ...base, id: 'b', start: 6, duration: 2, offset: 0 } as VClip
  return { p: { ...ch.project, clips: [a, b] }, id: 'a', nextId: 'b' }
}

const find = (p: VProject, id: string) => p.clips.find((c) => c.id === id) as VClip

describe('clip speed', () => {
  it('2x halves the length and pulls the next clip with its end', () => {
    const { p, id, nextId } = setup()
    const q = setClipSpeed(p, id, 2)
    expect(find(q, id).duration).toBe(2)
    expect(find(q, id).speed).toBe(2)
    expect(find(q, nextId).start).toBe(4)
  })

  it('0.5x doubles the length and pushes the next clip', () => {
    const { p, id, nextId } = setup()
    const q = setClipSpeed(p, id, 0.5)
    expect(find(q, id).duration).toBe(8)
    expect(find(q, nextId).start).toBe(10)
  })

  it('stays within 0.25x..4x, and 1x clears the field', () => {
    const { p, id } = setup()
    expect(find(setClipSpeed(p, id, 10), id).speed).toBe(4)
    expect(find(setClipSpeed(p, id, 0.1), id).speed).toBe(0.25)
    expect(find(setClipSpeed(setClipSpeed(p, id, 2), id, 1), id).speed).toBeUndefined()
    expect(find(setClipSpeed(setClipSpeed(p, id, 2), id, 1), id).duration).toBe(4)
  })

  it('shows the same media: source time and keyframe time follow the speed', () => {
    const { p, id } = setup()
    const c = find(setClipSpeed(p, id, 2), id)
    expect(sourceAt(c, 3)).toBe(3)
    expect(contentTime(c, 3)).toBe(3)
    expect(timelineTime(c, 3)).toBe(3)
    const layer = layersAt(setClipSpeed(p, id, 2), 3, () => 20)[0]
    expect(layer.kind === 'clip' && layer.sourceTime).toBe(3)
  })

  it('split and trim keep the media in place at speed', () => {
    const { p, id } = setup()
    const q = setClipSpeed(p, id, 2)
    const split = splitClips(q, 3, [id]).project
    const right = split.clips.find((c) => c.start === 3 && c.sourceId === 'm1')
    expect(right?.offset).toBe(3)
    const trimmed = trimClip(q, id, 'start', 3, 20)
    expect(find(trimmed as VProject, id).offset).toBe(3)
    // The end can go as far as the media: (20 - 1) / 2 seconds.
    const alone = { ...q, clips: q.clips.filter((c) => c.id === id) }
    const long = trimClip(alone, id, 'end', 100, 20)
    expect(find(long as VProject, id).duration).toBeCloseTo(9.5)
  })

  it('kept pitch plays the stretched copy at 1x, once it exists', () => {
    const { p, id } = setup()
    const q = setClipSpeed(p, id, 2)
    const key = stretchKey('m1', 2)
    const without = audioView(q, () => false).clips.find((c) => c.id === id)
    expect(without?.speed).toBe(2)
    const withIt = audioView(q, (k) => k === key).clips.find((c) => c.id === id)
    expect(withIt?.sourceId).toBe(key)
    expect(withIt?.offset).toBe(0.5)
    expect(withIt?.speed).toBeUndefined()
    // Tape speed: the original, played faster.
    const tape = audioView(
      { ...q, clips: q.clips.map((c) => ({ ...c, keepPitch: false })) },
      () => true,
    )
    expect(tape.clips.find((c) => c.id === id)?.sourceId).toBe('m1')
  })
})

describe('time-stretch', () => {
  const rate = 16_000
  const tone = (hz: number, seconds: number) => {
    const x = new Float32Array(rate * seconds)
    for (let i = 0; i < x.length; i++) x[i] = Math.sin((2 * Math.PI * hz * i) / rate) * 0.5
    return x
  }
  /** Rising zero crossings per second, in the middle of the signal. */
  const pitch = (x: Float32Array) => {
    const a = Math.floor(x.length * 0.2)
    const b = Math.floor(x.length * 0.8)
    let n = 0
    for (let i = a + 1; i < b; i++) if (x[i - 1] < 0 && x[i] >= 0) n++
    return (n * rate) / (b - a)
  }

  it('changes the length by the speed', () => {
    const x = tone(220, 2)
    expect(timeStretch([x], 2, rate)[0].length).toBe(x.length / 2)
    expect(timeStretch([x], 0.5, rate)[0].length).toBe(x.length * 2)
  })

  it('keeps the pitch and the level', () => {
    const x = tone(220, 2)
    for (const speed of [0.5, 1.5, 2]) {
      const y = timeStretch([x], speed, rate)[0]
      expect(pitch(y)).toBeGreaterThan(210)
      expect(pitch(y)).toBeLessThan(230)
      let peak = 0
      for (let i = Math.floor(y.length * 0.2); i < y.length * 0.8; i++)
        peak = Math.max(peak, Math.abs(y[i]))
      expect(peak).toBeGreaterThan(0.4)
      expect(peak).toBeLessThan(0.6)
    }
  })

  it('stretches every channel the same way', () => {
    const l = tone(220, 1)
    const r = tone(330, 1)
    const [a, b] = timeStretch([l, r], 1.5, rate)
    expect(a.length).toBe(b.length)
  })
})
