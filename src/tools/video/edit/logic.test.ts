import { describe, expect, it } from 'vitest'
import { filterGroups, filterPresets, neutral, resolveFilter } from './filters'
import {
  accepts,
  addChannel,
  addMediaClip,
  audioView,
  channelLabel,
  detachAudio,
  emptyProject,
  IMAGE_HANDLE,
  moveClip,
  nextClip,
  reorderChannel,
  setChannelTransitions,
  setTransition,
  splitClips,
  transitionCuts,
  trimClip,
  type VProject,
} from './project'
import { layersAt } from './scene'
import { estimateBytes, frameSize, videoBitrate } from './settings'
import {
  boxOf,
  corners,
  fillScale,
  fitSize,
  hitBox,
  identityTransform,
  normalizeAngle,
  quadMatrix,
  snapAngle,
  snapMove,
} from './transform'
import {
  defaultTransition,
  ease,
  MAX_TRANSITION,
  transitionGroups,
  transitions,
} from './transitions'

/** A project with a visual channel holding two touching 4 s video clips and an audio channel. */
function sample() {
  let p: VProject = emptyProject()
  const audio = addChannel(p, 'audio')
  p = audio.project
  const visual = addChannel(p, 'visual')
  p = visual.project
  p = addMediaClip(p, {
    channelId: visual.channel.id,
    mediaId: 'm1',
    name: 'a',
    kind: 'video',
    duration: 4,
    at: 0,
  })
  p = addMediaClip(p, {
    channelId: visual.channel.id,
    mediaId: 'm2',
    name: 'b',
    kind: 'video',
    duration: 4,
    at: 4,
  })
  p = addMediaClip(p, {
    channelId: audio.channel.id,
    mediaId: 'm3',
    name: 'm',
    kind: 'audio',
    duration: 10,
    at: 0,
  })
  return { p, visual: visual.channel, audio: audio.channel }
}

describe('settings', () => {
  it('sizes frames with the short side at 720 or 1080, even numbers', () => {
    expect(frameSize('9:16', 'fhd')).toEqual({ width: 1080, height: 1920 })
    expect(frameSize('9:16', 'hd')).toEqual({ width: 720, height: 1280 })
    expect(frameSize('16:9', 'fhd')).toEqual({ width: 1920, height: 1080 })
    expect(frameSize('4:5', 'fhd')).toEqual({ width: 1080, height: 1350 })
    expect(frameSize('21:9', 'hd')).toEqual({ width: 1680, height: 720 })
    expect(frameSize('1:1', 'hd')).toEqual({ width: 720, height: 720 })
  })

  it('scales the bitrate with frame area and frame rate', () => {
    const base = videoBitrate({ ratio: '9:16', size: 'fhd', fps: 30 }, 'high')
    expect(base).toBe(10_000_000)
    expect(videoBitrate({ ratio: '16:9', size: 'fhd', fps: 30 }, 'high')).toBe(base)
    expect(videoBitrate({ ratio: '1:1', size: 'fhd', fps: 30 }, 'high')).toBeLessThan(base)
    expect(videoBitrate({ ratio: '9:16', size: 'fhd', fps: 60 }, 'high')).toBe(15_000_000)
  })

  it('estimates the file size from both bitrates', () => {
    expect(estimateBytes(8, 1_000_000, 192)).toBe(8 * (1_192_000 / 8))
  })
})

