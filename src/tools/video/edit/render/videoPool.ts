/**
 * Hidden, muted <video> elements that feed pictures to the compositor, one
 * per clip on screen (two clips of the same file can show different times).
 * Sound never comes from here: the audio engine plays it.
 */

/** Elements kept around when off screen, so scrubbing back is instant. */
const KEEP = 8

export class VideoPool {
  private els = new Map<string, HTMLVideoElement>()
  private used: string[] = []
  /** Called when an element has a new frame to show (after a seek or load). */
  onFrame: (() => void) | null = null
  /** Called before an element is dropped, so its texture can go too. */
  onDrop: ((el: HTMLVideoElement) => void) | null = null

  get(key: string, url: string): HTMLVideoElement {
    let el = this.els.get(key)
    if (el && el.dataset.src !== url) {
      this.drop(key)
      el = undefined
    }
    if (!el) {
      el = document.createElement('video')
      el.muted = true
      el.playsInline = true
      el.preload = 'auto'
      el.dataset.src = url
      el.src = url
      const notify = () => this.onFrame?.()
      el.addEventListener('seeked', notify)
      el.addEventListener('loadeddata', notify)
      this.els.set(key, el)
    }
    this.used = [key, ...this.used.filter((k) => k !== key)]
    return el
  }

  /** Pauses every element not in `active`, and frees the oldest beyond KEEP. */
  settle(active: Set<string>) {
    for (const [key, el] of this.els) if (!active.has(key) && !el.paused) el.pause()
    for (const key of this.used.slice(KEEP)) if (!active.has(key)) this.drop(key)
  }

  private drop(key: string) {
    const el = this.els.get(key)
    if (!el) return
    this.onDrop?.(el)
    el.pause()
    el.removeAttribute('src')
    el.load()
    this.els.delete(key)
    this.used = this.used.filter((k) => k !== key)
  }

  pauseAll() {
    for (const el of this.els.values()) if (!el.paused) el.pause()
  }

  dispose() {
    for (const key of [...this.els.keys()]) this.drop(key)
  }
}
