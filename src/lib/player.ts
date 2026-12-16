import { useEffect, useReducer, useSyncExternalStore } from 'react'

/**
 * One shared audio element for every preview on a page: starting a file
 * stops the one before. Components subscribe to which item is active.
 */
let audio: HTMLAudioElement | null = null
let state: { id: string | null; playing: boolean } = { id: null, playing: false }
/** Pause when playback reaches this time (segment previews). */
let stopAt: number | null = null
let watchFrame = 0
const listeners = new Set<() => void>()

function setState(next: typeof state) {
  state = next
  for (const listener of listeners) listener()
}

function watchStop() {
  cancelAnimationFrame(watchFrame)
  const tick = () => {
    if (!audio || stopAt === null) return
    if (audio.currentTime >= stopAt) {
      audio.pause()
      audio.currentTime = stopAt
      stopAt = null
      return
    }
    watchFrame = requestAnimationFrame(tick)
  }
  watchFrame = requestAnimationFrame(tick)
}

function element(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio()
    audio.preload = 'auto'
    audio.onended = () => setState({ ...state, playing: false })
    audio.onpause = () => setState({ ...state, playing: false })
    audio.onplay = () => setState({ ...state, playing: true })
  }
  return audio
}

function activate(id: string, url: string) {
  const el = element()
  if (state.id !== id) {
    stopAt = null
    el.src = url
    setState({ id, playing: false })
  }
  return el
}

function play(el: HTMLAudioElement) {
  el.play().catch(() => setState({ ...state, playing: false }))
}

export const player = {
  toggle(id: string, url: string) {
    const el = activate(id, url)
    if (el.paused) {
      stopAt = null
      play(el)
    } else el.pause()
  },
  /** Jumps to a 0..1 position, and starts playing if this item was not active. */
  seek(id: string, url: string, ratio: number, duration?: number) {
    const wasActive = state.id === id
    const el = activate(id, url)
    const total = Number.isFinite(el.duration) ? el.duration : duration
    if (total) el.currentTime = Math.min(Math.max(ratio, 0), 1) * total
    if (!wasActive || el.paused) play(el)
  },
  /** Jumps to an exact time without changing play/pause. */
  seekTo(id: string, url: string, seconds: number) {
    const el = activate(id, url)
    stopAt = null
    el.currentTime = Math.max(0, seconds)
  },
  /** Plays only [start, end), then pauses at `end`. */
  playRange(id: string, url: string, start: number, end: number) {
    const el = activate(id, url)
    el.currentTime = start
    stopAt = end
    play(el)
    watchStop()
  },
  pause() {
    audio?.pause()
  },
  stop(id?: string) {
    if (id && state.id !== id) return
    stopAt = null
    audio?.pause()
    audio?.removeAttribute('src')
    setState({ id: null, playing: false })
  },
  /** Current position in seconds, read on demand (no re-render per frame). */
  time: () => audio?.currentTime ?? 0,
}

export function usePlayerState() {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
    () => state,
  )
}

/** Current playback time of `id`, updated every frame while it plays. */
export function usePlaybackTime(id: string, fallback = 0): number {
  const { id: activeId, playing } = usePlayerState()
  const active = activeId === id
  const [, force] = useForce()
  useAnimationFrame(active && playing, force)
  return active ? player.time() : fallback
}

function useForce() {
  return useReducer((n: number) => n + 1, 0)
}

function useAnimationFrame(enabled: boolean, callback: () => void) {
  useEffect(() => {
    if (!enabled) return
    let frame = requestAnimationFrame(function tick() {
      callback()
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [enabled, callback])
}
