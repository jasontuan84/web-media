/**
 * Project model of the video editor. It extends the Audio Editor's model
 * (tracks are channels, clips gain a picture side), so placement, trimming,
 * splitting, snapping, undo and the whole audio engine are shared. Every
 * operation is pure and returns a new project. Unit-tested.
 */
import * as A from '../../audio/edit/project'
import { type BackgroundRemoval, noRemoval } from './background'
import { type ColorAdjust, neutralColor } from './color'
import {
  clampEffect,
  DEFAULT_EFFECT_DURATION,
  type EffectInstance,
  effectById,
  MAX_CLIP_EFFECTS,
  newEffect,
} from './effects'
import { defaultFilter, type FilterSettings } from './filters'
import type { ClipKeys } from './keyframes'
import type { BlendMode, ClipMask } from './mask'
import { clampText, type TextData, textLabel, wordsOf } from './text'
import { identityTransform, type Transform } from './transform'
import { MAX_TRANSITION, MIN_TRANSITION, type TransitionSettings } from './transitions'

/** Effect channels hold effect segments that change every picture below them. */
export type ChannelKind = 'visual' | 'audio' | 'effect'
export type ClipKind = 'video' | 'image' | 'audio' | 'effect' | 'text'

export interface Channel extends A.Track {
  kind: ChannelKind
  /** Hidden channels are not drawn in the preview or the export. */
  visible: boolean
}

export interface VClip extends A.Clip {
  kind: ClipKind
  transform: Transform
  filter: FilterSettings
  /** Green screen or AI background removal, applied before the filter. */
  background: BackgroundRemoval
  /** Transition into the next clip on the channel, used when the two touch. */
  transition: TransitionSettings | null
  /** A video clip whose sound moved to its own audio clip. */
  detachAudio: boolean
  /**
   * With a speed other than 1, sound keeps its pitch (time-stretched) unless
   * this is false; then it plays higher when faster, like a tape.
   */
  keepPitch?: boolean
  /**
   * Effects: the one of an effect segment, or up to MAX_CLIP_EFFECTS stacked
   * on a picture clip, applied top to bottom of the list.
   */
  effects: EffectInstance[]
  /** Text clips only: what they say and how it looks. */
  text?: TextData
  /** How the clip mixes with the channels under it (normal when absent). */
  blend?: BlendMode
  /** What part of the clip shows (all of it when absent). */
  mask?: ClipMask
  /** Animated transform and mask values. */
  keys?: ClipKeys
  /**
   * Adjust: the hand grade (Basic, Curves, HSL, Wheels, LUT). On an effect
   * segment it grades every channel below, like an adjustment layer.
   */
  color?: ColorAdjust
}

export interface VProject {
  tracks: Channel[]
  clips: VClip[]
  selection: string[]
  activeTrack: string | null
}

export interface VHistory {
  past: VProject[]
  present: VProject
  future: VProject[]
}

export type VHistoryAction =
  | { type: 'reset'; project: VProject }
  | { type: 'commit'; project: VProject; base?: VProject }
  | { type: 'apply'; update: (project: VProject) => VProject }
  | { type: 'preview'; project: VProject }
  | { type: 'select'; selection: string[]; activeTrack?: string | null }
  | { type: 'undo' }
  | { type: 'redo' }

/** The Audio Editor's reducer: it only moves whole projects around, so any shape works. */
export const historyReducer = A.historyReducer as unknown as (
  state: VHistory,
  action: VHistoryAction,
) => VHistory

/** The shared operations keep extra fields (they spread clips and tracks); this restores the type. */
const v = (project: A.Project) => project as VProject

export const { clipEnd, round, snapPoints, snapTo, uid, MIN_CLIP } = A
/** Length of the video: effect segments past the last picture or sound do not make it longer. */
export const projectDuration = (p: VProject) =>
  A.projectDuration({ ...p, clips: p.clips.filter((c) => c.kind !== 'effect') })

/**
 * Images have no length of their own. Their clips start this far into an
 * imaginary source, so the start edge can be dragged left like any other.
 */