describe('transform', () => {
  const frame = { width: 1080, height: 1920 }

  it('fits media inside the frame and knows the fill scale', () => {
    expect(fitSize({ width: 1920, height: 1080 }, frame)).toEqual({ width: 1080, height: 607.5 })
    expect(fillScale({ width: 1920, height: 1080 }, frame)).toBeCloseTo(1920 / 607.5)
  })

  it('places the box from the center and rotates its corners', () => {
    const box = boxOf(
      { ...identityTransform, x: 10, rotation: 90 },
      { width: 100, height: 100 },
      { width: 200, height: 100 },
    )
    expect(box.cx).toBe(110)
    const c = corners(box)
    expect(c[0][0]).toBeCloseTo(160)
    expect(c[0][1]).toBeCloseTo(0)
    expect(hitBox(box, 110, 50)).toBe(true)
    expect(hitBox(box, 10, 50)).toBe(false)
  })

  it('maps the unit quad to clip space', () => {
    const box = boxOf(identityTransform, frame, frame)
    const m = quadMatrix(box, frame)
    // Top-left corner (-0.5, -0.5) lands at clip (-1, 1).
    const x = m[0] * -0.5 + m[3] * -0.5 + m[6]
    const y = m[1] * -0.5 + m[4] * -0.5 + m[7]
    expect(x).toBeCloseTo(-1)
    expect(y).toBeCloseTo(1)
  })

  it('snaps a box to the frame center and edges', () => {
    const near = { cx: 543, cy: 400, width: 200, height: 200, angle: 0 }
    const s = snapMove(near, frame, 8)
    expect(s.dx).toBe(-3)
    expect(s.guides).toContainEqual({ axis: 'x', at: 540 })
    const edge = { cx: 104, cy: 960, width: 200, height: 200, angle: 0 }
    expect(snapMove(edge, frame, 8).dx).toBe(-4)
    const rotated = { ...edge, angle: 0.3 }
    expect(snapMove(rotated, frame, 8).dx).toBe(0)
  })

  it('snaps and normalizes angles', () => {
    expect(snapAngle(22)).toBe(15)
    expect(snapAngle(23)).toBe(30)
    expect(normalizeAngle(190)).toBe(-170)
    expect(normalizeAngle(-360)).toBe(0)
  })
})

describe('filters', () => {
  it('has 30 presets with unique ids, in known groups', () => {
    expect(filterPresets).toHaveLength(30)
    expect(new Set(filterPresets.map((f) => f.id)).size).toBe(30)
    for (const f of filterPresets) expect(filterGroups).toContain(f.group)
  })

  it('blends from neutral by intensity and stacks adjustments', () => {
    const none = resolveFilter({
      preset: 'bw',
      intensity: 0,
      adjust: { brightness: 0, contrast: 0, saturation: 0, temperature: 0 },
    })
    expect(none).toEqual(neutral)
    const half = resolveFilter({
      preset: 'bw',
      intensity: 0.5,
      adjust: { brightness: 0, contrast: 0, saturation: 0, temperature: 0 },
    })
    expect(half.saturation).toBeCloseTo(0.5)
    const adjusted = resolveFilter({
      preset: 'original',
      intensity: 1,
      adjust: { brightness: 40, contrast: 0, saturation: -100, temperature: 0 },
    })
    expect(adjusted.brightness).toBeCloseTo(0.1)
    expect(adjusted.saturation).toBe(0)
  })
})

describe('transitions', () => {
  it('has 30 transitions with unique ids and shader cases 1..30', () => {
    expect(transitions).toHaveLength(30)
    expect(new Set(transitions.map((t) => t.id)).size).toBe(30)
    expect(transitions.map((t) => t.shader).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 30 }, (_, i) => i + 1),
    )
    for (const t of transitions) expect(transitionGroups).toContain(t.group)
  })

  it('eases progress and clamps it', () => {
    expect(ease(0.5, 'linear')).toBe(0.5)
    expect(ease(0.5, 'ease-in-out')).toBe(0.5)
    expect(ease(0.25, 'ease-in')).toBe(0.0625)
    expect(ease(2, 'ease-out')).toBe(1)
  })
})

