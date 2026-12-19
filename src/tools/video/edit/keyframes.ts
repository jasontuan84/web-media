/**
 * Keyframes: values of a clip that change over time. A clip keeps, per
 * animated property (a track), a list of keyframes; between two of them the
 * value moves along the first one's easing. Times are in the clip's content
 * time (its offset plus the time since its start), so splitting or trimming
 * a clip leaves every keyframe on the same picture. Pure and unit-tested.
 */
import { type BasicKey, neutralColor } from './color'
import type { PathPoint } from './mask'
import { clipEnd, type VClip, type VProject } from './project'

export type Easing = 'linear' | 'smooth' | 'in' | 'out' | 'hold'

export interface Keyframe {
  /** Content time, in seconds. */
  t: number
  /** The values of the track: one number, a pair, or a whole pen outline. */
  v: number[]
  /** How the value moves from this keyframe to the next. */
  ease: Easing
}

export type KeyTrack =
  | 'position'
  | 'scale'
  | 'rotation'
  | 'opacity'
  | 'mask.position'
  | 'mask.size'
  | 'mask.rotation'
  | 'mask.feather'
  | 'mask.roundness'
  | 'mask.expand'
  | 'mask.path'
  | `color.${BasicKey}`

export type ClipKeys = Partial<Record<KeyTrack, Keyframe[]>>

interface TrackDef {
  id: KeyTrack
  name: string
  group: 'transform' | 'mask' | 'color'
  get: (clip: VClip) => number[] | null
  set: (clip: VClip, v: number[]) => VClip
}

const transformTrack = (
  id: KeyTrack,
  name: string,
  keys: ('x' | 'y' | 'scale' | 'rotation' | 'opacity')[],
): TrackDef => ({
  id,
  name,
  group: 'transform',
  get: (c) => keys.map((k) => c.transform[k]),
  set: (c, v) => ({
    ...c,
    transform: { ...c.transform, ...Object.fromEntries(keys.map((k, i) => [k, v[i]])) },
  }),
})

type ShapeNumber = 'x' | 'y' | 'width' | 'height' | 'rotation' | 'feather' | 'roundness' | 'expand'

const maskTrack = (id: KeyTrack, name: string, keys: ShapeNumber[]): TrackDef => ({
  id,
  name,
  group: 'mask',
  get: (c) => (c.mask ? keys.map((k) => c.mask?.shape[k] ?? 0) : null),
  set: (c, v) =>
    c.mask
      ? {
          ...c,
          mask: {
            ...c.mask,
            shape: { ...c.mask.shape, ...Object.fromEntries(keys.map((k, i) => [k, v[i]])) },
          },
        }
      : c,
})

const POINT = 6

/** A pen outline as one list of numbers, six per point. */
export const flattenPath = (path: PathPoint[]): number[] =>
  path.flatMap((p) => [p.x, p.y, p.inX, p.inY, p.outX, p.outY])

export function unflattenPath(v: number[]): PathPoint[] {
  const out: PathPoint[] = []
  for (let i = 0; i + POINT <= v.length; i += POINT) {
    out.push({ x: v[i], y: v[i + 1], inX: v[i + 2], inY: v[i + 3], outX: v[i + 4], outY: v[i + 5] })
  }
  return out
}

