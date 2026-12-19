/**
 * Project model of the audio editor: tracks hold clips, each clip plays a
 * window of a source file at a position on the timeline. Clips on one track
 * never overlap. Deleting a clip removes it from the project for good (undo
 * brings it back). Every operation is pure and returns a new project.
 * Unit-tested.
 */

export interface Track {
  id: string
  name: string
  color: string
  /** Linear gain, 0..1.5 (0 to +3.5 dB). */
  volume: number
  /** -1 (left) .. 1 (right). */
  pan: number
  muted: boolean
  solo: boolean
}

export interface Clip {
  id: string
  trackId: string
  sourceId: string
  name: string
  /** Position on the timeline, in seconds. */
  start: number
  /** Where in the source the clip begins, in seconds. */
  offset: number
  /** Length on the timeline, in seconds. */
  duration: number
  /**
   * Playback speed (1 when absent): the clip plays duration × speed
   * seconds of its source.
   */
  speed?: number
  /** Linear gain applied to the clip. */
  gain: number
  fadeIn: number
  fadeOut: number
}

export interface Project {
  tracks: Track[]
  clips: Clip[]
  /** Selected clip ids. */
  selection: string[]
  /** Track that new clips, mute (M) and the inspector act on. */
  activeTrack: string | null
}

/** Shortest clip allowed, in seconds. */
export const MIN_CLIP = 0.05
const EPS = 1e-6
export const round = (t: number) => Math.round(t * 1000) / 1000

export const TRACK_COLORS = [
  '#a855f7',
  '#ec4899',
  '#6366f1',
  '#14b8a6',
  '#f59e0b',
  '#d946ef',
  '#0ea5e9',
  '#84cc16',
]

let counter = 0
export const uid = (prefix: string) =>
  `${prefix}${(++counter).toString(36)}${Date.now().toString(36)}`

export const emptyProject = (): Project => ({
  tracks: [],
  clips: [],
  selection: [],
  activeTrack: null,
})

export const clipEnd = (clip: Clip) => clip.start + clip.duration

/** Slowest and fastest playback speed of a clip. */
export const MIN_SPEED = 0.25
export const MAX_SPEED = 4

export const speedOf = (clip: Pick<Clip, 'speed'>) => clip.speed ?? 1

/** Source time (seconds into the media) at timeline time `t`. */
export const sourceAt = (clip: Clip, t: number) => clip.offset + (t - clip.start) * speedOf(clip)

/** Seconds of the source the clip plays. */
export const sourceSpan = (clip: Clip) => clip.duration * speedOf(clip)

/** End of the last clip: how long the mix is. */
export const projectDuration = (project: Project) =>
  project.clips.reduce((max, c) => Math.max(max, clipEnd(c)), 0)

export const trackClips = (project: Project, trackId: string) =>
  project.clips.filter((c) => c.trackId === trackId).sort((a, b) => a.start - b.start)

/** Tracks heard right now: soloed ones if any track is soloed, else every unmuted one. */
export function audibleTracks(tracks: Track[]): Set<string> {
  const soloing = tracks.some((t) => t.solo)
  return new Set(tracks.filter((t) => !t.muted && (!soloing || t.solo)).map((t) => t.id))
}

/* Tracks. */

export function addTrack(project: Project, name?: string): { project: Project; track: Track } {
  const used = new Set(project.tracks.map((t) => t.color))
  const color =
    TRACK_COLORS.find((c) => !used.has(c)) ??
    TRACK_COLORS[project.tracks.length % TRACK_COLORS.length]
  const track: Track = {
    id: uid('t'),
    name: name ?? `Track ${project.tracks.length + 1}`,
    color,
    volume: 1,
    pan: 0,
    muted: false,
    solo: false,
  }
  return {
    project: { ...project, tracks: [...project.tracks, track], activeTrack: track.id },
    track,
  }
}

export function updateTrack(
  project: Project,
  id: string,
  patch: Partial<Omit<Track, 'id'>>,
): Project {
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id === id
        ? {
            ...t,
            ...patch,
            volume: clamp(patch.volume ?? t.volume, 0, 1.5),
            pan: clamp(patch.pan ?? t.pan, -1, 1),
          }
        : t,
    ),
  }
}

