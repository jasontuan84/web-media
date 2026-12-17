/**
 * Media in the bin: what a file is, its size and length, thumbnails, and
 * its sound decoded for the audio engine (shared with the Audio Editor).
 */
import { loadSource, type Source, SourceError } from '../../audio/edit/sources'
import { DEFAULT_IMAGE_DURATION } from './project'

export type MediaKind = 'video' | 'image' | 'audio'

export interface MediaItem {
  id: string
  name: string
  kind: MediaKind
  file: File
  /** Object URL of the file. */
  url: string
  /** Seconds; images get the default still length. */
  duration: number
  width: number
  height: number
  /** Small picture for the bin, or null for audio. */
  thumb: string | null
  /** Thumbnails spread evenly over a video, for its clips on the timeline. */
  filmstrip: string[]
  /** Decoded still, for drawing images. */
  bitmap: ImageBitmap | null
  /** The media has sound the audio engine can play. */
  hasAudio: boolean
  status: 'loading' | 'ready' | 'error'
  error?: string
}

const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'bmp']
const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv', '3gp']
const AUDIO_EXTENSIONS = ['mp3', 'm4a', 'aac', 'wav', 'flac', 'ogg', 'opus', 'aif', 'aiff', 'wma']

export const mediaAccept = [
  'video/*',
  'image/*',
  'audio/*',
  ...[...VIDEO_EXTENSIONS, ...IMAGE_EXTENSIONS, ...AUDIO_EXTENSIONS].map((e) => `.${e}`),
].join(',')

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? ''

export function mediaKindOf(file: { name: string; type: string }): MediaKind | null {
  const ext = extensionOf(file.name)
  if (file.type.startsWith('image/') || IMAGE_EXTENSIONS.includes(ext)) return 'image'
  if (file.type.startsWith('video/') || VIDEO_EXTENSIONS.includes(ext)) return 'video'
  if (file.type.startsWith('audio/') || AUDIO_EXTENSIONS.includes(ext)) return 'audio'
  return null
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, '')

/** Waits for one of a media element's events, or fails on error or timeout. */
function once(el: HTMLMediaElement, event: string, timeout = 15_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error(`Timed out waiting for ${event}`)), timeout)
    const ok = () => done()
    const fail = () => done(new Error('The browser could not read this file.'))
    function done(error?: Error) {
      clearTimeout(timer)
      el.removeEventListener(event, ok)
      el.removeEventListener('error', fail)
      if (error) reject(error)
      else resolve()
    }
    el.addEventListener(event, ok)
    el.addEventListener('error', fail)
  })
}

/** Seeks a video and resolves once the frame at `time` is ready to draw. */
export async function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  if (video.readyState < 1) await once(video, 'loadedmetadata')
  if (Math.abs(video.currentTime - time) < 1e-4 && video.readyState >= 2 && !video.seeking) return
  const ready = once(video, 'seeked', 8000)
  video.currentTime = time
  await ready
}

async function snapshot(video: HTMLVideoElement, height: number): Promise<string> {
  const ratio = video.videoWidth / Math.max(1, video.videoHeight)
  const canvas = document.createElement('canvas')
  canvas.height = height
  canvas.width = Math.max(1, Math.round(height * ratio))
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.75))
  return blob ? URL.createObjectURL(blob) : ''
}

/** Opens a video in a detached element and reads its size and length. */
async function openVideo(url: string): Promise<HTMLVideoElement> {
  const video = document.createElement('video')
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  const loaded = once(video, 'loadeddata')
  video.src = url
  await loaded
  if (!video.videoWidth) throw new SourceError('This file has no picture the browser can show.')
  return video
}

/** Thumbnails at evenly spaced times; frees the element when done. */
export async function makeFilmstrip(url: string, duration: number, count = 12): Promise<string[]> {
  const video = await openVideo(url)
  const out: string[] = []
  try {
    for (let i = 0; i < count; i++) {
      await seekVideo(video, Math.min(duration - 0.05, ((i + 0.5) * duration) / count))
      out.push(await snapshot(video, 72))
    }
  } finally {
    video.removeAttribute('src')
    video.load()
  }
  return out
}

/**
 * Reads a file into a media item: picture side first (fast), then its sound
 * for the audio engine. Thumbnails along a video come later, from the caller.
 */
export async function loadMedia(
  id: string,
  file: File,
  { onSource }: { onSource?: (source: Source) => void } = {},
): Promise<MediaItem> {
  const kind = mediaKindOf(file)
  if (!kind) throw new SourceError(`${file.name} is not a video, image or audio file.`)
  const url = URL.createObjectURL(file)
  const item: MediaItem = {
    id,
    name: baseName(file.name),
    kind,
    file,
    url,
    duration: DEFAULT_IMAGE_DURATION,
    width: 0,
    height: 0,
    thumb: null,
    filmstrip: [],
    bitmap: null,
    hasAudio: false,
    status: 'ready',
  }
  try {
    if (kind === 'image') {
      const bitmap = await createImageBitmap(file)
      return { ...item, bitmap, width: bitmap.width, height: bitmap.height, thumb: url }
    }
    if (kind === 'video') {
      const video = await openVideo(url)
      item.width = video.videoWidth
      item.height = video.videoHeight
      item.duration = video.duration
      await seekVideo(video, Math.min(0.5, video.duration / 2))
      item.thumb = await snapshot(video, 120)
      video.removeAttribute('src')
      video.load()
    }
    // Sound: the audio file itself, or the audio track of a video.
    try {
      const source = await loadSource(id, file)
      onSource?.(source)
      item.hasAudio = true
      if (kind === 'audio') item.duration = source.duration
    } catch (error) {
      if (kind === 'audio') throw error
      // A silent video is fine.
    }
    return item
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error instanceof SourceError
      ? error
      : new SourceError(
          kind === 'video'
            ? `This browser cannot play ${file.name}. Try converting it to MP4 (H.264).`
            : `Could not open ${file.name}.`,
        )
  }
}

/** Frees the object URLs and bitmap of a media item. */
export function releaseMedia(item: MediaItem) {
  URL.revokeObjectURL(item.url)
  if (item.thumb && item.thumb !== item.url) URL.revokeObjectURL(item.thumb)
  for (const url of item.filmstrip) URL.revokeObjectURL(url)
  item.bitmap?.close()
}
