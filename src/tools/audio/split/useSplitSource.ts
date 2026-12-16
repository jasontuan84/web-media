import { useCallback, useEffect, useRef, useState } from 'react'
import { readDuration } from '@/lib/media'
import { player } from '@/lib/player'
import { type ProbeInfo, parseProbe } from '@/lib/probe'
import { computePeaks } from '@/lib/waveform'
import { ffmpegEngine } from '@/wasm'
import { type AudioFormat, detectFormat, formats } from '../convert/formats'
import { buildExtractArgs, extractionPlan } from './split'

export const PLAYER_ID = 'audio-split'
/** Waveform resolution: enough detail to cut precisely when zoomed in. */
const BARS = 2400

const VIDEO_EXTENSIONS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'avi', '3gp', 'ogv', 'mpg', 'mpeg']
/** Audio we cannot split directly; its audio is extracted like a video's. */
const OTHER_AUDIO_EXTENSIONS = ['ogg', 'oga', 'opus', 'aac', 'wma', 'aiff', 'aif', 'webm']

export const acceptAttribute = [
  'audio/*',
  'video/*',
  ...['mp3', 'm4a', 'wav', 'flac', ...VIDEO_EXTENSIONS, ...OTHER_AUDIO_EXTENSIONS].map(
    (e) => `.${e}`,
  ),
].join(',')

export type Stage = 'idle' | 'reading' | 'extracting' | 'analyzing' | 'ready' | 'error'

export interface SplitSource {
  file: File
  kind: 'audio' | 'video'
  /** The audio being split: the file itself, or the audio taken out of it. */
  audio: Blob
  url: string
  format: AudioFormat
  codec?: string
  duration: number
  peaks: Float32Array | null
  probe: ProbeInfo
  /** For extracted audio: whether the stream was copied or re-encoded. */
  extracted?: { copied: boolean }
}

const extensionOf = (name: string) => name.split('.').pop()?.toLowerCase() ?? ''

export function isSupportedFile(file: File): boolean {
  const ext = extensionOf(file.name)
  return (
    !!detectFormat(file) ||
    file.type.startsWith('video/') ||
    file.type.startsWith('audio/') ||
    VIDEO_EXTENSIONS.includes(ext) ||
    OTHER_AUDIO_EXTENSIONS.includes(ext)
  )
}

/** Loads one file: probes it, extracts audio from video, draws the waveform. */
/**
 * Opens an audio or video file for editing: reads it, extracts the audio from
 * videos, measures it and draws its waveform. Shared by the splitter and the
 * vocal isolator; `playerId` and `bars` tune it per tool.
 */
export function useSplitSource({ playerId = PLAYER_ID, bars = BARS } = {}) {
  const [stage, setStage] = useState<Stage>('idle')
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [source, setSource] = useState<SplitSource | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const sourceRef = useRef<SplitSource | null>(null)

  const release = useCallback(() => {
    player.stop(playerId)
    if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url)
    sourceRef.current = null
    setSource(null)
  }, [playerId])

  const load = useCallback(
    async (file: File) => {
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      const { signal } = controller
      release()
      setError(null)
      setPendingFile(file)
      setProgress(0)

      if (!isSupportedFile(file)) {
        setStage('error')
        setError(`${file.name} is not an audio or video file.`)
        return
      }

      try {
        setStage('reading')
        const ext = extensionOf(file.name) || 'bin'
        const probe = parseProbe(await ffmpegEngine.inspect(file, ext, signal))
        if (!probe.audio) {
          throw new UserError(
            probe.video
              ? 'This video has no audio track.'
              : 'Could not read any audio in this file.',
          )
        }

        const direct = detectFormat(file)
        let audio: Blob = file
        let format: AudioFormat
        let codec = probe.audio.codec
        let extracted: SplitSource['extracted']
        const kind: SplitSource['kind'] = probe.video ? 'video' : 'audio'

        if (direct && !probe.video) {
          format = direct
        } else {
          setStage('extracting')
          const plan = extractionPlan(probe.audio.codec)
          const output = ffmpegEngine.uniqueName(formats[plan.format].extension)
          const { files } = await ffmpegEngine.run(
            [{ name: `source.${ext}`, data: file, mount: true }],
            buildExtractArgs(`source.${ext}`, output, plan),
            [output],
            { signal, onProgress: setProgress },
          )
          audio = new Blob([files[0].data as Uint8Array<ArrayBuffer>], {
            type: formats[plan.format].mimeTypes[0],
          })
          format = plan.format
          if (!plan.copy) codec = 'flac'
          extracted = { copied: plan.copy }
        }

        const duration = probe.duration ?? (await readDuration(audio)) ?? 0
        if (duration <= 0) throw new UserError('Could not tell how long this audio is.')

        setStage('analyzing')
        const peaks = await computePeaks(audio, formats[format].extension, bars, { duration })
        signal.throwIfAborted()

        const next: SplitSource = {
          file,
          kind,
          audio,
          url: URL.createObjectURL(audio),
          format,
          codec,
          duration,
          peaks: peaks ?? null,
          probe,
          extracted,
        }
        sourceRef.current = next
        setSource(next)
        setStage('ready')
      } catch (err) {
        if (signal.aborted) return
        setStage('error')
        setError(
          err instanceof UserError
            ? err.message
            : 'Could not open this file. It may be damaged or use a format we cannot read.',
        )
        console.warn('Audio split: failed to load', file.name, err)
      }
    },
    [release, bars],
  )

  const reset = useCallback(() => {
    abortRef.current?.abort()
    release()
    setPendingFile(null)
    setStage('idle')
    setError(null)
  }, [release])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      player.stop(playerId)
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url)
    },
    [playerId],
  )

  return { stage, progress, error, pendingFile, source, load, reset }
}

class UserError extends Error {}
