/**
 * Renders the project to an MP4, frame by frame, on this device:
 *
 * 1. Mixes the sound offline with the Audio Editor's engine.
 * 2. Seeks every video on screen to the exact frame time, draws the frame
 *    with the same compositor as the preview, and encodes it with the
 *    browser's H.264 encoder (WebCodecs, usually hardware).
 * 3. ffmpeg.wasm copies the H.264 stream into an MP4 and encodes the mix to
 *    AAC. Copying is fast: ffmpeg never touches a video frame.
 */
import { interleaveF32 } from '@/lib/dsp/wav'
import { ffmpegEngine } from '@/wasm'
import { renderMix } from '../../../audio/edit/engine'
import type { Source } from '../../../audio/edit/sources'
import { ensureFont } from '../fonts'
import type { MediaItem } from '../media'
import { seekVideo } from '../media'
import { audioView, projectDuration, type VClip, type VProject } from '../project'
import { Compositor, type FrameScene } from '../render/compositor'
import { TextPictures, textSize } from '../render/textRaster'
import { VideoPool } from '../render/videoPool'
import { layersAt, pictureClips } from '../scene'
import { frameSize, type ProjectSettings, type SizePreset } from '../settings'
import {
  type AvcConfig,
  codecCandidates,
  concat,
  isAnnexB,
  muxArgs,
  parseAvcC,
  toAnnexB,
} from './h264'

export type ExportStage = 'masks' | 'audio' | 'video' | 'mux'

export interface ExportProgress {
  stage: ExportStage
  frame: number
  frames: number
  /** Frames encoded per second so far. */
  fps: number
}

export class ExportError extends Error {}

/** Whether this browser can encode H.264 at all. */
export function canExportVideo(): boolean {
  return (
    typeof globalThis.VideoEncoder === 'function' && typeof globalThis.VideoFrame === 'function'
  )
}

async function pickConfig(
  width: number,
  height: number,
  fps: number,
  bitrate: number,
): Promise<VideoEncoderConfig> {
  for (const annexb of [true, false]) {
    for (const codec of codecCandidates(width, height, fps)) {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
        bitrateMode: 'variable',
        latencyMode: 'quality',
        ...(annexb ? { avc: { format: 'annexb' } } : {}),
      }
      try {
        const support = await VideoEncoder.isConfigSupported(config)
        if (support.supported) return config
      } catch {
        // Try the next one.
      }
    }
  }
  throw new ExportError(
    `This browser cannot encode H.264 video at ${width}×${height}. Try Chrome, Edge or Safari, or a smaller size.`,
  )
}

const tick = () => new Promise((r) => setTimeout(r, 4))
/** How long the encoder may hold frames without taking more before the export fails. */
const ENCODER_STALL_MS = 15_000

