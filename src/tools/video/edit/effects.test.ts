import { describe, expect, it } from 'vitest'
import {
  clampEffect,
  effectById,
  effectGroups,
  effectStrength,
  effects,
  effectUniforms,
  formatParam,
  MAX_CLIP_EFFECTS,
  newEffect,
} from './effects'
import {
  addChannel,
  addClipEffect,
  addEffectClip,
  addMediaClip,
  emptyProject,
  moveClip,
  projectDuration,
  setClipEffects,
  trimClip,
  type VProject,
} from './project'
import { layerClips, layersAt } from './scene'

describe('effect list', () => {
  it('has 31 effects in 6 groups, each with its own shader case', () => {
    expect(effects).toHaveLength(31)
    for (const g of effectGroups)
      expect(effects.filter((e) => e.group === g).length).toBe(g === 'Light' ? 6 : 5)
    expect(new Set(effects.map((e) => e.id)).size).toBe(31)
    expect(effects.map((e) => e.shader).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 31 }, (_, i) => i + 1),
    )
  })

  it('gives every setting a default inside its range', () => {
    for (const e of effects) {
      expect(e.params.length).toBeLessThanOrEqual(2)
      for (const p of e.params) {
        expect(p.default).toBeGreaterThanOrEqual(p.min)
        expect(p.default).toBeLessThanOrEqual(p.max)
      }
    }
  })

  it('formats settings for their sliders', () => {
    const shake = effectById('shake')
    const mirror = effectById('mirror')
    if (!shake || !mirror) throw new Error('missing')
    expect(formatParam(shake.params[0], 0.5)).toBe('50%')
    expect(formatParam(mirror.params[0], 2, 'mirror')).toBe('Four ways')
  })
})

describe('effect strength', () => {
  const fx = { ...newEffect('glow'), intensity: 0.8, fadeIn: 1, fadeOut: 2 }

  it('ramps in and out at the ends of the segment', () => {
    expect(effectStrength(fx, 0, 10)).toBe(0)
    expect(effectStrength(fx, 0.5, 10)).toBeCloseTo(0.4)
    expect(effectStrength(fx, 5, 10)).toBeCloseTo(0.8)
    expect(effectStrength(fx, 9, 10)).toBeCloseTo(0.4)
    expect(effectStrength(fx, 11, 10)).toBe(0)
  })

  it('is zero when turned off', () => {
    expect(effectStrength({ ...fx, enabled: false }, 5, 10)).toBe(0)
    expect(effectUniforms({ ...fx, enabled: false }, 5, 10)).toBeNull()
  })

  it('sends speed-scaled time, progress and settings to the shader', () => {
    const u = effectUniforms({ ...newEffect('rgb-split'), speed: 2 }, 3, 6)
    expect(u).toMatchObject({ type: 11, time: 6, progress: 0.5, strength: 1 })
    expect(u?.params).toEqual([0.4, 0, 0, 0])
  })

  it('clamps settings and keeps the fades inside the segment', () => {
    const c = clampEffect(
      { ...newEffect('pixelate'), intensity: 3, speed: 0, params: [9], fadeIn: 5, fadeOut: 5 },
      4,
    )
    expect(c).toMatchObject({ intensity: 1, speed: 0.25, params: [1], fadeIn: 4, fadeOut: 0 })
  })
})

function scene() {
  let p: VProject = emptyProject()
  const video = addChannel(p, 'visual')
  p = video.project
  p = addMediaClip(p, {
    channelId: video.channel.id,
    mediaId: 'm1',
    name: 'Clip',
    kind: 'image',
    duration: 6,
    at: 0,
  })
  const clipId = p.selection[0]
  const fxCh = addChannel(p, 'effect')
  p = fxCh.project
  return { p, video: video.channel.id, fx: fxCh.channel.id, clipId }
}

describe('effect segments', () => {
  it('go on effect channels only, above the pictures, without lengthening the video', () => {
    const s = scene()
    expect(s.p.tracks[0].id).toBe(s.fx)
    expect(s.p.tracks[0].name).toBe('Effects 1')
    const onVideo = addEffectClip(s.p, { channelId: s.video, effectId: 'snow', at: 0 })
    expect(onVideo).toBe(s.p)
    const p = addEffectClip(s.p, { channelId: s.fx, effectId: 'snow', at: 5, duration: 4 })
    const seg = p.clips.find((c) => c.kind === 'effect')
    expect(seg).toMatchObject({ name: 'Snow', start: 5, duration: 4 })
    expect(seg?.effects).toHaveLength(1)
    expect(projectDuration(p)).toBe(6)
    // A picture clip cannot move onto an effect channel.
    expect(moveClip(p, s.clipId, s.fx, 0).clips.find((c) => c.id === s.clipId)?.trackId).toBe(
      s.video,
    )
    // Segments stretch freely, like images.
    const seg2 = seg && trimClip(p, seg.id, 'end', 30, 0).clips.find((c) => c.id === seg.id)
    expect(seg2?.duration).toBe(25)
  })

  it('add an effect layer over the pictures below while the segment runs', () => {
    const s = scene()
    const p = addEffectClip(s.p, { channelId: s.fx, effectId: 'rgb-split', at: 1, duration: 2 })
    const at = (t: number) => layersAt(p, t, () => undefined)
    expect(at(0.5).map((l) => l.kind)).toEqual(['clip'])
    expect(at(2).map((l) => l.kind)).toEqual(['clip', 'effect'])
    expect(layerClips(at(2))).toHaveLength(1)
    const hidden = {
      ...p,
      tracks: p.tracks.map((t) => (t.id === s.fx ? { ...t, visible: false } : t)),
    }
    expect(layersAt(hidden, 2, () => undefined).map((l) => l.kind)).toEqual(['clip'])
  })

  it('changing the effect of a segment renames it', () => {
    const s = scene()
    const p = addEffectClip(s.p, { channelId: s.fx, effectId: 'snow', at: 0 })
    const seg = p.clips.find((c) => c.kind === 'effect')
    if (!seg) throw new Error('missing')
    const q = setClipEffects(p, seg.id, [newEffect('rain'), newEffect('bokeh')])
    const changed = q.clips.find((c) => c.id === seg.id)
    expect(changed?.name).toBe('Rain')
    expect(changed?.effects).toHaveLength(1)
  })
})

describe('clip effects', () => {
  it('stack up to the limit on one clip and reach the scene', () => {
    const s = scene()
    let p = s.p
    for (const id of ['shake', 'glow', 'grain', 'snow']) p = addClipEffect(p, s.clipId, id)
    const clip = p.clips.find((c) => c.id === s.clipId)
    expect(clip?.effects.map((e) => e.id)).toEqual(['shake', 'glow', 'grain'])
    expect(clip?.effects).toHaveLength(MAX_CLIP_EFFECTS)
    const [layer] = layersAt(p, 1, () => undefined)
    expect(layer.kind === 'clip' && layer.effects.map((u) => u.type)).toEqual([1, 16, 9])
  })

  it('skip effects that are turned off', () => {
    const s = scene()
    let p = addClipEffect(s.p, s.clipId, 'shake')
    const fx = p.clips.find((c) => c.id === s.clipId)?.effects[0]
    if (!fx) throw new Error('missing')
    p = setClipEffects(p, s.clipId, [{ ...fx, enabled: false }])
    const [layer] = layersAt(p, 1, () => undefined)
    expect(layer.kind === 'clip' && layer.effects).toEqual([])
  })
})