export const keyTracks: TrackDef[] = [
  transformTrack('position', 'Position', ['x', 'y']),
  transformTrack('scale', 'Scale', ['scale']),
  transformTrack('rotation', 'Rotation', ['rotation']),
  transformTrack('opacity', 'Opacity', ['opacity']),
  maskTrack('mask.position', 'Mask center', ['x', 'y']),
  maskTrack('mask.size', 'Mask size', ['width', 'height']),
  maskTrack('mask.rotation', 'Mask rotation', ['rotation']),
  maskTrack('mask.feather', 'Mask feather', ['feather']),
  maskTrack('mask.roundness', 'Mask roundness', ['roundness']),
  maskTrack('mask.expand', 'Mask expand', ['expand']),
  {
    id: 'mask.path',
    name: 'Mask path',
    group: 'mask',
    get: (c) => (c.mask ? flattenPath(c.mask.shape.path ?? []) : null),
    set: (c, v) =>
      c.mask
        ? { ...c, mask: { ...c.mask, shape: { ...c.mask.shape, path: unflattenPath(v) } } }
        : c,
  },
  // Adjust's Basic sliders. A clip without a grade reads neutral values.
  ...(Object.keys(neutralColor.basic) as BasicKey[]).map(
    (key): TrackDef => ({
      id: `color.${key}`,
      name: key[0].toUpperCase() + key.slice(1),
      group: 'color',
      get: (c) => [(c.color ?? neutralColor).basic[key]],
      set: (c, v) => {
        const color = c.color ?? neutralColor
        return { ...c, color: { ...color, basic: { ...color.basic, [key]: v[0] } } }
      },
    }),
  ),
]

const trackDef = (id: KeyTrack) => keyTracks.find((t) => t.id === id) as TrackDef

export const easings: { id: Easing; name: string; hint: string }[] = [
  { id: 'linear', name: 'Linear', hint: 'Steady speed' },
  { id: 'smooth', name: 'Smooth', hint: 'Speeds up, then slows down' },
  { id: 'in', name: 'Ease in', hint: 'Starts slow' },
  { id: 'out', name: 'Ease out', hint: 'Ends slow' },
  { id: 'hold', name: 'Hold', hint: 'Jumps at the next keyframe' },
]

/** Two keyframes closer than this are at the same moment. */
export const KEY_EPS = 1 / 240

export function easeAt(ease: Easing, u: number): number {
  const x = Math.min(1, Math.max(0, u))
  if (ease === 'hold') return 0
  if (ease === 'in') return x * x * x
  if (ease === 'out') return 1 - (1 - x) ** 3
  if (ease === 'smooth') return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2
  return x
}

/* Time. */

/** Content time of timeline time `t` for a clip. */
export const contentTime = (clip: VClip, t: number) =>
  clip.offset + (t - clip.start) * (clip.speed ?? 1)

/** Timeline time of a keyframe's content time. */
export const timelineTime = (clip: VClip, ct: number) =>
  clip.start + (ct - clip.offset) / (clip.speed ?? 1)

/** Content time at the clip's end. */
export const contentEnd = (clip: VClip) => clip.offset + clip.duration * (clip.speed ?? 1)

/** Content time of `t`, kept inside the clip. */
export function contentTimeIn(clip: VClip, t: number): number {
  const ct = contentTime(clip, t)
  return Math.min(contentEnd(clip), Math.max(clip.offset, ct))
}

/* Reading. */

export const hasKeys = (clip: VClip) =>
  !!clip.keys && Object.values(clip.keys).some((list) => list && list.length > 0)

/** The value of a track's keyframes at content time `ct`. */
export function interpolate(keys: Keyframe[], ct: number): number[] {
  if (keys.length === 1 || ct <= keys[0].t) return keys[0].v
  const last = keys[keys.length - 1]
  if (ct >= last.t) return last.v
  let i = 0
  while (i < keys.length - 2 && keys[i + 1].t <= ct) i++
  const a = keys[i]
  const b = keys[i + 1]
  // Outlines with different point counts cannot morph: they hold.
  if (a.ease === 'hold' || a.v.length !== b.v.length) return a.v
  const u = easeAt(a.ease, (ct - a.t) / Math.max(1e-9, b.t - a.t))
  return a.v.map((x, k) => x + (b.v[k] - x) * u)
}

/** The clip with its animated values at content time `ct`. */
export function animate(clip: VClip, ct: number): VClip {
  if (!clip.keys) return clip
  let out = clip
  for (const def of keyTracks) {
    const keys = clip.keys[def.id]
    if (keys?.length) out = def.set(out, interpolate(keys, ct))
  }
  return out
}

