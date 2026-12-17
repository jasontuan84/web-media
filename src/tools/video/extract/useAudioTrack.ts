import { useCallback, useEffect, useRef, useState } from 'react'
import { player } from '@/lib/player'
import { computePeaks } from '@/lib/waveform'
import { ffmpegEngine } from '@/wasm'
import {
  type AudioFormat,
  buildConvertArgs,
  defaultOptions,
  formats,
} from '../../audio/convert/formats'
import { buildExtractArgs, extractionPlan } from '../../audio/split/split'
import { baseName } from './keyframes'
import type { VideoSource } from './useVideoSource'

export const AUDIO_PLAYER_ID = 'video-extract-audio'

/** 'source' keeps the original audio stream where it can (no re-encode). */
export type AudioTarget = 'source' | AudioFormat

export interface AudioTrack {
  blob: Blob
  url: string
  format: AudioFormat
  /** The stream was copied as is, not re-encoded. */
  copied: boolean
  peaks: Float32Array | null | undefined
}

export type AudioStatus = 'idle' | 'extracting' | 'ready' | 'none' | 'error'

/** Best quality for each re-encode target. */
const exportOptions = { ...defaultOptions, mp3Bitrate: 320, aacBitrate: 256 } as const

/** Takes the audio out of a video, draws its waveform and saves it in any format. */
export function useAudioTrack(source: VideoSource | null) {
  const [status, setStatus] = useState<AudioStatus>('idle')
  const [progress, setProgress] = useState(0)
  const [track, setTrack] = useState<AudioTrack | null>(null)
  const [exporting, setExporting] = useState<AudioTarget | null>(null)
  const exports = useRef(new Map<AudioTarget, Blob>())

  useEffect(() => {
    exports.current.clear()
    setTrack(null)
    setProgress(0)
    if (!source) return setStatus('idle')
    if (!source.probe.audio) return setStatus('none')

    const controller = new AbortController()
    const { signal } = controller
    let url: string | null = null
    setStatus('extracting')
    ;(async () => {
      const plan = extractionPlan(source.probe.audio?.codec)
      const input = ffmpegEngine.uniqueName(source.extension)
      const output = ffmpegEngine.uniqueName(formats[plan.format].extension)
      const { files } = await ffmpegEngine.run(
        [{ name: input, data: source.file, mount: true }],
        buildExtractArgs(input, output, plan),
        [output],
        { signal, onProgress: setProgress },
      )
      const blob = new Blob([files[0].data as Uint8Array<ArrayBuffer>], {
        type: formats[plan.format].mimeTypes[0],
      })
      url = URL.createObjectURL(blob)
      const base = { blob, url, format: plan.format, copied: plan.copy }
      setTrack({ ...base, peaks: undefined })
      setStatus('ready')
      const peaks = await computePeaks(blob, formats[plan.format].extension, 400, {
        duration: source.duration,
      })
      if (!signal.aborted) setTrack({ ...base, peaks: peaks ?? null })
    })().catch((err) => {
      if (signal.aborted) return
      setStatus('error')
      console.warn('Video extract: audio failed', err)
    })

    return () => {
      controller.abort()
      player.stop(AUDIO_PLAYER_ID)
      if (url) URL.revokeObjectURL(url)
    }
  }, [source])

  const fileName = useCallback(
    (target: AudioTarget) => {
      if (!source || !track) return ''
      const format = target === 'source' ? track.format : target
      return `${baseName(source.file.name)}.${formats[format].extension}`
    },
    [source, track],
  )

  /** The audio as a file in the target format, encoded once and cached. */
  const exportAudio = useCallback(
    async (target: AudioTarget): Promise<Blob | undefined> => {
      if (!track) return undefined
      if (target === 'source' || target === track.format) return track.blob
      const cached = exports.current.get(target)
      if (cached) return cached
      setExporting(target)
      try {
        const input = ffmpegEngine.uniqueName(formats[track.format].extension)
        const output = ffmpegEngine.uniqueName(formats[target].extension)
        const { files } = await ffmpegEngine.run(
          [{ name: input, data: track.blob, mount: true }],
          buildConvertArgs(input, output, { ...exportOptions, format: target }),
          [output],
        )
        const blob = new Blob([files[0].data as Uint8Array<ArrayBuffer>], {
          type: formats[target].mimeTypes[0],
        })
        exports.current.set(target, blob)
        return blob
      } finally {
        setExporting(null)
      }
    },
    [track],
  )

  return { status, progress, track, exporting, exportAudio, fileName }
}