export const IMAGE_HANDLE = 3600
export const DEFAULT_IMAGE_DURATION = 3

export const CHANNEL_COLORS = [
  '#a855f7',
  '#ec4899',
  '#6366f1',
  '#10b981',
  '#f59e0b',
  '#0ea5e9',
  '#f43f5e',
  '#14b8a6',
  '#f97316',
  '#eab308',
]

export const emptyProject = (): VProject => ({
  tracks: [],
  clips: [],
  selection: [],
  activeTrack: null,
})

export const channelClips = (p: VProject, channelId: string) =>
  p.clips.filter((c) => c.trackId === channelId).sort((a, b) => a.start - b.start)

/** Which channel kind holds a kind of clip. */
export const channelKindOf = (kind: ClipKind): ChannelKind =>
  kind === 'audio' ? 'audio' : kind === 'effect' ? 'effect' : 'visual'

/** Which clips a channel takes: pictures on visual channels, sound on audio ones, effects on effect ones. */
export function accepts(channel: Pick<Channel, 'kind'>, kind: ClipKind): boolean {
  return channel.kind === channelKindOf(kind)
}

/** What a channel holds, for its label. */
export function channelLabel(p: VProject, channel: Channel): string {
  if (channel.kind === 'audio') return 'Audio'
  if (channel.kind === 'effect') return 'Effects'
  const kinds = new Set(p.clips.filter((c) => c.trackId === channel.id).map((c) => c.kind))
  if (kinds.size === 1 && kinds.has('text')) return 'Text'
  kinds.delete('text')
  if (kinds.has('video') && kinds.has('image')) return 'Video & image'
  if (kinds.has('image')) return 'Image'
  return 'Video'
}

/* Channels. */

/**
 * Adds a channel. Visual channels go on top, so the newest picture is in
 * front; audio channels go to the bottom, under the pictures.
 */
export function addChannel(
  p: VProject,
  kind: ChannelKind,
  name?: string,
): { project: VProject; channel: Channel } {
  const used = new Set(p.tracks.map((t) => t.color))
  const color =
    CHANNEL_COLORS.find((c) => !used.has(c)) ??
    CHANNEL_COLORS[p.tracks.length % CHANNEL_COLORS.length]
  const count = p.tracks.filter((t) => t.kind === kind).length + 1
  const names = { audio: 'Audio', visual: 'Video', effect: 'Effects' }
  const channel: Channel = {
    id: uid('ch'),
    name: name ?? `${names[kind]} ${count}`,
    color,
    kind,
    visible: true,
    volume: 1,
    pan: 0,
    muted: false,
    solo: false,
  }
  const tracks = kind === 'audio' ? [...p.tracks, channel] : [channel, ...p.tracks]
  return { project: { ...p, tracks, activeTrack: channel.id }, channel }
}

export function updateChannel(
  p: VProject,
  id: string,
  patch: Partial<Omit<Channel, 'id' | 'kind'>>,
): VProject {
  return v(A.updateTrack(p, id, patch))
}

export const removeChannel = (p: VProject, id: string) => v(A.removeTrack(p, id))

/** One step up (-1) or down (1). The top channel is drawn in front. */
export const moveChannel = (p: VProject, id: string, direction: -1 | 1) =>
  v(A.moveTrack(p, id, direction))

/**
 * Copies a channel with all its clips, right above it: the copy is drawn in
 * front, and starts selected. A channel masked by the channel above (track
 * matte) is copied together with that stencil, so the copy keeps its look.
 */