/** The clip as it shows at timeline time `t`. */
export const animateAt = (clip: VClip, t: number) =>
  clip.keys ? animate(clip, contentTimeIn(clip, t)) : clip

const keyIndex = (keys: Keyframe[] | undefined, ct: number) =>
  keys ? keys.findIndex((k) => Math.abs(k.t - ct) < KEY_EPS) : -1

/** 'none': not animated; 'off': animated, no keyframe at ct; 'on': a keyframe at ct. */
export function trackState(clip: VClip, track: KeyTrack, ct: number): 'none' | 'off' | 'on' {
  const keys = clip.keys?.[track]
  if (!keys?.length) return 'none'
  return keyIndex(keys, ct) >= 0 ? 'on' : 'off'
}

/** Every moment with a keyframe, in content time, sorted, optionally for some tracks only. */
export function keyTimes(clip: VClip, tracks?: KeyTrack[]): number[] {
  const out: number[] = []
  for (const [id, keys] of Object.entries(clip.keys ?? {}) as [KeyTrack, Keyframe[]][]) {
    if (tracks && !tracks.includes(id)) continue
    for (const k of keys) if (!out.some((t) => Math.abs(t - k.t) < KEY_EPS)) out.push(k.t)
  }
  return out.sort((a, b) => a - b)
}

/** The keyframe moment before (-1) or after (1) `ct`, or null. */
export function stepKey(clip: VClip, ct: number, dir: -1 | 1, tracks?: KeyTrack[]): number | null {
  const times = keyTimes(clip, tracks)
  if (dir > 0) return times.find((t) => t > ct + KEY_EPS) ?? null
  return [...times].reverse().find((t) => t < ct - KEY_EPS) ?? null
}

/** The easing of the keyframes at `ct` (the first found), or null. */
export function easeAtTime(clip: VClip, ct: number): Easing | null {
  for (const keys of Object.values(clip.keys ?? {})) {
    const i = keyIndex(keys, ct)
    if (keys && i >= 0) return keys[i].ease
  }
  return null
}

/* Editing. */

const sorted = (keys: Keyframe[]) => [...keys].sort((a, b) => a.t - b.t)

function withTrack(clip: VClip, track: KeyTrack, keys: Keyframe[]): VClip {
  const next: ClipKeys = { ...clip.keys }
  if (keys.length) next[track] = sorted(keys)
  else delete next[track]
  return { ...clip, keys: Object.keys(next).length ? next : undefined }
}

/** A keyframe at `ct` with value `v`, replacing one already there. */
function upsert(keys: Keyframe[], ct: number, v: number[]): Keyframe[] {
  const i = keyIndex(keys, ct)
  if (i >= 0) return keys.map((k, j) => (j === i ? { ...k, v } : k))
  // A new keyframe moves on like the one before it.
  const before = [...keys].reverse().find((k) => k.t < ct)
  return [...keys, { t: ct, v, ease: before?.ease ?? 'smooth' }]
}

const same = (a: number[] | null, b: number[] | null) =>
  !!a && !!b && a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < 1e-9)

/**
 * Adds a keyframe of the track at `ct` with its value there, or removes
 * the one there. Removing the last one leaves the value where it was.
 */
export function toggleKey(clip: VClip, track: KeyTrack, ct: number): VClip {
  const def = trackDef(track)
  const shown = animate(clip, ct)
  const value = def.get(shown)
  if (!value) return clip
  const keys = clip.keys?.[track] ?? []
  const i = keyIndex(keys, ct)
  if (i < 0) return withTrack(clip, track, upsert(keys, ct, value))
  const rest = keys.filter((_, j) => j !== i)
  const next = withTrack(clip, track, rest)
  return rest.length ? next : def.set(next, value)
}

