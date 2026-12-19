/**
 * What to draw at a moment of the timeline: for each visible picture
 * channel, bottom to top, either one clip or a transition between two.
 * Shared by the preview and the export, so both show the same frame.
 * Pure and unit-tested.
 */
import { type ColorAdjust, isNeutralColor } from './color'
import { type EffectUniforms, effectUniforms } from './effects'
import { animateAt } from './keyframes'
import { type BlendMode, matteChannels, matteTime } from './mask'
import { type ClipKind, clipEnd, nextClip, type VClip, type VProject } from './project'
import { type TextFrame, textFrame } from './text'
import { ease, type TransitionDef, transitionById } from './transitions'

export interface ClipLayer {
  clip: VClip
  /** Seconds into the media to show (0 for images). */
  sourceTime: number
  /** The clip's own effects at this moment, in order (none when it has none). */
  effects: EffectUniforms[]
  /** Text clips: their animation at this moment. */
  text?: TextFrame
  /** Media mask: a stand-in clip for the mask picture, at its own time. */
  matte?: { clip: VClip; sourceTime: number }
}

/** How a layer joins the frame: blend mode, and the channel above as a stencil. */
export interface LayerMix {
  blend: BlendMode
  /**
   * The channel above as a stencil, when the clip uses it: its layer at this
   * moment, or null when it shows nothing then (so neither does the clip, unless inverted).
   */
  stencil?: { layer: PictureLayer | null; use: 'luma' | 'alpha'; invert: boolean }
}

export type Layer =
  | ({ kind: 'clip'; mix?: LayerMix } & ClipLayer)
  | {
      kind: 'transition'
      from: ClipLayer
      to: ClipLayer
      def: TransitionDef
      /** 0..1, eased. */
      progress: number
      mix?: LayerMix
    }
  /** An effect segment: changes everything drawn so far (the channels below it). */
  | { kind: 'effect'; effect: EffectUniforms }
  /** An adjustment layer: grades everything drawn so far. `time`: seconds into it (grain). */
  | { kind: 'adjust'; color: ColorAdjust; time: number; mix?: never }

/** A layer that draws pictures: one clip, or a transition. */
export type PictureLayer = Exclude<Layer, { kind: 'effect' } | { kind: 'adjust' }>

/** Media lengths, so a transition reaching past the end of a video holds its last frame. */
export type MediaDurations = (mediaId: string) => number | undefined

const FRAME_EPS = 1e-3

function sourceTime(clip: VClip, t: number, kind: ClipKind, durationOf: MediaDurations): number {
  if (kind === 'image' || kind === 'text') return 0
  const raw = clip.offset + (t - clip.start) * (clip.speed ?? 1)
  const length = durationOf(clip.sourceId)
  const max = length === undefined ? raw : Math.max(0, length - FRAME_EPS)
  return Math.min(Math.max(0, raw), max)
}

/** The clip's own effects `t` seconds into the timeline. */
function clipEffects(clip: VClip, t: number): EffectUniforms[] {
  if (!clip.effects?.length) return []
  const local = t - clip.start
  return clip.effects.flatMap((fx) => {
    const u = effectUniforms(fx, local, clip.duration)
    return u ? [u] : []
  })
}

/** A media mask's picture as a clip of its own, so frames load like any clip's. */
function matteOf(clip: VClip, t: number, durationOf: MediaDurations): ClipLayer['matte'] {
  const m = clip.mask
  if (m?.kind !== 'media' || !m.media.mediaId) return undefined
  const id = m.media.mediaId
  const local = t - clip.start
  return {
    clip: {
      ...clip,
      id: `${clip.id}~matte`,
      sourceId: id,
      kind: m.media.mediaKind,
      mask: undefined,
      effects: [],
      text: undefined,
    },
    sourceTime: matteTime(m.media, local, durationOf(id)),
  }
}

const side = (raw: VClip, t: number, durationOf: MediaDurations): ClipLayer => {
  // Keyframed values as they are at this moment.
  const clip = animateAt(raw, t)
  const matte = matteOf(clip, t, durationOf)
  return {
    clip,
    sourceTime: sourceTime(clip, t, clip.kind, durationOf),
    effects: clipEffects(clip, t),
    ...(clip.kind === 'text' && clip.text
      ? { text: textFrame(clip.text, t - clip.start, clip.duration) }
      : {}),
    ...(matte ? { matte } : {}),
  }
}

