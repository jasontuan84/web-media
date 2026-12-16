import { describe, expect, it } from 'vitest'
import {
  addClip,
  addTrack,
  audibleTracks,
  type Clip,
  deleteClips,
  duplicateClips,
  emptyProject,
  fadeEnvelope,
  freeStart,
  historyReducer,
  moveClip,
  type Project,
  projectDuration,
  removeTrack,
  snapTo,
  splitClips,
  trimClip,
  updateClip,
  updateTrack,
} from './project'

/** One track with clips of the given [start, duration]. */
function setup(...spans: [number, number][]): { project: Project; trackId: string } {
  let { project, track } = addTrack(emptyProject())
  for (const [at, duration] of spans) {
    project = addClip(project, { trackId: track.id, sourceId: 's', name: 'a', duration, at })
  }
  return { project, trackId: track.id }
}

const spans = (clips: Clip[]) =>
  [...clips].sort((a, b) => a.start - b.start).map((c) => [c.start, c.duration])

describe('tracks', () => {
  it('gives each new track its own color and makes it active', () => {
    const a = addTrack(emptyProject())
    const b = addTrack(a.project)
    expect(b.track.color).not.toBe(a.track.color)
    expect(b.project.activeTrack).toBe(b.track.id)
  })

  it('removing a track removes its clips and selection', () => {
    const { project, trackId } = setup([0, 5])
    const next = removeTrack(project, trackId)
    expect(next.clips).toHaveLength(0)
    expect(next.selection).toEqual([])
    expect(next.activeTrack).toBeNull()
  })

  it('clamps volume and pan', () => {
    const { project, trackId } = setup()
    const next = updateTrack(project, trackId, { volume: 9, pan: -3 })
    expect(next.tracks[0]).toMatchObject({ volume: 1.5, pan: -1 })
  })

  it('solo wins over unmuted tracks, mute wins over solo', () => {
    const t = (id: string, muted = false, solo = false) =>
      ({ id, name: id, color: '', volume: 1, pan: 0, muted, solo }) as const
    expect([...audibleTracks([t('a'), t('b', true)])]).toEqual(['a'])
    expect([...audibleTracks([t('a'), t('b', false, true)])]).toEqual(['b'])
    expect([...audibleTracks([t('a', true, true), t('b')])]).toEqual([])
  })
})

describe('placement', () => {
  it('adds a clip at the next free spot', () => {
    const { project } = setup([0, 5], [2, 3])
    expect(spans(project.clips)).toEqual([
      [0, 5],
      [5, 3],
    ])
  })

  it('finds the free start nearest to the wanted one', () => {
    const { project, trackId } = setup([0, 5], [10, 5])
    expect(freeStart(project.clips, trackId, 3, 6)).toBe(6)
    // Overlaps the first clip: nearest fit is right after it.
    expect(freeStart(project.clips, trackId, 3, 4)).toBe(5)
    // Overlaps the second: nearest fit ends where it starts.
    expect(freeStart(project.clips, trackId, 3, 9)).toBe(7)
    // Too long for the gap: goes after the last clip.
    expect(freeStart(project.clips, trackId, 8, 6)).toBe(15)
  })

  it('moves a clip to another track and time', () => {
    const { project, trackId } = setup([0, 5])
    const { project: two, track } = addTrack(project)
    const id = two.clips[0].id
    const moved = moveClip(two, id, track.id, 3)
    expect(moved.clips[0]).toMatchObject({ trackId: track.id, start: 3 })
    // Back onto the first track, clamped at 0.
    expect(moveClip(moved, id, trackId, -2).clips[0]).toMatchObject({ trackId, start: 0 })
  })

  it('a move into an occupied spot lands next to the neighbour', () => {
    const { project } = setup([0, 5], [5, 5])
    const second = project.clips[1].id
    expect(moveClip(project, second, project.tracks[0].id, 2).clips[1].start).toBe(5)
  })
})