export function duplicateChannel(p: VProject, id: string): VProject {
  const index = p.tracks.findIndex((t) => t.id === id)
  if (index < 0) return p
  const track = p.tracks[index]
  const above = p.tracks[index - 1]
  const matted =
    track.kind === 'visual' &&
    above?.kind === 'visual' &&
    p.clips.some((c) => c.trackId === id && c.mask?.kind === 'channel')
  const group = matted ? [above, track] : [track]
  const ids = new Map(group.map((t) => [t.id, uid('ch')]))
  const names = new Set(p.tracks.map((t) => t.name))
  /** "Video 1 copy", then "Video 1 copy 2"...: a copy of a copy counts on. */
  const copyName = (name: string) => {
    const base = name.replace(/ copy(?: \d+)?$/, '')
    let n = 1
    let next = `${base} copy`
    while (names.has(next)) next = `${base} copy ${++n}`
    names.add(next)
    return next
  }
  const copies: Channel[] = group.map((t) => ({
    ...t,
    id: ids.get(t.id) as string,
    name: copyName(t.name),
    solo: false,
  }))
  const clips = p.clips
    .filter((c) => ids.has(c.trackId))
    .map((c) => ({ ...c, id: uid('c'), trackId: ids.get(c.trackId) as string }))
  const at = index - (matted ? 1 : 0)
  const tracks = [...p.tracks.slice(0, at), ...copies, ...p.tracks.slice(at)]
  const copyOf = ids.get(id) as string
  return {
    ...p,
    tracks,
    clips: [...p.clips, ...clips],
    selection: clips.filter((c) => c.trackId === copyOf).map((c) => c.id),
    activeTrack: copyOf,
  }
}

/** Moves a channel to `index` in the list, for drag and drop. */
export function reorderChannel(p: VProject, id: string, index: number): VProject {
  const from = p.tracks.findIndex((t) => t.id === id)
  if (from < 0) return p
  const to = Math.min(Math.max(0, index), p.tracks.length - 1)
  if (to === from) return p
  const tracks = [...p.tracks]
  const [moved] = tracks.splice(from, 1)
  tracks.splice(to, 0, moved)
  return { ...p, tracks }
}

/* Clips. */

export interface NewMediaClip {
  channelId: string
  mediaId: string
  name: string
  kind: ClipKind
  /** Seconds; images get DEFAULT_IMAGE_DURATION when not given. */
  duration: number
  /** Wanted start; the clip goes to the next free spot from here. */
  at: number
}

export function addMediaClip(p: VProject, input: NewMediaClip): VProject {
  const channel = p.tracks.find((t) => t.id === input.channelId)
  if (!channel || !accepts(channel, input.kind)) return p
  const duration = round(Math.max(MIN_CLIP, input.duration))
  const start = A.nextFreeStart(p.clips, input.channelId, duration, input.at)
  const clip: VClip = {
    id: uid('c'),
    trackId: input.channelId,
    sourceId: input.mediaId,
    name: input.name,
    kind: input.kind,
    start,
    offset: input.kind === 'image' ? IMAGE_HANDLE : 0,
    duration,
    gain: 1,
    fadeIn: 0,
    fadeOut: 0,
    transform: identityTransform,
    filter: defaultFilter,
    background: noRemoval,
    transition: null,
    detachAudio: false,
    effects: [],
  }
  return { ...p, clips: [...p.clips, clip], selection: [clip.id], activeTrack: input.channelId }
}

export interface NewEffectClip {
  channelId: string
  effectId: string
  at: number
  duration?: number
}

/** Puts an effect segment on an effect channel, at the next free spot from `at`. */
export function addEffectClip(p: VProject, input: NewEffectClip): VProject {
  const channel = p.tracks.find((t) => t.id === input.channelId)
  const def = effectById(input.effectId)
  if (channel?.kind !== 'effect' || !def) return p
  const duration = round(Math.max(MIN_CLIP, input.duration ?? DEFAULT_EFFECT_DURATION))
  const start = A.nextFreeStart(p.clips, input.channelId, duration, input.at)
  const clip: VClip = {
    id: uid('c'),
    trackId: input.channelId,
    sourceId: `fx:${def.id}`,
    name: def.name,
    kind: 'effect',
    start,
    // Like images: no length of its own, so the start edge can be dragged left.
    offset: IMAGE_HANDLE,
    duration,
    gain: 1,
    fadeIn: 0,
    fadeOut: 0,
    transform: identityTransform,
    filter: defaultFilter,
    background: noRemoval,
    transition: null,
    detachAudio: false,
    effects: [newEffect(def.id, Math.floor(start * 997) % 1000)],
  }
  return { ...p, clips: [...p.clips, clip], selection: [clip.id], activeTrack: input.channelId }
}