/**
 * Applies an edit made on the clip as shown at `ct` (`edited` is that clip
 * with changes): an animated value gets a keyframe at `ct`, any other
 * value changes for the whole clip.
 */
export function applyEdit(clip: VClip, edited: VClip, ct: number): VClip {
  if (!clip.keys) return edited
  const shown = animate(clip, ct)
  let out = edited
  for (const def of keyTracks) {
    const keys = clip.keys[def.id]
    if (!keys?.length) continue
    const before = def.get(shown)
    const after = def.get(edited)
    // Animated values keep their unanimated base; the keyframes hold the change.
    const base = def.get(clip)
    if (base) out = def.set(out, base)
    out = withTrack(out, def.id, after && !same(before, after) ? upsert(keys, ct, after) : keys)
  }
  return out
}

/** Moves every keyframe at `from` to `to` (content times, kept inside the clip). */
export function moveKeys(clip: VClip, from: number, to: number): VClip {
  const t = Math.min(contentEnd(clip), Math.max(clip.offset, to))
  let out = clip
  for (const [id, keys] of Object.entries(clip.keys ?? {}) as [KeyTrack, Keyframe[]][]) {
    const i = keyIndex(keys, from)
    if (i < 0) continue
    const moving = { ...keys[i], t }
    const rest = keys.filter((k, j) => j !== i && Math.abs(k.t - t) >= KEY_EPS)
    out = withTrack(out, id, [...rest, moving])
  }
  return out
}

/** Removes every keyframe at `ct`; tracks left with none keep their value there. */
export function removeKeysAt(clip: VClip, ct: number): VClip {
  let out = clip
  for (const id of Object.keys(clip.keys ?? {}) as KeyTrack[]) {
    if (keyIndex(out.keys?.[id], ct) >= 0) out = toggleKey(out, id, ct)
  }
  return out
}

/** Sets the easing of every keyframe at `ct`. */
export function setEaseAt(clip: VClip, ct: number, ease: Easing): VClip {
  let out = clip
  for (const [id, keys] of Object.entries(clip.keys ?? {}) as [KeyTrack, Keyframe[]][]) {
    const i = keyIndex(keys, ct)
    if (i >= 0)
      out = withTrack(
        out,
        id,
        keys.map((k, j) => (j === i ? { ...k, ease } : k)),
      )
  }
  return out
}

/** Removes every keyframe of the tracks (all when none given), keeping the values at `ct`. */
export function clearKeys(clip: VClip, ct: number, tracks?: KeyTrack[]): VClip {
  const shown = animate(clip, ct)
  let out = clip
  for (const def of keyTracks) {
    if (tracks && !tracks.includes(def.id)) continue
    if (!out.keys?.[def.id]) continue
    const v = def.get(shown)
    out = withTrack(out, def.id, [])
    if (v) out = def.set(out, v)
  }
  return out
}

/** Replaces one clip of the project by `update(clip)`. */
export function mapClip(p: VProject, id: string, update: (clip: VClip) => VClip): VProject {
  return { ...p, clips: p.clips.map((c) => (c.id === id ? update(c) : c)) }
}

/**
 * Edits a clip as it shows at timeline time `t`: `patch` holds the new
 * transform or mask, read from the clip as shown.
 */
export function editAt(
  p: VProject,
  id: string,
  patch: Partial<Pick<VClip, 'transform' | 'mask' | 'color'>>,
  t: number,
): VProject {
  return mapClip(p, id, (clip) => {
    const ct = contentTimeIn(clip, t)
    return applyEdit(clip, { ...animate(clip, ct), ...patch }, ct)
  })
}

/** The timeline moments with keyframes of a clip that fall inside it. */
export const visibleKeyTimes = (clip: VClip) =>
  keyTimes(clip)
    .map((ct) => timelineTime(clip, ct))
    .filter((t) => t >= clip.start - KEY_EPS && t <= clipEnd(clip) + KEY_EPS)