/** Removes a track and every clip on it. */
export function removeTrack(project: Project, id: string): Project {
  const tracks = project.tracks.filter((t) => t.id !== id)
  const clips = project.clips.filter((c) => c.trackId !== id)
  const ids = new Set(clips.map((c) => c.id))
  return {
    tracks,
    clips,
    selection: project.selection.filter((s) => ids.has(s)),
    activeTrack: project.activeTrack === id ? (tracks[0]?.id ?? null) : project.activeTrack,
  }
}

export function moveTrack(project: Project, id: string, direction: -1 | 1): Project {
  const from = project.tracks.findIndex((t) => t.id === id)
  const to = from + direction
  if (from < 0 || to < 0 || to >= project.tracks.length) return project
  const tracks = [...project.tracks]
  ;[tracks[from], tracks[to]] = [tracks[to], tracks[from]]
  return { ...project, tracks }
}

/* Placement: clips on a track never overlap. */

const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) =>
  aStart < bEnd - EPS && bStart < aEnd - EPS

/**
 * The start nearest to `desired` where a clip of `duration` fits on the track
 * without overlapping its other clips, or null if it fits nowhere near.
 */
export function freeStart(
  clips: Clip[],
  trackId: string,
  duration: number,
  desired: number,
  ignore: string[] = [],
): number | null {
  const others = clips.filter((c) => c.trackId === trackId && !ignore.includes(c.id))
  const fits = (s: number) =>
    s >= -EPS && others.every((c) => !overlaps(s, s + duration, c.start, clipEnd(c)))
  const want = Math.max(0, desired)
  if (fits(want)) return round(want)
  const candidates = others
    .flatMap((c) => [clipEnd(c), c.start - duration])
    .filter((s) => s >= -EPS && fits(s))
    .sort((a, b) => Math.abs(a - want) - Math.abs(b - want))
  return candidates.length ? round(Math.max(0, candidates[0])) : null
}

/** First free start at or after `from` on the track (always exists: after the last clip). */
export function nextFreeStart(
  clips: Clip[],
  trackId: string,
  duration: number,
  from: number,
): number {
  const others = clips.filter((c) => c.trackId === trackId).sort((a, b) => a.start - b.start)
  let s = Math.max(0, from)
  for (const c of others) {
    if (overlaps(s, s + duration, c.start, clipEnd(c))) s = clipEnd(c)
  }
  return round(s)
}

/* Clips. */

export interface NewClip {
  trackId: string
  sourceId: string
  name: string
  duration: number
  /** Wanted start; the clip goes to the next free spot from here. */
  at: number
}

export function addClip(project: Project, input: NewClip): Project {
  const start = nextFreeStart(project.clips, input.trackId, input.duration, input.at)
  const clip: Clip = {
    id: uid('c'),
    trackId: input.trackId,
    sourceId: input.sourceId,
    name: input.name,
    start,
    offset: 0,
    duration: input.duration,
    gain: 1,
    fadeIn: 0,
    fadeOut: 0,
  }
  return {
    ...project,
    clips: [...project.clips, clip],
    selection: [clip.id],
    activeTrack: input.trackId,
  }
}

/** Moves a clip to `trackId` at the free start nearest `desired`. Unchanged if it does not fit. */
export function moveClip(project: Project, id: string, trackId: string, desired: number): Project {
  const clip = project.clips.find((c) => c.id === id)
  if (!clip || !project.tracks.some((t) => t.id === trackId)) return project
  const start = freeStart(project.clips, trackId, clip.duration, desired, [id])
  if (start === null) return project
  return {
    ...project,
    clips: project.clips.map((c) => (c.id === id ? { ...c, trackId, start } : c)),
    activeTrack: trackId,
  }
}

/**
 * Drags one edge of a clip to `time`. The start edge moves the window into
 * the source too, so the audio stays in place. Bounded by the source length,
 * MIN_CLIP and the neighbouring clips.
 */