/** Name and source of an adjustment layer: an effect segment that only grades. */
export const ADJUSTMENT_SOURCE = 'fx:adjustment'
export const ADJUSTMENT_ID = 'adjustment'

/**
 * Puts an adjustment layer on an effect channel: a segment with no effect
 * of its own whose Adjust grades every channel below it.
 */
export function addAdjustmentClip(p: VProject, input: Omit<NewEffectClip, 'effectId'>): VProject {
  const channel = p.tracks.find((t) => t.id === input.channelId)
  if (channel?.kind !== 'effect') return p
  const duration = round(Math.max(MIN_CLIP, input.duration ?? DEFAULT_EFFECT_DURATION))
  const start = A.nextFreeStart(p.clips, input.channelId, duration, input.at)
  const clip: VClip = {
    id: uid('c'),
    trackId: input.channelId,
    sourceId: ADJUSTMENT_SOURCE,
    name: 'Adjustment layer',
    kind: 'effect',
    start,
    offset: IMAGE_HANDLE,
    duration,
    gain: 1,
    fadeIn: 0,
    fadeOut: 0,
    transform: identityTransform,
    filter: defaultFilter,
    background: noRemoval,
    transition: null,
    detachAudio: false,
    effects: [],
    color: neutralColor,
  }
  return { ...p, clips: [...p.clips, clip], selection: [clip.id], activeTrack: input.channelId }
}

/** Replaces the effect of a segment, or of one clip effect (by key), keeping its timing. */
export function setClipEffects(p: VProject, clipId: string, list: EffectInstance[]): VProject {
  const clip = p.clips.find((c) => c.id === clipId)
  if (!clip || clip.kind === 'audio') return p
  const limit = clip.kind === 'effect' ? 1 : MAX_CLIP_EFFECTS
  const effects = list.slice(0, limit).map((fx) => clampEffect(fx, clip.duration))
  const first = effects[0] && effectById(effects[0].id)
  return {
    ...p,
    clips: p.clips.map((c) =>
      c.id === clipId
        ? {
            ...c,
            effects,
            ...(c.kind === 'effect' && first
              ? { name: first.name, sourceId: `fx:${first.id}` }
              : {}),
          }
        : c,
    ),
  }
}

/** Adds an effect to a picture clip; refused at MAX_CLIP_EFFECTS. */
export function addClipEffect(p: VProject, clipId: string, effectId: string): VProject {
  const clip = p.clips.find((c) => c.id === clipId)
  if (!clip || clip.kind === 'audio' || clip.kind === 'effect' || !effectById(effectId)) return p
  if (clip.effects.length >= MAX_CLIP_EFFECTS) return p
  return setClipEffects(p, clipId, [...clip.effects, newEffect(effectId, clip.effects.length + 1)])
}

export interface NewTextClip {
  channelId: string
  data: TextData
  at: number
  duration: number
  /** Center offset in frame pixels. */
  x?: number
  y?: number
}

/** A text clip with nothing but its own fields set (also used for previews). */
export function textClip(
  channelId: string,
  data: TextData,
  start: number,
  duration: number,
): VClip {
  return {
    id: uid('c'),
    trackId: channelId,
    sourceId: 'text',
    name: textLabel(data.content),
    kind: 'text',
    start,
    offset: IMAGE_HANDLE,
    duration,
    gain: 1,
    fadeIn: 0,
    fadeOut: 0,
    transform: identityTransform,
    filter: defaultFilter,
    background: noRemoval,
    transition: null,
    detachAudio: false,
    effects: [],
    text: clampText(data),
  }
}

/** Puts a text on a picture channel, at the next free spot from `at`. */
export function addTextClip(p: VProject, input: NewTextClip): VProject {
  const channel = p.tracks.find((t) => t.id === input.channelId)
  if (channel?.kind !== 'visual') return p
  const duration = round(Math.max(MIN_CLIP, input.duration))
  const start = A.nextFreeStart(p.clips, input.channelId, duration, input.at)
  const base = textClip(input.channelId, input.data, start, duration)
  const clip = { ...base, transform: { ...base.transform, x: input.x ?? 0, y: input.y ?? 0 } }
  return { ...p, clips: [...p.clips, clip], selection: [clip.id], activeTrack: input.channelId }
}