/** The clip a layer mostly is: the one shown, or the outgoing side of a transition. */
const mainClip = (layer: PictureLayer): VClip =>
  layer.kind === 'clip' ? layer.clip : layer.from.clip

/** The channel's own layer at `t`: one clip, a transition, or nothing. */
function channelLayer(
  p: VProject,
  channelId: string,
  t: number,
  durationOf: MediaDurations,
): PictureLayer | null {
  const clips = p.clips
    .filter((c) => c.trackId === channelId && c.kind !== 'audio' && c.kind !== 'effect')
    .sort((a, b) => a.start - b.start)
  // A transition window takes precedence over the plain clips around it.
  for (const clip of clips) {
    if (!clip.transition) continue
    const next = nextClip(p, clip)
    const def = transitionById(clip.transition.id)
    if (!next || !def) continue
    const half = clip.transition.duration / 2
    const cut = clipEnd(clip)
    if (t >= cut - half && t < cut + half) {
      const linear = (t - (cut - half)) / clip.transition.duration
      return {
        kind: 'transition',
        def,
        progress: ease(linear, clip.transition.easing),
        from: side(clip, t, durationOf),
        to: side(next, t, durationOf),
      }
    }
  }
  const clip = clips.find((c) => t >= c.start && t < clipEnd(c))
  return clip ? { kind: 'clip', ...side(clip, t, durationOf) } : null
}

/** The layers to draw at timeline time `t`, back to front. */
export function layersAt(p: VProject, t: number, durationOf: MediaDurations): Layer[] {
  const layers: Layer[] = []
  const stencils = matteChannels(p)
  for (let i = p.tracks.length - 1; i >= 0; i--) {
    const channel = p.tracks[i]
    if (channel.kind === 'audio' || !channel.visible) continue
    if (channel.kind === 'effect') {
      const segment = p.clips.find(
        (c) => c.trackId === channel.id && c.kind === 'effect' && t >= c.start && t < clipEnd(c),
      )
      if (!segment) continue
      // Its grade first (keyframed values as they are now), then its effect.
      const shown = animateAt(segment, t)
      if (!isNeutralColor(shown.color) && shown.color)
        layers.push({ kind: 'adjust', color: shown.color, time: t - segment.start })
      const fx = segment.effects[0]
      const u = fx ? effectUniforms(fx, t - segment.start, segment.duration) : null
      if (u) layers.push({ kind: 'effect', effect: u })
      continue
    }
    // A channel used as a stencil is not drawn itself.
    if (stencils.has(channel.id)) continue
    const layer = channelLayer(p, channel.id, t, durationOf)
    if (!layer) continue
    const main = mainClip(layer)
    const blend = main.blend ?? 'normal'
    let mix: LayerMix | undefined = blend !== 'normal' ? { blend } : undefined
    if (main.mask?.kind === 'channel') {
      // Hidden above: shows nothing where the stencil is empty.
      const above = p.tracks[i - 1]
      const stencil =
        above?.visible && above.kind === 'visual' ? channelLayer(p, above.id, t, durationOf) : null
      mix = {
        blend,
        stencil: {
          layer: stencil,
          use: main.mask.channelUse,
          invert: main.mask.invert,
        },
      }
    }
    layers.push(mix ? { ...layer, mix } : layer)
  }
  return layers
}

/** Every clip a set of layers shows, for loading frames. */
export function layerClips(layers: Layer[]): ClipLayer[] {
  return layers.flatMap((l) =>
    l.kind === 'clip' ? [l] : l.kind === 'transition' ? [l.from, l.to] : [],
  )
}

/**
 * Every clip whose picture is needed to draw the layers: those shown, the
 * stand-ins of media masks, and the clips of stencil channels.
 */
export function pictureClips(layers: Layer[]): ClipLayer[] {
  const stencils = layers.flatMap((l) =>
    l.kind !== 'effect' && l.kind !== 'adjust' && l.mix?.stencil?.layer
      ? [l.mix.stencil.layer]
      : [],
  )
  const shown = [...layerClips(layers), ...layerClips(stencils)]
  return [...shown, ...shown.flatMap((l) => (l.matte ? [{ ...l.matte, effects: [] }] : []))]
}
