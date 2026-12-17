import { describe, expect, it } from 'vitest'
import {
  blendById,
  blendModes,
  clampMask,
  defaultMask,
  defaultShape,
  maskLabel,
  matteChannels,
  matteScale,
  matteTime,
  shapeDefaults,
} from './mask'
import {
  addChannel,
  addTextClip,
  emptyProject,
  textClip,
  updateClip,
  type VProject,
} from './project'
import { layersAt, pictureClips } from './scene'
import { newTextData, textPresets } from './text'

/** Text above, a clip below on its own channel: enough to try stencils and blends. */
function twoChannels(): { p: VProject; topId: string; bottomId: string; clipId: string } {
  const a = addChannel(emptyProject(), 'visual', 'Bottom')
  const b = addChannel(a.project, 'visual', 'Top')
  let p = b.project
  // Visual channels go on top: b is above a.
  const top = p.tracks.findIndex((t) => t.id === b.channel.id)
  const bottom = p.tracks.findIndex((t) => t.id === a.channel.id)
  expect(top).toBeLessThan(bottom)
  p = addTextClip(p, {
    channelId: b.channel.id,
    data: newTextData(textPresets[0]),
    at: 0,
    duration: 4,
  })
  const below = textClip(a.channel.id, newTextData(textPresets[0], 'below'), 0, 4)
  p = { ...p, clips: [...p.clips, below] }
  return { p, topId: b.channel.id, bottomId: a.channel.id, clipId: below.id }
}

describe('blend modes', () => {
  it('have unique ids and shader codes, normal first', () => {
    expect(blendModes[0].id).toBe('normal')
    expect(new Set(blendModes.map((b) => b.code)).size).toBe(blendModes.length)
    expect(blendModes).toHaveLength(17)
    expect(blendById(undefined).id).toBe('normal')
  })

  it('mark the layer so the compositor mixes it', () => {
    const { p, clipId } = twoChannels()
    const plain = layersAt(p, 1, () => undefined)
    expect(plain.every((l) => l.kind === 'effect' || !l.mix)).toBe(true)
    const screened = layersAt(updateClip(p, clipId, { blend: 'screen' }), 1, () => undefined)
    const bottom = screened[0]
    expect(bottom.kind !== 'effect' && bottom.mix?.blend).toBe('screen')
  })
})

describe('shape masks', () => {
  it('starts lines and bands across the clip', () => {
    expect(shapeDefaults('line', defaultShape)).toMatchObject({ width: 1, height: 0 })
    expect(shapeDefaults('mirror', defaultShape)).toMatchObject({ height: 0.4 })
    const back = shapeDefaults('ellipse', shapeDefaults('line', defaultShape))
    expect(back).toMatchObject({ width: 0.6, height: 0.6 })
    expect(shapeDefaults('polygon', defaultShape).points).toBe(6)
  })

  it('keeps values in range', () => {
    const m = clampMask({
      ...defaultMask,
      shape: { ...defaultShape, feather: 3, rotation: 270, points: 40 },
    })
    expect(m.shape.feather).toBe(1)
    expect(m.shape.rotation).toBe(-90)
    expect(m.shape.points).toBe(12)
  })

  it('labels masked clips', () => {
    const { p, clipId } = twoChannels()
    const clip = p.clips.find((c) => c.id === clipId)
    if (!clip) throw new Error('no clip')
    expect(maskLabel(clip)).toBeNull()
    expect(maskLabel({ ...clip, mask: { ...defaultMask, kind: 'shape' } })).toBe('Ellipse')
    expect(maskLabel({ ...clip, mask: { ...defaultMask, kind: 'channel' } })).toBe('Track matte')
    // A media mask with nothing picked does nothing yet.
    expect(maskLabel({ ...clip, mask: { ...defaultMask, kind: 'media' } })).toBeNull()
  })
})

describe('media masks', () => {
  const media = defaultMask.media
  it('times a video mask along with, looping, or frozen', () => {
    const video = { ...media, mediaKind: 'video' as const }
    expect(matteTime(video, 3, 2)).toBeCloseTo(2 - 1e-3)
    expect(matteTime({ ...video, timing: 'loop' }, 3, 2)).toBeCloseTo(1)
    expect(matteTime({ ...video, timing: 'freeze' }, 3, 2)).toBe(0)
    expect(matteTime(media, 3, 2)).toBe(0)
  })

  it('fills, fits or stretches the mask picture over the clip', () => {
    // A wide mask on a square clip.
    expect(matteScale('fill', 1, 2)).toEqual([0.5, 1])
    expect(matteScale('fit', 1, 2)).toEqual([1, 2])
    expect(matteScale('stretch', 1, 2)).toEqual([1, 1])
    // A tall one.
    expect(matteScale('fill', 1, 0.5)).toEqual([1, 0.5])
    expect(matteScale('fit', 1, 0.5)).toEqual([2, 1])
  })

  it('loads the mask picture as a clip of its own', () => {
    const { p, clipId } = twoChannels()
    const masked = updateClip(p, clipId, {
      mask: {
        ...defaultMask,
        kind: 'media',
        media: { ...media, mediaId: 'm1', mediaKind: 'video', timing: 'loop' },
      },
    })
    const layers = layersAt(masked, 3, (id) => (id === 'm1' ? 2 : undefined))
    const bottom = layers[0]
    if (bottom.kind !== 'clip') throw new Error('expected a clip')
    expect(bottom.matte?.clip.sourceId).toBe('m1')
    expect(bottom.matte?.clip.kind).toBe('video')
    expect(bottom.matte?.sourceTime).toBeCloseTo(1)
    expect(pictureClips(layers).some((l) => l.clip.id === `${clipId}~matte`)).toBe(true)
  })
})

describe('channel above as a stencil', () => {
  it('hides the stencil channel and hands it to the clip below', () => {
    const { p, clipId, topId } = twoChannels()
    expect(layersAt(p, 1, () => undefined)).toHaveLength(2)
    const masked = updateClip(p, clipId, { mask: { ...defaultMask, kind: 'channel' } })
    expect([...matteChannels(masked)]).toEqual([topId])
    const layers = layersAt(masked, 1, () => undefined)
    expect(layers).toHaveLength(1)
    const only = layers[0]
    if (only.kind === 'effect') throw new Error('expected a picture')
    expect(only.mix?.stencil?.layer?.kind).toBe('clip')
    expect(only.mix?.stencil?.use).toBe('alpha')
    // Its clips still load, to draw the stencil.
    expect(pictureClips(layers)).toHaveLength(2)
  })

  it('shows nothing where the stencil channel is empty', () => {
    const { p, clipId } = twoChannels()
    const masked = updateClip(p, clipId, { mask: { ...defaultMask, kind: 'channel' } })
    const longer = {
      ...masked,
      clips: masked.clips.map((c) => (c.id === clipId ? { ...c, duration: 8 } : c)),
    }
    const layers = layersAt(longer, 6, () => undefined)
    const only = layers[0]
    if (only.kind === 'effect') throw new Error('expected a picture')
    expect(only.mix?.stencil?.layer).toBeNull()
  })
})