/**
 * Lays captions on a channel, one text clip per cue, all linked so a style
 * change reaches every caption. Cues that would overlap clips already on
 * the channel are skipped.
 */
export function addCaptionClips(
  p: VProject,
  channelId: string,
  cues: { start: number; end: number; text: string; words?: { start: number; end: number }[] }[],
  template: TextData,
  offset: { x: number; y: number },
): { project: VProject; added: number } {
  const channel = p.tracks.find((t) => t.id === channelId)
  if (channel?.kind !== 'visual') return { project: p, added: 0 }
  const clips = [...p.clips]
  let added = 0
  for (const cue of cues) {
    const start = round(cue.start)
    const duration = round(Math.max(MIN_CLIP, cue.end - cue.start))
    if (A.freeStart(clips, channelId, duration, start) !== start) continue
    const data: TextData = {
      ...template,
      content: cue.text,
      words: cue.words && cue.words.length === wordsOf(cue.text).length ? cue.words : null,
      linked: true,
    }
    const clip = textClip(channelId, data, start, duration)
    clips.push({ ...clip, transform: { ...clip.transform, x: offset.x, y: offset.y } })
    added++
  }
  return { project: { ...p, clips, selection: [], activeTrack: channelId }, added }
}

/**
 * Changes a text clip. When it is linked, its style, animation and place go
 * to every linked text on the channel too; contents stay their own.
 */
export function setTextData(p: VProject, clipId: string, data: TextData): VProject {
  const clip = p.clips.find((c) => c.id === clipId)
  if (clip?.kind !== 'text' || !clip.text) return p
  const next = clampText(data)
  // Word times belong to the words: a different set of words drops them.
  if (next.words && wordsOf(next.content).length !== next.words.length) next.words = null
  const shareStyle =
    next.linked && (next.style !== clip.text.style || next.animation !== clip.text.animation)
  return {
    ...p,
    clips: p.clips.map((c) => {
      if (c.id === clipId) return { ...c, name: textLabel(next.content), text: next }
      if (shareStyle && c.trackId === clip.trackId && c.kind === 'text' && c.text?.linked) {
        return { ...c, text: { ...c.text, style: next.style, animation: next.animation } }
      }
      return c
    }),
  }
}

/** Moves a clip to `channelId` at the free start nearest `desired`; a channel that cannot take it keeps it where it was. */
export function moveClip(p: VProject, id: string, channelId: string, desired: number): VProject {
  const clip = p.clips.find((c) => c.id === id)
  const target = p.tracks.find((t) => t.id === channelId)
  if (!clip) return p
  const to = target && accepts(target, clip.kind) ? channelId : clip.trackId
  return v(A.moveClip(p, id, to, desired))
}

/** Drags a clip edge. Images can stretch as far as wanted. */
export function trimClip(
  p: VProject,
  id: string,
  edge: 'start' | 'end',
  time: number,
  mediaDuration: number,
): VProject {
  const clip = p.clips.find((c) => c.id === id)
  if (!clip) return p
  const length =
    clip.kind === 'image' || clip.kind === 'effect' || clip.kind === 'text'
      ? Number.POSITIVE_INFINITY
      : mediaDuration
  return v(A.trimClip(p, id, edge, time, length))
}

export const splitClips = (p: VProject, time: number, ids?: string[]) => {
  const result = A.splitClips(p, time, ids)
  // The left half keeps no transition: the cut it led into is now a split.
  const lefts = new Set(
    p.clips
      .filter((c) => result.project.clips.some((n) => n.id === c.id && n.duration !== c.duration))
      .map((c) => c.id),
  )
  const project = v(result.project)
  return {
    count: result.count,
    project: {
      ...project,
      clips: project.clips.map((c) => (lefts.has(c.id) ? { ...c, transition: null } : c)),
    },
  }
}

export const deleteClips = (p: VProject, ids: string[], ripple = false) =>
  v(A.deleteClips(p, ids, ripple))

