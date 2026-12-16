/**
 * Timeline model of the splitter, CapCut style: the file is a row of
 * consecutive clips. Splitting cuts one clip in two, deleting marks a clip as
 * removed (it stays in place, so times never shift, and is not exported).
 * Every operation is pure and returns a new timeline. Unit-tested.
 */
import { MIN_PART, type Part, partId } from './split'

export interface Clip {
  start: number
  end: number
  removed: boolean
}

export interface Timeline {
  clips: Clip[]
  /** Index of the selected clip, or null. */
  selected: number | null
}

const EPS = 1e-6
const round = (t: number) => Math.round(t * 1000) / 1000

export const initialTimeline = (duration: number): Timeline => ({
  clips: [{ start: 0, end: duration, removed: false }],
  selected: null,
})

export const toPart = (clip: Clip): Part => ({
  id: partId(clip.start, clip.end),
  start: clip.start,
  end: clip.end,
})

/** Index of the clip under `time`; a time on a boundary belongs to the clip after it. */
export function clipAt(clips: Clip[], time: number): number {
  const i = clips.findIndex((c) => time >= c.start - EPS && time < c.end - EPS)
  return i === -1 ? clips.length - 1 : i
}

/** True when `time` is (almost) an existing cut. */
const isCut = (clips: Clip[], time: number) =>
  clips.slice(1).some((c) => Math.abs(c.start - time) < 0.0005)

/**
 * Cuts the clip under `time` in two and selects the right half.
 * Returns null when either half would be shorter than MIN_PART.
 */
export function splitAt(timeline: Timeline, time: number): Timeline | null {
  const t = round(time)
  const { clips } = timeline
  const i = clipAt(clips, t)
  const clip = clips[i]
  if (t - clip.start < MIN_PART - EPS || clip.end - t < MIN_PART - EPS) return null
  const next = [...clips]
  next.splice(i, 1, { ...clip, end: t }, { ...clip, start: t })
  return { clips: next, selected: i + 1 }
}

/**
 * Cuts at `start` and `end` (skipping cuts that already exist) and selects the
 * clip in between. Returns null when the range is too short.
 */
export function splitRange(timeline: Timeline, start: number, end: number): Timeline | null {
  const duration = timeline.clips.at(-1)?.end ?? 0
  const s = round(Math.max(0, Math.min(start, end)))
  const e = round(Math.min(duration, Math.max(start, end)))
  if (e - s < MIN_PART - EPS) return null
  let next: Timeline = timeline
  for (const t of [s, e]) {
    if (t <= EPS || t >= duration - EPS || isCut(next.clips, t)) continue
    const cut = splitAt(next, t)
    // A cut that would leave a sliver next to an existing one is skipped.
    if (cut) next = cut
  }
  return { clips: next.clips, selected: clipAt(next.clips, s + EPS * 10) }
}

/** Moves the cut between clip `index` and the next one, keeping both at least MIN_PART long. */
export function moveCut(timeline: Timeline, index: number, time: number): Timeline {
  const { clips } = timeline
  if (index < 0 || index >= clips.length - 1) return timeline
  const low = clips[index].start + MIN_PART
  const high = clips[index + 1].end - MIN_PART
  const t = round(Math.min(Math.max(time, low), high))
  const next = [...clips]
  next[index] = { ...clips[index], end: t }
  next[index + 1] = { ...clips[index + 1], start: t }
  return { ...timeline, clips: next }
}

/** Joins clip `index` with the next one. The result is kept if either was kept. */
export function mergeWithNext(timeline: Timeline, index: number): Timeline {
  const { clips } = timeline
  if (index < 0 || index >= clips.length - 1) return timeline
  const a = clips[index]
  const b = clips[index + 1]
  const next = [...clips]
  next.splice(index, 2, { start: a.start, end: b.end, removed: a.removed && b.removed })
  return { clips: next, selected: index }
}

export function setRemoved(timeline: Timeline, index: number, removed: boolean): Timeline {
  if (!timeline.clips[index]) return timeline
  const next = [...timeline.clips]
  next[index] = { ...next[index], removed }
  return { ...timeline, clips: next }
}

/** `count` equal clips; null when they would be too short. */
export function splitEvenly(duration: number, count: number): Timeline | null {
  const n = Math.floor(count)
  if (n < 2 || duration / n < MIN_PART) return null
  const edges = Array.from({ length: n + 1 }, (_, i) =>
    i === n ? duration : round((duration * i) / n),
  )
  return {
    clips: edges.slice(0, -1).map((start, i) => ({ start, end: edges[i + 1], removed: false })),
    selected: null,
  }
}

/* Undo history. */

export interface History {
  past: Timeline[]
  present: Timeline
  future: Timeline[]
}

export type HistoryAction =
  | { type: 'reset'; timeline: Timeline }
  /** A change that can be undone. */
  | { type: 'commit'; timeline: Timeline }
  /** Live preview while dragging: replaces the present without a history entry. */
  | { type: 'preview'; timeline: Timeline }
  /** Selection changes are not worth an undo step. */
  | { type: 'select'; index: number | null }
  | { type: 'undo' }
  | { type: 'redo' }

const LIMIT = 100

export function historyReducer(state: History, action: HistoryAction): History {
  switch (action.type) {
    case 'reset':
      return { past: [], present: action.timeline, future: [] }
    case 'commit':
      return {
        past: [...state.past, state.present].slice(-LIMIT),
        present: action.timeline,
        future: [],
      }
    case 'preview':
      return { ...state, present: action.timeline }
    case 'select':
      return { ...state, present: { ...state.present, selected: action.index } }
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

/* Snapping. */

/** Times the playhead snaps to: file edges and every cut. */
export const snapPoints = (clips: Clip[]): number[] => [
  0,
  ...clips.slice(1).map((c) => c.start),
  clips.at(-1)?.end ?? 0,
]

/** The point nearest to `time` within `threshold` seconds, or null. */
export function snapTo(time: number, points: number[], threshold: number): number | null {
  let best: number | null = null
  for (const p of points) {
    const d = Math.abs(p - time)
    if (d <= threshold && (best === null || d < Math.abs(best - time))) best = p
  }
  return best
}
