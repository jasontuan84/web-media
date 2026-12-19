/**
 * AI background removal for the editor: works out which mask frames the
 * clips set to "AI" need, makes them one by one in the AI worker (the
 * frame under the playhead first), and serves them to the compositor.
 * Masks belong to a media file, so split clips of one video share them.
 */
import { useSyncExternalStore } from 'react'
import { matteFrame, mattingModel } from '@/wasm/matting/client'
import { MASK_FPS, maskBlend, maskFramesFor, modelInputSize } from './background'
import { type MediaItem, seekVideo } from './media'
import { clipEnd, type VClip, type VProject } from './project'
import type { MaskFrame, MaskSample } from './render/compositor'

interface MediaMasks {
  fps: number
  width: number
  height: number
  frames: (MaskFrame | undefined)[]
}

export interface MaskProgress {
  done: number
  total: number
}

export interface MattingSource {
  project: VProject
  media: Map<string, MediaItem>
  playhead: number
}

const needsAi = (c: VClip) => c.kind !== 'audio' && c.background?.mode === 'ai'

export class MaskAnalyzer {
  private masks = new Map<string, MediaMasks>()
  private listeners = new Set<() => void>()
  private version = 0
  private loop: Promise<void> | null = null
  private videos = new Map<string, HTMLVideoElement>()
  private canvas = document.createElement('canvas')
  private source: () => MattingSource
  private disposed = false
  /** The last failure, shown in the Remove BG tab. */
  error: string | null = null

  constructor(source: () => MattingSource) {
    this.source = source
  }