describe('split and delete', () => {
  it('splits the clip under the playhead and selects the right half', () => {
    const { project } = setup([0, 10])
    const { project: next, count } = splitClips(project, 4)
    expect(count).toBe(1)
    expect(spans(next.clips)).toEqual([
      [0, 4],
      [4, 6],
    ])
    const right = next.clips.find((c) => c.start === 4)
    expect(right?.offset).toBe(4)
    expect(next.selection).toEqual([right?.id])
  })

  it('splits only the given clips', () => {
    const { project } = setup([0, 10])
    const two = addTrack(project)
    const both = addClip(two.project, {
      trackId: two.track.id,
      sourceId: 's',
      name: 'b',
      duration: 10,
      at: 0,
    })
    const first = both.clips[0].id
    expect(splitClips(both, 5, [first]).count).toBe(1)
    expect(splitClips(both, 5).count).toBe(2)
  })

  it('refuses a split too close to an edge', () => {
    const { project } = setup([0, 10])
    expect(splitClips(project, 0.01).count).toBe(0)
    expect(splitClips(project, 20).count).toBe(0)
  })

  it('keeps fades on the outer ends of a split', () => {
    const { project } = setup([0, 10])
    const id = project.clips[0].id
    const faded = updateClip(project, id, { fadeIn: 2, fadeOut: 3 })
    const { project: next } = splitClips(faded, 5)
    const [left, right] = [...next.clips].sort((a, b) => a.start - b.start)
    expect([left.fadeIn, left.fadeOut, right.fadeIn, right.fadeOut]).toEqual([2, 0, 0, 3])
  })

  it('delete removes the clip from the project entirely', () => {
    const { project } = setup([0, 4], [4, 4], [8, 4])
    const middle = project.clips[1].id
    const next = deleteClips(project, [middle])
    expect(next.clips).toHaveLength(2)
    expect(next.clips.some((c) => c.id === middle)).toBe(false)
    expect(spans(next.clips)).toEqual([
      [0, 4],
      [8, 4],
    ])
  })

  it('ripple delete closes the gap on that track only', () => {
    const { project } = setup([0, 4], [4, 4], [8, 4])
    const other = addTrack(project)
    const withOther = addClip(other.project, {
      trackId: other.track.id,
      sourceId: 's',
      name: 'b',
      duration: 2,
      at: 10,
    })
    const ids = withOther.clips.slice(0, 2).map((c) => c.id)
    const next = deleteClips(withOther, ids, true)
    expect(next.clips.map((c) => c.start)).toEqual([0, 10])
  })

  it('duplicates right after the original', () => {
    const { project } = setup([0, 4], [4, 4])
    const next = duplicateClips(project, [project.clips[0].id])
    expect(spans(next.clips)).toEqual([
      [0, 4],
      [4, 4],
      [8, 4],
    ])
    expect(projectDuration(next)).toBe(12)
  })
})

describe('trim', () => {
  it('trims the start and keeps the audio in place', () => {
    const { project } = setup([0, 10])
    const id = project.clips[0].id
    const next = trimClip(project, id, 'start', 3, 10)
    expect(next.clips[0]).toMatchObject({ start: 3, offset: 3, duration: 7 })
    // Cannot reach before the source begins.
    expect(trimClip(next, id, 'start', -5, 10).clips[0]).toMatchObject({ start: 0, offset: 0 })
  })

  it('trims the end up to the source length and the next clip', () => {
    const { project } = setup([0, 6], [8, 2])
    const id = project.clips[0].id
    expect(trimClip(project, id, 'end', 20, 10).clips[0].duration).toBe(8)
    expect(trimClip(project, id, 'end', 2, 10).clips[0].duration).toBe(2)
  })
})

describe('fades', () => {
  it('fades never overlap', () => {
    const { project } = setup([0, 4])
    const id = project.clips[0].id
    const next = updateClip(updateClip(project, id, { fadeIn: 3 }), id, { fadeOut: 3 })
    expect(next.clips[0]).toMatchObject({ fadeOut: 3, fadeIn: 1 })
  })

  it('builds a gain envelope from any point in the clip', () => {
    const clip = { duration: 10, gain: 1, fadeIn: 2, fadeOut: 2 }
    expect(fadeEnvelope(clip)).toEqual([
      { at: 0, value: 0 },
      { at: 2, value: 1 },
      { at: 8, value: 1 },
      { at: 10, value: 0 },
    ])
    expect(fadeEnvelope(clip, 1)[0].value).toBeCloseTo(0.5)
    expect(fadeEnvelope(clip, 9)).toEqual([
      { at: 0, value: 0.5 },
      { at: 1, value: 0 },
    ])
  })
})

describe('history and snapping', () => {
  it('undoes and redoes commits, not selections', () => {
    const { project } = setup([0, 4])
    let state = historyReducer(
      { past: [], present: project, future: [] },
      { type: 'reset', project },
    )
    const deleted = deleteClips(project, [project.clips[0].id])
    state = historyReducer(state, { type: 'commit', project: deleted })
    state = historyReducer(state, { type: 'select', selection: [] })
    expect(state.past).toHaveLength(1)
    state = historyReducer(state, { type: 'undo' })
    expect(state.present.clips).toHaveLength(1)
    state = historyReducer(state, { type: 'redo' })
    expect(state.present.clips).toHaveLength(0)
  })

  it('snaps to the nearest point in range', () => {
    expect(snapTo(4.9, [0, 5, 10], 0.2)).toBe(5)
    expect(snapTo(4.5, [0, 5, 10], 0.2)).toBeNull()
  })
})