export async function exportVideo({
  project,
  media,
  sources,
  settings,
  size,
  bitrate,
  title,
  signal,
  onProgress,
  maskOf,
}: {
  project: VProject
  media: Map<string, MediaItem>
  sources: Map<string, Source>
  settings: ProjectSettings
  size: SizePreset
  bitrate: number
  title: string
  signal: AbortSignal
  onProgress: (p: ExportProgress) => void
  /** AI background masks (all made before the export starts). */
  maskOf?: FrameScene['maskOf']
}): Promise<Blob> {
  if (!canExportVideo()) {
    throw new ExportError('This browser cannot encode video. Try Chrome, Edge or Safari.')
  }
  const duration = projectDuration(project)
  if (duration <= 0) throw new ExportError('The timeline is empty.')
  const { fps } = settings
  const frame = frameSize(settings.ratio, size)
  const frames = Math.max(1, Math.ceil(duration * fps - 1e-6))

  /* 1. Sound. */
  onProgress({ stage: 'audio', frame: 0, frames, fps: 0 })
  const sound = audioView(project, (id) => sources.has(id))
  let audio: Uint8Array | null = null
  if (sound.clips.some((c) => sources.has(c.sourceId))) {
    const mix = await renderMix(sound, sources, settings.audio.sampleRate, 1)
    signal.throwIfAborted()
    audio = interleaveF32([mix.getChannelData(0), mix.getChannelData(1)])
  }

  /* 2. Pictures. */
  const config = await pickConfig(frame.width, frame.height, fps, bitrate)
  const wantsConversion = !config.avc
  const chunks: Uint8Array[] = []
  let avc: AvcConfig | null = null
  let failure: Error | null = null
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      if (meta?.decoderConfig?.description) {
        const d = meta.decoderConfig.description
        avc = parseAvcC(
          ArrayBuffer.isView(d)
            ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength)
            : new Uint8Array(d),
        )
      }
      if (wantsConversion || !isAnnexB(data)) {
        if (!avc) {
          failure = new ExportError('The video encoder gave no stream header.')
          return
        }
        chunks.push(toAnnexB(data, avc, chunk.type === 'key'))
      } else {
        chunks.push(data)
      }
    },
    error: (e) => {
      failure = e
    },
  })
  encoder.configure(config)

  const canvas = document.createElement('canvas')
  canvas.width = frame.width
  canvas.height = frame.height
  const compositor = new Compositor(canvas, { preserve: true })
  // Every font the texts use must be loaded before the first frame, or it would show a fallback.
  await Promise.all(
    project.clips.flatMap((c) =>
      c.kind === 'text' && c.text
        ? [ensureFont(c.text.style.font, c.text.style.weight, c.text.style.italic)]
        : [],
    ),
  )
  const texts = new TextPictures()
  const pool = new VideoPool()
  pool.onDrop = (el) => compositor.forget(el)
  const durationOf = (id: string) => media.get(id)?.duration
  const started = performance.now()

  try {
    for (let n = 0; n < frames; n++) {
      signal.throwIfAborted()
      if (failure) throw failure
      const t = n / fps
      const layers = layersAt(project, t, durationOf)
      const elements = new Map<string, HTMLVideoElement>()
      const active = new Set<string>()
      for (const { clip, sourceTime } of pictureClips(layers)) {
        const item = media.get(clip.sourceId)
        if (clip.kind !== 'video' || !item) continue
        const el = pool.get(clip.id, item.url)
        active.add(clip.id)
        await seekVideo(el, sourceTime)
        elements.set(clip.id, el)
      }
      pool.settle(active)
      const shown = new Set(pictureClips(layers).map((l) => l.clip.id))
      texts.keep(shown, (c) => compositor.forget(c))
      compositor.render({
        frame,
        time: t,
        layers,
        background: settings.background,
        pictureOf: (clip: VClip, layer) => {
          if (clip.kind === 'text' && clip.text)
            return texts.picture(clip.id, clip.text, frame, clip.transform.scale, layer.text)
          const item = media.get(clip.sourceId)
          if (!item) return null
          return clip.kind === 'image' ? item.bitmap : (elements.get(clip.id) ?? null)
        },
        sizeOf: (clip: VClip) => {
          if (clip.kind === 'text' && clip.text) return textSize(clip.text, frame)
          const item = media.get(clip.sourceId)
          return item ? { width: item.width, height: item.height } : undefined
        },
        maskOf,
      })
      const videoFrame = new VideoFrame(canvas, {
        timestamp: Math.round((n * 1_000_000) / fps),
        duration: Math.round(1_000_000 / fps),
      })
      encoder.encode(videoFrame, { keyFrame: n % (fps * 2) === 0 })
      videoFrame.close()
      // Back-pressure, but never forever: an encoder that stops taking frames is an error.
      const waitStart = performance.now()
      while (encoder.encodeQueueSize > 4) {
        if (failure) throw failure
        signal.throwIfAborted()
        if (performance.now() - waitStart > ENCODER_STALL_MS) {
          throw new ExportError(
            'The video encoder stopped responding. Close other tabs that play video and try again.',
          )
        }
        await tick()
      }
      if (n % 5 === 0 || n === frames - 1) {
        const seconds = (performance.now() - started) / 1000
        onProgress({
          stage: 'video',
          frame: n + 1,
          frames,
          fps: (n + 1) / Math.max(seconds, 0.001),
        })
      }
    }
    await encoder.flush()
    if (failure) throw failure
  } finally {
    if (encoder.state !== 'closed') encoder.close()
    pool.dispose()
    texts.clear()
    compositor.dispose({ loseContext: true })
  }

  /* 3. MP4. */
  signal.throwIfAborted()
  onProgress({ stage: 'mux', frame: frames, frames, fps: 0 })
  const videoName = ffmpegEngine.uniqueName('h264')
  const audioName = audio ? ffmpegEngine.uniqueName('raw') : null
  const output = ffmpegEngine.uniqueName('mp4')
  const inputs = [{ name: videoName, data: concat(chunks) }]
  if (audio && audioName) inputs.push({ name: audioName, data: audio })
  const { files } = await ffmpegEngine.run(
    inputs,
    muxArgs({
      video: videoName,
      audio: audioName,
      output,
      fps,
      sampleRate: settings.audio.sampleRate,
      audioKbps: settings.audio.bitrate,
      title,
    }),
    [output],
    { signal },
  )
  return new Blob([files[0].data as Uint8Array<ArrayBuffer>], { type: 'video/mp4' })
}