export function trimClip(
  project: Project,
  id: string,
  edge: 'start' | 'end',
  time: number,
  sourceDuration: number,
): Project {
  const clip = project.clips.find((c) => c.id === id)
  if (!clip) return project
  const neighbours = project.clips.filter((c) => c.trackId === clip.trackId && c.id !== id)
  const end = clipEnd(clip)
  let next: Clip
  if (edge === 'start') {
    const prevEnd = Math.max(
      0,
      ...neighbours.filter((c) => clipEnd(c) <= clip.start + EPS).map(clipEnd),
    )
    const speed = speedOf(clip)
    const low = Math.max(prevEnd, clip.start - clip.offset / speed)
    const t = round(clamp(time, low, end - MIN_CLIP))
    next = {
      ...clip,
      start: t,
      offset: round(clip.offset + (t - clip.start) * speed),
      duration: round(end - t),
    }
  } else {
    const nextStart = Math.min(
      Number.POSITIVE_INFINITY,
      ...neighbours.filter((c) => c.start >= end - EPS).map((c) => c.start),
    )
    const high = Math.min(nextStart, clip.start + (sourceDuration - clip.offset) / speedOf(clip))
    const t = round(clamp(time, clip.start + MIN_CLIP, high))
    next = { ...clip, duration: round(t - clip.start) }
  }
  next = { ...next, ...fitFades(next, next.fadeIn, next.fadeOut) }
  return { ...project, clips: project.clips.map((c) => (c.id === id ? next : c)) }
}

/** Keeps fades inside the clip: together they never exceed its length. */
function fitFades(clip: Pick<Clip, 'duration'>, fadeIn: number, fadeOut: number) {
  const inn = clamp(fadeIn, 0, clip.duration)
  const out = clamp(fadeOut, 0, clip.duration - inn)
  return { fadeIn: round(inn), fadeOut: round(out) }
}

export function updateClip(
  project: Project,
  id: string,
  patch: Partial<Pick<Clip, 'name' | 'gain' | 'fadeIn' | 'fadeOut'>>,
): Project {
  return {
    ...project,
    clips: project.clips.map((c) => {
      if (c.id !== id) return c
      const next = { ...c, ...patch, gain: clamp(patch.gain ?? c.gain, 0, 4) }
      // The fade being edited wins; the other one gives way.
      const fades =
        patch.fadeOut !== undefined && patch.fadeIn === undefined
          ? (() => {
              const out = clamp(next.fadeOut, 0, next.duration)
              return {
                fadeOut: round(out),
                fadeIn: round(clamp(next.fadeIn, 0, next.duration - out)),
              }
            })()
          : fitFades(next, next.fadeIn, next.fadeOut)
      return { ...next, ...fades }
    }),
  }
}

/**
 * Splits clips at `time`: the given ones, or every clip under the playhead
 * when none is given. Selects the right halves. `count` is 0 when nothing was
 * cut (no clip there, or a half would be shorter than MIN_CLIP).
 */
export function splitClips(
  project: Project,
  time: number,
  ids?: string[],
): { project: Project; count: number } {
  const t = round(time)
  const targets = project.clips.filter(
    (c) =>
      (!ids || ids.length === 0 || ids.includes(c.id)) &&
      t - c.start >= MIN_CLIP - EPS &&
      clipEnd(c) - t >= MIN_CLIP - EPS,
  )
  if (targets.length === 0) return { project, count: 0 }
  const right: string[] = []
  const clips = project.clips.flatMap((c) => {
    if (!targets.includes(c)) return [c]
    const leftDuration = round(t - c.start)
    const rightClip: Clip = {
      ...c,
      id: uid('c'),
      start: t,
      offset: round(c.offset + leftDuration * speedOf(c)),
      duration: round(clipEnd(c) - t),
      fadeIn: 0,
      fadeOut: Math.min(c.fadeOut, round(clipEnd(c) - t)),
    }
    right.push(rightClip.id)
    return [
      { ...c, duration: leftDuration, fadeOut: 0, fadeIn: Math.min(c.fadeIn, leftDuration) },
      rightClip,
    ]
  })
  return { project: { ...project, clips, selection: right }, count: targets.length }
}

/**
 * Removes clips from the project. With `ripple`, later clips on the same
 * track slide left to close the gap.
 */
export function deleteClips(project: Project, ids: string[], ripple = false): Project {
  const removed = project.clips.filter((c) => ids.includes(c.id))
  if (removed.length === 0) return project
  let clips = project.clips.filter((c) => !ids.includes(c.id))
  if (ripple) {
    // Right to left, so each shift is measured against untouched positions.
    for (const gone of [...removed].sort((a, b) => b.start - a.start)) {
      clips = clips.map((c) =>
        c.trackId === gone.trackId && c.start >= clipEnd(gone) - EPS
          ? { ...c, start: round(c.start - gone.duration) }
          : c,
      )
    }
  }
  return { ...project, clips, selection: [] }
}

