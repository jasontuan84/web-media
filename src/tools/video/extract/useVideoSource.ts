import { useCallback, useEffect, useRef, useState } from 'react'
import { type ProbeInfo, parseProbe } from '@/lib/probe'
import { ffmpegEngine } from '@/wasm'

const VIDEO_EXTENSIONS = [
  'mp4',
  'm4v',
  'mov',
  'webm',
  'mkv',
  'avi',
  '3gp',
  'ogv',
  'mpg',
  'mpeg',
  'ts',
]

export const acceptAttribute = ['video/*', ...VIDEO_EXTENSIONS.map((e) => `.${e}`)].join(',')

export const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? ''

export function isVideoFile(file: File): boolean {
  return file.type.startsWith('video/') || VIDEO_EXTENSIONS.includes(extensionOf(file.name))
}

export interface VideoSource {
  file: File
  /** Extension used for the file inside ffmpeg's FS. */
  extension: string
  /** Object URL for the preview player. */
  url: string
  duration: number
  probe: ProbeInfo
  /** Frames per second, when ffmpeg reports it. */
  fps?: number
}

export type SourceStage = 'idle' | 'reading' | 'ready' | 'error'

/** Opens a video: makes a preview URL and reads its streams with ffmpeg. */
export function useVideoSource() {
  const [stage, setStage] = useState<SourceStage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [source, setSource] = useState<VideoSource | null>(null)
  /** Preview URL, available before probing ends so the video shows at once. */
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const urlRef = useRef<string | null>(null)

  const release = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    urlRef.current = null
    setPreviewUrl(null)
    setSource(null)
  }, [])

  const load = useCallback(
    async (next: File) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      release()
      setError(null)
      setFile(next)

      if (!isVideoFile(next)) {
        setStage('error')
        setError(`${next.name} is not a video file.`)
        return
      }

      const url = URL.createObjectURL(next)
      urlRef.current = url
      setPreviewUrl(url)
      setStage('reading')
      try {
        const extension = extensionOf(next.name) || 'mp4'
        const lines = await ffmpegEngine.inspect(next, extension, controller.signal)
        const probe = parseProbe(lines)
        if (!probe.video) throw new UserError('Could not find a video stream in this file.')
        const fpsMatch = lines.join('\n').match(/Video:.*?, ([\d.]+) fps/)
        const duration = probe.duration ?? 0
        if (duration <= 0) throw new UserError('Could not tell how long this video is.')
        setSource({
          file: next,
          extension,
          url,
          duration,
          probe,
          fps: fpsMatch ? Number(fpsMatch[1]) : undefined,
        })
        setStage('ready')
      } catch (err) {
        if (controller.signal.aborted) return
        setStage('error')
        setError(
          err instanceof UserError
            ? err.message
            : 'Could not open this video. It may be damaged or use a format we cannot read.',
        )
        console.warn('Video extract: failed to open', next.name, err)
      }
    },
    [release],
  )

  const reset = useCallback(() => {
    abortRef.current?.abort()
    release()
    setFile(null)
    setStage('idle')
    setError(null)
  }, [release])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      if (urlRef.current) URL.revokeObjectURL(urlRef.current)
    },
    [],
  )

  return { stage, error, file, source, previewUrl, load, reset }
}

class UserError extends Error {}
