import { describe, expect, it } from 'vitest'
import { matteChannels } from './mask'
import { addChannel, duplicateChannel, emptyProject, type VClip, type VProject } from './project'

const clip = (id: string, trackId: string, extra: Partial<VClip> = {}) =>
  ({
    id,
    trackId,
    sourceId: 'm1',
    name: id,
    kind: 'video',
    start: 0,
    offset: 0,
    duration: 3,
    gain: 1,
    fadeIn: 0,
    fadeOut: 0,
    ...extra,
  }) as VClip

/** Two visual channels: `a` on top, `b` under it, one clip each. */
function setup(maskB = false): VProject {
  const one = addChannel(emptyProject(), 'visual')
  const two = addChannel(one.project, 'visual')
  // addChannel puts the newest on top: two is above one.
  const a = two.channel.id
  const b = one.channel.id
  return {
    ...two.project,
    clips: [
      clip('ca', a),
      clip('cb', b, maskB ? ({ mask: { kind: 'channel' } } as Partial<VClip>) : {}),
    ],
  }
}

describe('duplicateChannel', () => {
  it('copies the channel and its clips right above it, selected', () => {
    const p = setup()
    const b = p.tracks[1]
    const q = duplicateChannel(p, b.id)
    expect(q.tracks).toHaveLength(3)
    const copy = q.tracks[1]
    expect(q.tracks[2].id).toBe(b.id)
    expect(copy.name).toBe(`${b.name} copy`)
    expect(copy.kind).toBe(b.kind)
    const copied = q.clips.filter((c) => c.trackId === copy.id)
    expect(copied).toHaveLength(1)
    expect(copied[0].id).not.toBe('cb')
    expect(copied[0].start).toBe(0)
    expect(q.selection).toEqual([copied[0].id])
    expect(q.activeTrack).toBe(copy.id)
    // The original is untouched.
    expect(q.clips.filter((c) => c.trackId === b.id).map((c) => c.id)).toEqual(['cb'])
  })

  it('copies a track matte together with its stencil, so both pairs keep their look', () => {
    const p = setup(true)
    const [a, b] = p.tracks
    expect([...matteChannels(p)]).toEqual([a.id])
    const q = duplicateChannel(p, b.id)
    expect(q.tracks).toHaveLength(4)
    expect(q.tracks.slice(2).map((t) => t.id)).toEqual([a.id, b.id])
    const stencils = matteChannels(q)
    expect(stencils.size).toBe(2)
    expect(stencils.has(a.id)).toBe(true)
    expect(stencils.has(q.tracks[0].id)).toBe(true)
  })

  it('numbers copies of copies', () => {
    const p = setup()
    const b = p.tracks[1]
    const once = duplicateChannel(p, b.id)
    const twice = duplicateChannel(once, once.tracks[1].id)
    expect(twice.tracks.map((t) => t.name)).toContain(`${b.name} copy 2`)
  })

  it('leaves the project as it is for an unknown channel', () => {
    const p = setup()
    expect(duplicateChannel(p, 'nope')).toBe(p)
  })
})
