import { ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { cn } from '@/lib/cn'
import { type Easing, easings, type KeyTrack } from './keyframes'

/** What the panels need to show and change keyframes at the playhead. */
export interface KeyControls {
  /** The playhead is over the clip: keyframes can be added. */
  inside: boolean
  state: (track: KeyTrack) => 'none' | 'off' | 'on'
  toggle: (track: KeyTrack) => void
  /** Adds keyframes for all the tracks at the playhead, or removes those there. */
  toggleAll: (tracks: KeyTrack[]) => void
  /** Moves the playhead to the keyframe before or after it. */
  step: (dir: -1 | 1, tracks: KeyTrack[]) => void
  /** Whether there is a keyframe of these tracks before (-1) or after (1) the playhead. */
  canStep: (dir: -1 | 1, tracks: KeyTrack[]) => boolean
  /** Number of keyframe moments of these tracks. */
  count: (tracks: KeyTrack[]) => number
  /** Easing of the keyframes at the playhead, or null when there are none. */
  ease: Easing | null
  setEase: (ease: Easing) => void
  removeHere: () => void
  clear: (tracks: KeyTrack[]) => void
}

/**
 * The keyframe button of one value: hollow when the value is still, half
 * filled when it moves but has no keyframe at the playhead, filled on one.
 */
export function Diamond({
  keys,
  track,
  label,
}: {
  keys: KeyControls | null | undefined
  track: KeyTrack
  label: string
}) {
  if (!keys) return null
  const state = keys.state(track)
  const title = !keys.inside
    ? 'Move the playhead over the clip to add keyframes'
    : state === 'on'
      ? `Remove the ${label} keyframe here`
      : `Add a ${label} keyframe here`
  return (
    <button
      type="button"
      aria-pressed={state === 'on'}
      aria-label={title}
      title={title}
      disabled={!keys.inside}
      onClick={(e) => {
        e.preventDefault()
        keys.toggle(track)
      }}
      className="grid size-5 shrink-0 place-items-center rounded text-purple-500 transition hover:bg-purple-500/15 disabled:opacity-30"
    >
      <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
        <path
          d="M6 1 11 6 6 11 1 6z"
          fill={state === 'on' ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
        {state === 'off' && <path d="M6 1 11 6 6 11z" fill="currentColor" opacity="0.55" />}
      </svg>
    </button>
  )
}

/** Keyframes of a group of values: step between them, add or remove, easing. */
export function KeyframeBar({
  keys,
  tracks,
  what,
}: {
  keys: KeyControls | null | undefined
  tracks: KeyTrack[]
  /** "transform", "mask"... for the labels. */
  what: string
}) {
  if (!keys) return null
  const states = tracks.map((t) => keys.state(t))
  const here = states.includes('on')
  const count = keys.count(tracks)
  const nav =
    'grid size-7 place-items-center rounded-lg border border-zinc-200 text-zinc-500 transition hover:border-purple-400 hover:text-purple-600 disabled:opacity-30 dark:border-white/10 dark:text-zinc-400'
  return (
    <section className="space-y-2 rounded-xl border border-purple-300/50 bg-purple-500/[0.04] p-2.5 dark:border-purple-400/20">
      <div className="flex items-center gap-1.5">
        <h4 className="mr-auto text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          Keyframes
          {count > 0 && (
            <span className="ml-1.5 rounded bg-purple-500/15 px-1 font-mono text-purple-600 normal-case dark:text-purple-300">
              {count}
            </span>
          )}
        </h4>
        <button
          type="button"
          className={nav}
          disabled={!keys.canStep(-1, tracks)}
          onClick={() => keys.step(-1, tracks)}
          title="Previous keyframe"
          aria-label="Previous keyframe"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          disabled={!keys.inside}
          onClick={() => keys.toggleAll(tracks)}
          aria-pressed={here}
          title={
            keys.inside
              ? here
                ? `Remove the ${what} keyframes at the playhead`
                : `Keyframe every ${what} value at the playhead (Shift+K)`
              : 'Move the playhead over the clip to add keyframes'
          }
          className={cn(
            'flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition disabled:opacity-40',
            here
              ? 'border-purple-500 bg-purple-500 text-white'
              : 'border-purple-300/70 text-purple-700 hover:border-purple-500 dark:border-purple-400/30 dark:text-purple-200',
          )}
        >
          <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
            <path
              d="M6 1 11 6 6 11 1 6z"
              fill={here ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
          {here ? 'Remove' : 'Add'}
        </button>
        <button
          type="button"
          className={nav}
          disabled={!keys.canStep(1, tracks)}
          onClick={() => keys.step(1, tracks)}
          title="Next keyframe"
          aria-label="Next keyframe"
        >
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>
      {here && keys.ease && (
        <div className="flex items-center gap-1.5">
          <fieldset aria-label="Easing to the next keyframe" className="min-w-0 flex-1">
            <div className="flex gap-0.5 rounded-lg bg-zinc-900/5 p-0.5 dark:bg-white/5">
              {easings.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  aria-pressed={keys.ease === e.id}
                  title={`${e.name}: ${e.hint}`}
                  onClick={() => keys.setEase(e.id)}
                  className={cn(
                    'grid h-7 flex-1 place-items-center rounded-md transition',
                    keys.ease === e.id
                      ? 'bg-white text-purple-700 shadow dark:bg-white/15 dark:text-purple-200'
                      : 'text-zinc-500 hover:text-purple-600 dark:text-zinc-400',
                  )}
                >
                  <EaseIcon ease={e.id} />
                  <span className="sr-only">{e.name}</span>
                </button>
              ))}
            </div>
          </fieldset>
          <button
            type="button"
            className={nav}
            onClick={keys.removeHere}
            title="Delete the keyframes at the playhead"
            aria-label="Delete the keyframes at the playhead"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
      <p className="text-[10.5px] leading-snug text-zinc-500 dark:text-zinc-400">
        {count === 0
          ? `Click a diamond, or Add, then move the playhead and change a value: the ${what} animates between keyframes.`
          : here
            ? 'Easing: how the value moves on to the next keyframe.'
            : 'Changing an animated value adds a keyframe at the playhead.'}
        {count > 0 && (
          <button
            type="button"
            onClick={() => keys.clear(tracks)}
            className="ml-1 font-semibold text-purple-600 hover:underline dark:text-purple-300"
          >
            Clear all
          </button>
        )}
      </p>
    </section>
  )
}

/** The curve of an easing, drawn small. */
function EaseIcon({ ease }: { ease: Easing }) {
  const d: Record<Easing, string> = {
    linear: 'M2 14 14 2',
    smooth: 'M2 14C8 14 8 2 14 2',
    in: 'M2 14C10 14 14 8 14 2',
    out: 'M2 14C2 8 6 2 14 2',
    hold: 'M2 14H14V2',
  }
  return (
    <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
      <path d={d[ease]} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}