export const duplicateClips = (p: VProject, ids: string[]) => v(A.duplicateClips(p, ids))

export type ClipPatch = Partial<
  Pick<
    VClip,
    | 'name'
    | 'gain'
    | 'fadeIn'
    | 'fadeOut'
    | 'transform'
    | 'filter'
    | 'background'
    | 'detachAudio'
    | 'effects'
    | 'text'
    | 'blend'
    | 'mask'
    | 'keys'
    | 'color'
    | 'keepPitch'
  >
>

export function updateClip(p: VProject, id: string, patch: ClipPatch): VProject {
  const { name, gain, fadeIn, fadeOut, ...picture } = patch
  const audio = { name, gain, fadeIn, fadeOut }
  const hasAudio = Object.values(audio).some((x) => x !== undefined)
  const base = hasAudio
    ? v(
        A.updateClip(
          p,
          id,
          Object.fromEntries(Object.entries(audio).filter(([, x]) => x !== undefined)),
        ),
      )
    : p
  if (Object.keys(picture).length === 0) return base
  return { ...base, clips: base.clips.map((c) => (c.id === id ? { ...c, ...picture } : c)) }
}

/* Speed. */

/** Clips that can play faster or slower: those that play their own media. */
export const hasSpeed = (c: Pick<VClip, 'kind'>) => c.kind === 'video' || c.kind === 'audio'

/** Speeds offered as one click. */
export const speedPresets = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4]

/**
 * Plays a clip at `speed`: it shows the same part of its media, so it gets
 * shorter or longer on the timeline, and the clips after it on its channel
 * move with its end. Fades scale with it; keyframes stay on their frames.
 */
export function setClipSpeed(p: VProject, id: string, speed: number): VProject {
  const clip = p.clips.find((c) => c.id === id)
  if (!clip || !hasSpeed(clip)) return p
  const s = Math.min(A.MAX_SPEED, Math.max(A.MIN_SPEED, Math.round(speed * 100) / 100))
  const old = A.speedOf(clip)
  if (s === old) return p
  const k = old / s
  const duration = round(Math.max(MIN_CLIP, clip.duration * k))
  const delta = duration - clip.duration
  const end = clipEnd(clip)
  return {
    ...p,
    clips: p.clips.map((c) => {
      if (c.id === id) {
        const fadeIn = round(Math.min(duration, c.fadeIn * k))
        return {
          ...c,
          speed: s === 1 ? undefined : s,
          duration,
          fadeIn,
          fadeOut: round(Math.min(duration - fadeIn, c.fadeOut * k)),
          transition: c.transition && {
            ...c.transition,
            duration: Math.min(c.transition.duration, duration),
          },
        }
      }
      if (c.trackId === clip.trackId && c.start >= end - EPS)
        return { ...c, start: round(Math.max(0, c.start + delta)) }
      return c
    }),
  }
}

/** Key of a time-stretched copy of a source, for one speed. */
export const stretchKey = (sourceId: string, speed: number) => `${sourceId}@${speed.toFixed(2)}`

/** Whether a clip's sound needs a time-stretched copy of its source. */
export const needsStretch = (c: VClip) => hasSpeed(c) && A.speedOf(c) !== 1 && c.keepPitch !== false

/* Transitions. */

const EPS = 1e-4

/** The clip that starts exactly where `clip` ends, on the same channel. */
export function nextClip(p: VProject, clip: VClip): VClip | undefined {
  return p.clips.find(
    (c) =>
      c.trackId === clip.trackId && c.id !== clip.id && Math.abs(c.start - clipEnd(clip)) < EPS,
  )
}

/** The clip that ends exactly where `clip` starts, on the same channel. */
export function previousClip(p: VProject, clip: VClip): VClip | undefined {
  return p.clips.find(
    (c) =>
      c.trackId === clip.trackId && c.id !== clip.id && Math.abs(clipEnd(c) - clip.start) < EPS,
  )
}

/**
 * Longest transition the cut after `clip` allows. It is centered on the cut,
 * so it may reach halfway into each clip, and no longer than MAX_TRANSITION.
 */