describe('project', () => {
  it('puts visual channels on top and audio channels at the bottom', () => {
    const { p, visual, audio } = sample()
    expect(p.tracks.map((t) => t.id)).toEqual([visual.id, audio.id])
    expect(channelLabel(p, visual)).toBe('Video')
  })

  it('refuses clips a channel cannot hold', () => {
    const { p, audio } = sample()
    expect(accepts(audio, 'image')).toBe(false)
    const same = addMediaClip(p, {
      channelId: audio.id,
      mediaId: 'x',
      name: 'x',
      kind: 'image',
      duration: 3,
      at: 0,
    })
    expect(same).toBe(p)
    const picture = p.clips.find((c) => c.kind === 'video')
    if (!picture) throw new Error('no clip')
    expect(
      moveClip(p, picture.id, audio.id, 20).clips.find((c) => c.id === picture.id)?.trackId,
    ).toBe(picture.trackId)
  })

  it('reorders channels by index', () => {
    const { p, visual, audio } = sample()
    expect(reorderChannel(p, audio.id, 0).tracks.map((t) => t.id)).toEqual([audio.id, visual.id])
    expect(reorderChannel(p, audio.id, 1)).toBe(p)
  })

  it('lets image clips stretch both ways', () => {
    let { p, visual } = sample()
    p = addMediaClip(p, {
      channelId: visual.id,
      mediaId: 'img',
      name: 'i',
      kind: 'image',
      duration: 3,
      at: 20,
    })
    const image = p.clips.find((c) => c.kind === 'image')
    if (!image) throw new Error('no image')
    expect(image.offset).toBe(IMAGE_HANDLE)
    const longer = trimClip(p, image.id, 'end', 40, 0)
    expect(longer.clips.find((c) => c.id === image.id)?.duration).toBe(20)
    const earlier = trimClip(p, image.id, 'start', 12, 0)
    expect(earlier.clips.find((c) => c.id === image.id)?.start).toBe(12)
  })

  it('sets transitions only on touching picture clips, within both lengths', () => {
    const { p } = sample()
    const [a, b] = p.clips.filter((c) => c.kind === 'video').sort((x, y) => x.start - y.start)
    expect(nextClip(p, a)?.id).toBe(b.id)
    const withT = setTransition(p, a.id, { ...defaultTransition, duration: 10 })
    // Capped by the shorter of the two clips (and MAX_TRANSITION).
    expect(withT.clips.find((c) => c.id === a.id)?.transition?.duration).toBe(
      Math.min(MAX_TRANSITION, a.duration, b.duration),
    )
    expect(setTransition(p, b.id, defaultTransition)).toBe(p)
    expect(transitionCuts(withT).map((c) => c.at)).toEqual([4])
    const music = p.clips.find((c) => c.kind === 'audio')
    if (!music) throw new Error('no audio')
    expect(setTransition(p, music.id, defaultTransition)).toBe(p)
  })

  it('applies a transition to every cut of a channel and drops it from split left halves', () => {
    const { p, visual } = sample()
    const all = setChannelTransitions(p, visual.id, defaultTransition)
    expect(transitionCuts(all)).toHaveLength(1)
    const [a] = all.clips.filter((c) => c.kind === 'video').sort((x, y) => x.start - y.start)
    const { project } = splitClips(all, 2, [a.id])
    const left = project.clips.find((c) => c.id === a.id)
    expect(left?.transition).toBeNull()
    expect(transitionCuts(project)).toHaveLength(1)
  })

  it('detaches a video clip sound onto an audio channel', () => {
    const { p } = sample()
    const video = p.clips.find((c) => c.kind === 'video')
    if (!video) throw new Error('no clip')
    expect(audioView(p).clips).toHaveLength(3)
    const { project, audioClipId } = detachAudio(p, video.id)
    const audio = project.clips.find((c) => c.id === audioClipId)
    expect(audio?.kind).toBe('audio')
    expect(audio?.start).toBe(video.start)
    expect(project.clips.find((c) => c.id === video.id)?.detachAudio).toBe(true)
    expect(audioView(project).clips.map((c) => c.id)).not.toContain(video.id)
  })
})

describe('scene', () => {
  const durations = () => 4

  it('draws visible picture channels bottom to top', () => {
    let { p, visual } = sample()
    const top = addChannel(p, 'visual')
    p = addMediaClip(top.project, {
      channelId: top.channel.id,
      mediaId: 'logo',
      name: 'l',
      kind: 'image',
      duration: 3,
      at: 1,
    })
    const layers = layersAt(p, 2, durations)
    expect(layers.map((l) => (l.kind === 'clip' ? l.clip.trackId : ''))).toEqual([
      visual.id,
      top.channel.id,
    ])
    const image = layers[1]
    expect(image.kind === 'clip' && image.sourceTime).toBe(0)
    const hidden = {
      ...p,
      tracks: p.tracks.map((t) => (t.id === visual.id ? { ...t, visible: false } : t)),
    }
    expect(layersAt(hidden, 2, durations)).toHaveLength(1)
  })

  it('builds a transition layer around the cut and holds the last frame', () => {
    const { p } = sample()
    const [a] = p.clips.filter((c) => c.kind === 'video').sort((x, y) => x.start - y.start)
    const withT = setTransition(p, a.id, { id: 'wipe-left', duration: 1, easing: 'linear' })
    const at = layersAt(withT, 4.25, durations)
    expect(at).toHaveLength(1)
    const layer = at[0]
    if (layer.kind !== 'transition') throw new Error('expected a transition')
    expect(layer.progress).toBeCloseTo(0.75)
    expect(layer.from.sourceTime).toBeCloseTo(4 - 1e-3)
    expect(layer.to.sourceTime).toBeCloseTo(0.25)
    expect(layersAt(withT, 3.4, durations)[0].kind).toBe('clip')
  })
})