  private emit() {
    this.version++
    for (const l of this.listeners) l()
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  getVersion = () => this.version

  private entry(media: MediaItem): MediaMasks {
    let entry = this.masks.get(media.id)
    if (!entry) {
      // A GPU keeps up with more masks a second than a CPU.
      const ready = mattingModel.getState()
      const fps = ready.status === 'ready' && ready.backend === 'wasm' ? 10 : MASK_FPS
      const size = modelInputSize(media.width, media.height)
      const count = media.kind === 'image' ? 1 : Math.max(1, Math.ceil(media.duration * fps))
      entry = { fps, ...size, frames: new Array(count) }
      this.masks.set(media.id, entry)
    }
    return entry
  }

  /** Mask frame indices one clip needs. */
  private needed(clip: VClip, media: MediaItem): number[] {
    if (media.kind === 'image') return [0]
    const entry = this.entry(media)
    const to = clip.offset + clip.duration * (clip.speed ?? 1)
    return maskFramesFor(clip.offset, to, media.duration, entry.fps).filter(
      (i) => i < entry.frames.length,
    )
  }

  /** How far the masks of a clip are. */
  progressOf(clip: VClip): MaskProgress | null {
    if (!needsAi(clip)) return null
    const media = this.source().media.get(clip.sourceId)
    if (media?.status !== 'ready') return null
    const entry = this.entry(media)
    const needed = this.needed(clip, media)
    return { done: needed.filter((i) => entry.frames[i]).length, total: needed.length }
  }

  /** How far the masks of every AI clip are. */
  progress(): MaskProgress {
    const sum = { done: 0, total: 0 }
    for (const clip of this.source().project.clips) {
      const p = this.progressOf(clip)
      if (!p) continue
      sum.done += p.done
      sum.total += p.total
    }
    return sum
  }

  /** The next mask to make: under the playhead first, then clip by clip. */
  private next(): { media: MediaItem; index: number } | null {
    const { project, media, playhead } = this.source()
    const clips = project.clips.filter(needsAi)
    const under = clips.filter((c) => playhead >= c.start && playhead < clipEnd(c))
    for (const clip of [...under, ...clips]) {
      const item = media.get(clip.sourceId)
      if (item?.status !== 'ready') continue
      const entry = this.entry(item)
      const needed = this.needed(clip, item)
      const isUnder = under.includes(clip) && item.kind === 'video'
      const target = isUnder
        ? Math.floor((clip.offset + (playhead - clip.start) * (clip.speed ?? 1)) * entry.fps)
        : -1
      const ahead = needed.find((i) => i >= target && !entry.frames[i])
      const any = ahead ?? needed.find((i) => !entry.frames[i])
      if (any !== undefined) return { media: item, index: any }
    }
    return null
  }

  private video(media: MediaItem): HTMLVideoElement {
    let el = this.videos.get(media.id)
    if (!el) {
      el = document.createElement('video')
      el.muted = true
      el.playsInline = true
      el.preload = 'auto'
      el.src = media.url
      this.videos.set(media.id, el)
    }
    return el
  }

  private async make(media: MediaItem, index: number): Promise<MaskFrame> {
    const entry = this.entry(media)
    const { width, height } = entry
    this.canvas.width = width
    this.canvas.height = height
    const ctx = this.canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('Could not read video frames.')
    if (media.kind === 'image') {
      if (!media.bitmap) throw new Error('The image is not decoded yet.')
      ctx.drawImage(media.bitmap, 0, 0, width, height)
    } else {
      const el = this.video(media)
      await seekVideo(el, Math.min(index / entry.fps, Math.max(0, media.duration - 0.001)))
      ctx.drawImage(el, 0, 0, width, height)
    }
    const { data } = ctx.getImageData(0, 0, width, height)
    const mask = await matteFrame(data, width, height)
    return { data: mask, width, height }
  }

  /** Makes the masks still missing; returns when there are none (or on error). */
  run(): Promise<void> {
    this.loop ??= (async () => {
      try {
        this.error = null
        for (;;) {
          if (this.disposed || mattingModel.getState().status !== 'ready') break
          const job = this.next()
          if (!job) break
          const mask = await this.make(job.media, job.index)
          if (this.disposed) break
          const entry = this.masks.get(job.media.id)
          if (entry) entry.frames[job.index] = mask
          this.emit()
        }
      } catch (error) {
        this.error = (error as Error).message
        this.emit()
      } finally {
        this.loop = null
      }
    })()
    return this.loop
  }

  /** Waits until every AI clip has all its masks (for the export). */
  async complete(onProgress?: (p: MaskProgress) => void): Promise<void> {
    const off = onProgress ? this.subscribe(() => onProgress(this.progress())) : null
    try {
      onProgress?.(this.progress())
      for (;;) {
        const { done, total } = this.progress()
        if (done >= total) return
        if (mattingModel.getState().status !== 'ready') {
          throw new Error('Background removal needs the AI model. Load it in the Remove BG tab.')
        }
        await this.run()
        if (this.error) throw new Error(this.error)
      }
    } finally {
      off?.()
    }
  }

  /** The masks around a moment of a clip's media, or null while none is ready. */
  maskOf = (clip: VClip, sourceTime: number): MaskSample | null => {
    const entry = this.masks.get(clip.sourceId)
    if (!entry) return null
    if (entry.frames.length === 1) {
      const only = entry.frames[0]
      return only ? { a: only, b: only, mix: 0 } : null
    }
    const { a, b, mix } = maskBlend(sourceTime, entry.frames.length, entry.fps)
    const fa = entry.frames[a]
    const fb = entry.frames[b]
    if (fa && fb) return { a: fa, b: fb, mix }
    const one = fa ?? fb
    if (one) return { a: one, b: one, mix: 0 }
    // Still analysing here: borrow a mask a few frames away rather than show the screen.
    for (let d = 1; d <= 3; d++) {
      const near = entry.frames[a - d] ?? entry.frames[b + d]
      if (near) return { a: near, b: near, mix: 0 }
    }
    return null
  }

  /** Drops what a removed media had. */
  forget(mediaId: string) {
    this.masks.delete(mediaId)
    const el = this.videos.get(mediaId)
    if (el) {
      el.removeAttribute('src')
      el.load()
    }
    this.videos.delete(mediaId)
  }

  /** Ready to work (again: React may mount the editor twice). */
  activate() {
    this.disposed = false
  }

  /** Stops the work and frees videos and masks. */
  dispose() {
    this.disposed = true
    for (const id of [...this.videos.keys()]) this.forget(id)
    this.masks.clear()
  }
}

/** Re-renders when masks arrive; returns a number that changes each time. */
export function useMaskVersion(analyzer: MaskAnalyzer): number {
  return useSyncExternalStore(analyzer.subscribe, analyzer.getVersion)
}