export function maxTransition(p: VProject, clip: VClip): number {
  const next = nextClip(p, clip)
  if (!next) return 0
  return Math.min(MAX_TRANSITION, clip.duration, next.duration)
}

/**
 * Sets (or clears, with null) the transition on the cut after `clipId`.
 * Refused when no clip touches it on the right or the clips are audio.
 */
export function setTransition(
  p: VProject,
  clipId: string,
  settings: TransitionSettings | null,
): VProject {
  const clip = p.clips.find((c) => c.id === clipId)
  if (!clip || clip.kind === 'audio' || clip.kind === 'effect') return p
  if (settings === null) {
    return { ...p, clips: p.clips.map((c) => (c.id === clipId ? { ...c, transition: null } : c)) }
  }
  const max = maxTransition(p, clip)
  if (max < MIN_TRANSITION) return p
  const duration = round(Math.min(max, Math.max(MIN_TRANSITION, settings.duration)))
  return {
    ...p,
    clips: p.clips.map((c) =>
      c.id === clipId ? { ...c, transition: { ...settings, duration } } : c,
    ),
  }
}

/** Puts the same transition on every cut of a channel. */
export function setChannelTransitions(
  p: VProject,
  channelId: string,
  settings: TransitionSettings,
): VProject {
  return channelClips(p, channelId).reduce(
    (project, clip) =>
      nextClip(project, clip) ? setTransition(project, clip.id, settings) : project,
    p,
  )
}

/** Cuts that carry a transition, for the timeline markers. */
export function transitionCuts(p: VProject): { clip: VClip; at: number }[] {
  return p.clips
    .filter((c) => c.transition && nextClip(p, c))
    .map((c) => ({ clip: c, at: clipEnd(c) }))
}

/* Audio. */

/**
 * The project as the Audio Editor's engine sees it: every channel, and the
 * clips that make sound (audio clips, and video clips that keep their sound).
 * Media without sound are simply absent from the sources map.
 */
export function audioView(p: VProject, has?: (sourceId: string) => boolean): A.Project {
  return {
    tracks: p.tracks,
    clips: p.clips
      .filter((c) => c.kind === 'audio' || (c.kind === 'video' && !c.detachAudio))
      .map((c) => {
        // Kept pitch: the stretched copy, played at 1x, in its own (scaled) time.
        if (!needsStretch(c) || !has) return c
        const s = A.speedOf(c)
        const key = stretchKey(c.sourceId, s)
        return has(key) ? { ...c, sourceId: key, offset: c.offset / s, speed: undefined } : c
      }),
    selection: [],
    activeTrack: null,
  }
}

/**
 * Moves a video clip's sound to its own clip on an audio channel (a new one
 * unless `channelId` names an audio channel), lined up under the video.
 */
export function detachAudio(
  p: VProject,
  clipId: string,
  channelId?: string,
): { project: VProject; audioClipId: string | null } {
  const clip = p.clips.find((c) => c.id === clipId)
  if (clip?.kind !== 'video' || clip.detachAudio) return { project: p, audioClipId: null }
  let project = p
  let target = channelId
    ? project.tracks.find((t) => t.id === channelId && t.kind === 'audio')
    : undefined
  if (!target) {
    const added = addChannel(project, 'audio', `${clip.name} audio`)
    project = added.project
    target = added.channel
  }
  const free = A.freeStart(project.clips, target.id, clip.duration, clip.start)
  const audio: VClip = {
    ...clip,
    id: uid('c'),
    trackId: target.id,
    kind: 'audio',
    start: free ?? A.nextFreeStart(project.clips, target.id, clip.duration, clip.start),
    transform: identityTransform,
    filter: defaultFilter,
    background: noRemoval,
    transition: null,
    detachAudio: false,
    effects: [],
  }
  return {
    project: {
      ...project,
      clips: [
        ...project.clips.map((c) => (c.id === clipId ? { ...c, detachAudio: true } : c)),
        audio,
      ],
      selection: [audio.id],
      activeTrack: target.id,
    },
    audioClipId: audio.id,
  }
}
