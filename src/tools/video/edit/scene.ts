/**
 * What to draw at a moment of the timeline: for each visible picture
 * channel, bottom to top, either one clip or a transition between two.
 * Shared by the preview and the export, so both show the same frame.
 * Pure and unit-tested.
 */
import { type EffectUniforms, effectUniforms } from './effects'
import { type ClipKind, clipEnd, nextClip, type VClip, type VProject } from './project'
import { ease, type TransitionDef, transitionById } from './transitions'

export interface ClipLayer {
  clip: VClip
  /** Seconds into the media to show (0 for images). */
  sourceTime: number
  /** The clip's own effects at this moment, in order (none when it has none). */
  effects: EffectUniforms[]
}

export type Layer =
  | ({ kind: 'clip' } & ClipLayer)
  | {
      kind: 'transition'
      from: ClipLayer
      to: ClipLayer
      def: TransitionDef
      /** 0..1, eased. */
      progress: number
    }
  /** An effect segment: changes everything drawn so far (the channels below it). */
  | { kind: 'effect'; effect: EffectUniforms }

/** Media lengths, so a transition reaching past the end of a video holds its last frame. */
export type MediaDurations = (mediaId: string) => number | undefined

const FRAME_EPS = 1e-3

function sourceTime(clip: VClip, t: number, kind: ClipKind, durationOf: MediaDurations): number {
  if (kind === 'image') return 0
  const raw = clip.offset + (t - clip.start)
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

const side = (clip: VClip, t: number, durationOf: MediaDurations): ClipLayer => ({
  clip,
  sourceTime: sourceTime(clip, t, clip.kind, durationOf),
  effects: clipEffects(clip, t),
})

/** The layers to draw at timeline time `t`, back to front. */
export function layersAt(p: VProject, t: number, durationOf: MediaDurations): Layer[] {
  const layers: Layer[] = []
  for (let i = p.tracks.length - 1; i >= 0; i--) {
    const channel = p.tracks[i]
    if (channel.kind === 'audio' || !channel.visible) continue
    if (channel.kind === 'effect') {
      const segment = p.clips.find(
        (c) => c.trackId === channel.id && c.kind === 'effect' && t >= c.start && t < clipEnd(c),
      )
      const fx = segment?.effects[0]
      const u = segment && fx ? effectUniforms(fx, t - segment.start, segment.duration) : null
      if (u) layers.push({ kind: 'effect', effect: u })
      continue
    }
    const clips = p.clips
      .filter((c) => c.trackId === channel.id && c.kind !== 'audio' && c.kind !== 'effect')
      .sort((a, b) => a.start - b.start)
    let layer: Layer | null = null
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
        layer = {
          kind: 'transition',
          def,
          progress: ease(linear, clip.transition.easing),
          from: side(clip, t, durationOf),
          to: side(next, t, durationOf),
        }
        break
      }
    }
    if (!layer) {
      const clip = clips.find((c) => t >= c.start && t < clipEnd(c))
      if (clip) layer = { kind: 'clip', ...side(clip, t, durationOf) }
    }
    if (layer) layers.push(layer)
  }
  return layers
}

/** Every clip a set of layers shows, for loading frames. */
export function layerClips(layers: Layer[]): ClipLayer[] {
  return layers.flatMap((l) =>
    l.kind === 'clip' ? [l] : l.kind === 'transition' ? [l.from, l.to] : [],
  )
}
