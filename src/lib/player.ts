import { useSyncExternalStore } from 'react'

/**
 * One shared audio element for every preview on a page: starting a file
 * stops the one before. Components subscribe to which item is active.
 */
let audio: HTMLAudioElement | null = null
let state: { id: string | null; playing: boolean } = { id: null, playing: false }
const listeners = new Set<() => void>()

function setState(next: typeof state) {
  state = next
  for (const listener of listeners) listener()
}

function element(): HTMLAudioElement {
  if (!audio) {
    audio = new Audio()
    audio.onended = () => setState({ ...state, playing: false })
    audio.onpause = () => setState({ ...state, playing: false })
    audio.onplay = () => setState({ ...state, playing: true })
  }
  return audio
}

function activate(id: string, url: string) {
  const el = element()
  if (state.id !== id) {
    el.src = url
    setState({ id, playing: false })
  }
  return el
}

export const player = {
  toggle(id: string, url: string) {
    const el = activate(id, url)
    if (el.paused) el.play().catch(() => setState({ ...state, playing: false }))
    else el.pause()
  },
  /** Jumps to a 0..1 position, and starts playing if this item was not active. */
  seek(id: string, url: string, ratio: number, duration?: number) {
    const wasActive = state.id === id
    const el = activate(id, url)
    const total = Number.isFinite(el.duration) ? el.duration : duration
    if (total) el.currentTime = Math.min(Math.max(ratio, 0), 1) * total
    if (!wasActive || el.paused) el.play().catch(() => undefined)
  },
  stop(id?: string) {
    if (id && state.id !== id) return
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
