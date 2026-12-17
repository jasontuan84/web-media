import { useCallback, useEffect, useRef, useState } from 'react'
import { FFmpegError, ffmpegEngine } from '@/wasm'
import { analyzeFrame } from './images'
import {
  buildFrameArgs,
  type FrameSettings,
  isEmptyChunkFailure,
  MAX_FRAMES,
  parseShowinfoTime,
  planChunks,
  splitWebpStream,
} from './keyframes'
import type { VideoSource } from './useVideoSource'

export interface Frame {
  id: number
  /** Seconds from the start of the video. */
  time: number
  /** Full-size WebP, as ffmpeg encoded it. */
  blob: Blob
  url: string
  /** Small image for the grid; the full URL when no thumbnail was made. */
  thumbUrl: string
  hash: bigint | null
}

export type FramesStatus = 'idle' | 'running' | 'done' | 'capped' | 'cancelled' | 'error'

/**
 * Extracts frames chunk by chunk, so the grid fills while ffmpeg works and a
 * cancel keeps what is done. Re-runs whenever the source or settings change.
 */
export function useFrames(source: VideoSource | null, settings: FrameSettings, runKey = 0) {
  const [frames, setFrames] = useState<Frame[]>([])
  const [status, setStatus] = useState<FramesStatus>('idle')
  const [progress, setProgress] = useState({ done: 0, total: 0, ratio: 0 })
  const controllerRef = useRef<AbortController | null>(null)
  const urls = useRef<string[]>([])

  const revokeAll = useCallback(() => {
    for (const url of urls.current) URL.revokeObjectURL(url)
    urls.current = []
  }, [])

  const { mode, interval } = settings

  // biome-ignore lint/correctness/useExhaustiveDependencies: runKey only restarts the run
  useEffect(() => {
    revokeAll()
    setFrames([])
    if (!source) {
      setStatus('idle')
      return
    }
    const controller = new AbortController()
    controllerRef.current = controller
    const { signal } = controller
    const chunks = planChunks(source.duration, { mode, interval })
    setStatus('running')
    setProgress({ done: 0, total: chunks.length, ratio: 0 })

    ;(async () => {
      let nextId = 0
      let lastTime = -1
      for (const [index, chunk] of chunks.entries()) {
        signal.throwIfAborted()
        const input = ffmpegEngine.uniqueName(source.extension)
        const output = ffmpegEngine.uniqueName('webp')
        const times: number[] = []
        const log: string[] = []
        const { files, exitCode } = await ffmpegEngine.run(
          [
            { name: input, data: source.file, mount: true },
            // Written up front so the output exists even when a chunk has no
            // frames (ffmpeg then never opens it, and reading it would fail).
            { name: output, data: new Uint8Array(0) },
          ],
          buildFrameArgs(input, output, chunk, { mode, interval }),
          [output],
          {
            signal,
            allowFailure: true,
            onLog: (line) => {
              log.push(line)
              if (log.length > 40) log.shift()
              const t = parseShowinfoTime(line)
              if (t !== undefined) times.push(t)
            },
            onProgress: (ratio) =>
              setProgress({
                done: index,
                total: chunks.length,
                ratio: (index + ratio) / chunks.length,
              }),
          },
        )
        const images = splitWebpStream(files[0].data)
        if (exitCode !== 0 && !(images.length === 0 && isEmptyChunkFailure(log))) {
          throw new FFmpegError(exitCode, log.slice(-20))
        }
        if (images.length !== times.length) {
          console.warn(`Video extract: ${images.length} images but ${times.length} times`)
        }

        const batch: Frame[] = []
        for (let i = 0; i < images.length; i++) {
          // Without a logged time, spread the image evenly over the chunk.
          const local = times[i] ?? (chunk.duration * i) / images.length
          const time = Math.min(chunk.start + Math.max(0, local), source.duration)
          // A keyframe on a chunk boundary can come out of both chunks.
          if (time <= lastTime + 0.001) continue
          lastTime = time
          const blob = new Blob([images[i] as Uint8Array<ArrayBuffer>], { type: 'image/webp' })
          const { thumb, hash } = await analyzeFrame(blob, source.probe.video?.width)
          signal.throwIfAborted()
          const url = URL.createObjectURL(blob)
          const thumbUrl = thumb ? URL.createObjectURL(thumb) : url
          urls.current.push(url)
          if (thumb) urls.current.push(thumbUrl)
          batch.push({ id: nextId++, time, blob, url, thumbUrl, hash })
          if (nextId >= MAX_FRAMES) break
        }
        if (batch.length) setFrames((list) => [...list, ...batch])
        setProgress({ done: index + 1, total: chunks.length, ratio: (index + 1) / chunks.length })
        if (nextId >= MAX_FRAMES) {
          setStatus(index < chunks.length - 1 ? 'capped' : 'done')
          return
        }
      }
      setStatus('done')
    })().catch((err) => {
      if (signal.aborted) {
        // Only a cancel from the user keeps the frames; a new run cleared them.
        if (controllerRef.current === controller) setStatus('cancelled')
        return
      }
      setStatus('error')
      console.warn('Video extract: frames failed', err)
    })

    return () => {
      controllerRef.current = null
      controller.abort()
    }
  }, [source, mode, interval, runKey, revokeAll])

  useEffect(() => revokeAll, [revokeAll])

  const cancel = useCallback(() => controllerRef.current?.abort(), [])

  return { frames, status, progress, cancel }
}