/** Copies each clip to the first free spot right after it on its track; selects the copies. */
export function duplicateClips(project: Project, ids: string[]): Project {
  let clips = project.clips
  const copies: string[] = []
  for (const clip of project.clips.filter((c) => ids.includes(c.id))) {
    const copy: Clip = {
      ...clip,
      id: uid('c'),
      start: nextFreeStart(clips, clip.trackId, clip.duration, clipEnd(clip)),
    }
    clips = [...clips, copy]
    copies.push(copy.id)
  }
  return copies.length ? { ...project, clips, selection: copies } : project
}

/** Snap targets for a drag: the origin, the playhead and every clip edge except the dragged ones. */
export function snapPoints(project: Project, playhead: number, exclude: string[] = []): number[] {
  const points = new Set<number>([0, round(playhead)])
  for (const c of project.clips) {
    if (exclude.includes(c.id)) continue
    points.add(c.start)
    points.add(round(clipEnd(c)))
  }
  return [...points]
}

/** The point nearest to `time` within `threshold` seconds, or null. */
export function snapTo(time: number, points: number[], threshold: number): number | null {
  let best: number | null = null
  for (const p of points) {
    const d = Math.abs(p - time)
    if (d <= threshold && (best === null || d < Math.abs(best - time))) best = p
  }
  return best
}

/**
 * Gain over a clip's own time, as ramp points for Web Audio, starting at
 * `from` seconds into the clip: [{ at, value }] with `at` relative to `from`.
 */
export function fadeEnvelope(
  clip: Pick<Clip, 'duration' | 'gain' | 'fadeIn' | 'fadeOut'>,
  from = 0,
): { at: number; value: number }[] {
  const { duration, gain, fadeIn, fadeOut } = clip
  const valueAt = (t: number) => {
    let v = gain
    if (fadeIn > 0 && t < fadeIn) v *= t / fadeIn
    if (fadeOut > 0 && t > duration - fadeOut) v *= Math.max(0, (duration - t) / fadeOut)
    return v
  }
  const corners = [fadeIn, duration - fadeOut, duration].filter((t) => t > from + EPS)
  const points = [{ at: 0, value: valueAt(from) }]
  for (const t of [...new Set(corners)].sort((a, b) => a - b)) {
    points.push({ at: t - from, value: valueAt(t) })
  }
  return points
}

/* Undo history. */

export interface History {
  past: Project[]
  present: Project
  future: Project[]
}

export type HistoryAction =
  | { type: 'reset'; project: Project }
  /**
   * A change that can be undone. `base` is the state before a drag began, so
   * undo skips the live previews in between.
   */
  | { type: 'commit'; project: Project; base?: Project }
  /** A change computed from the latest state, e.g. after an async file load. */
  | { type: 'apply'; update: (project: Project) => Project }
  /** Live preview while dragging: replaces the present without a history entry. */
  | { type: 'preview'; project: Project }
  /** Selection and active track are not worth an undo step. */
  | { type: 'select'; selection: string[]; activeTrack?: string | null }
  | { type: 'undo' }
  | { type: 'redo' }

const LIMIT = 100

export function historyReducer(state: History, action: HistoryAction): History {
  switch (action.type) {
    case 'reset':
      return { past: [], present: action.project, future: [] }
    case 'commit': {
      const before = action.base ?? state.present
      if (action.project === before) return { ...state, present: before }
      return {
        past: [...state.past, before].slice(-LIMIT),
        present: action.project,
        future: [],
      }
    }
    case 'apply':
      return historyReducer(state, { type: 'commit', project: action.update(state.present) })
    case 'preview':
      return { ...state, present: action.project }
    case 'select':
      return {
        ...state,
        present: {
          ...state.present,
          selection: action.selection,
          activeTrack:
            action.activeTrack === undefined ? state.present.activeTrack : action.activeTrack,
        },
      }
    case 'undo': {
      const previous = state.past.at(-1)
      if (!previous) return state
      return {
        past: state.past.slice(0, -1),
        present: previous,
        future: [state.present, ...state.future],
      }
    }
    case 'redo': {
      const [next, ...rest] = state.future
      if (!next) return state
      return { past: [...state.past, state.present], present: next, future: rest }
    }
  }
}

function clamp(value: number, low: number, high: number) {
  return Math.min(Math.max(value, low), high)
}

/** Linear gain to decibels, for display. */
export const toDb = (gain: number) => (gain <= 0 ? Number.NEGATIVE_INFINITY : 20 * Math.log10(gain))
export const fromDb = (db: number) => 10 ** (db / 20)
