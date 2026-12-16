import { useCallback, useEffect, useRef, useState } from 'react'
import type { KeyAnalysis } from '@/lib/dsp/key'
import { deinterleave, encodeWav, interleaveF32 } from '@/lib/dsp/wav'
import { player } from '@/lib/player'
import { peaksFromSamples } from '@/lib/waveform'
import { ffmpegEngine } from '@/wasm'
import { installModel, separate } from '@/wasm/separator/client'
import { MODEL_RATE } from '@/wasm/separator/protocol'
import { type AudioFormat, formats } from '../convert/formats'
import type { SplitSource } from '../split/useSplitSource'
import {
  aiOptions,
  buildStemExportArgs,
  fastOptions,
  type IsolatorSettings,
  resultKey,
  type StemKind,
} from './settings'

export const BARS = 240
export const playerIdOf = (stem: StemKind) => `vocal-${stem}`

export type Stage = 'idle' | 'preparing' | 'model' | 'separating' | 'analyzing' | 'done' | 'error'

export interface Stem {
  kind: StemKind
  channels: [Float32Array, Float32Array]
  /** 16-bit WAV for previewing. */
  url: string
  peaks: Float32Array
  duration: number
}

export interface Result {
  vocals: Stem
  music: Stem
  key: KeyAnalysis | null
  /** resultKey() of the settings that produced it. */
  settingsKey: string
  seconds: number
}

/** Decodes any audio to stereo float32 at the model's rate. */
async function decodeStereo(source: SplitSource, signal: AbortSignal) {
  const input = `vocal-source.${formats[source.format].extension}`
  const output = ffmpegEngine.uniqueName('raw')
  const { files } = await ffmpegEngine.run(
    [{ name: input, data: source.audio, mount: true }],
    [
      '-hide_banner',
      '-i',
      input,
      '-map',
      '0:a:0',
      '-f',
      'f32le',
      '-ac',
      '2',
      '-ar',
      String(MODEL_RATE),
      output,
    ],
    [output],
    { signal },
  )
  const bytes = files[0].data as Uint8Array
  // Copy into an aligned buffer of its own (it is transferred to the worker later).
  const floats = new Float32Array(bytes.byteLength / 4)
  new Uint8Array(floats.buffer).set(bytes.subarray(0, floats.byteLength))
  return deinterleave(floats, 2) as [Float32Array, Float32Array]
}

function makeStem(kind: StemKind, channels: [Float32Array, Float32Array]): Stem {
  return {
    kind,
    channels,
    url: URL.createObjectURL(encodeWav(channels, MODEL_RATE)),
    peaks: peaksFromSamples(channels, BARS),
    duration: channels[0].length / MODEL_RATE,
  }
}

export function useVocalIsolator(source: SplitSource | null) {
  const [stage, setStage] = useState<Stage>('idle')
  const [progress, setProgress] = useState(0)
  const [startedAt, setStartedAt] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [exports, setExports] = useState<Map<string, Blob>>(new Map())
  const [exporting, setExporting] = useState<Set<string>>(new Set())
  const abortRef = useRef<AbortController | null>(null)
  const resultRef = useRef(result)
  resultRef.current = result

  const clear = useCallback(() => {
    abortRef.current?.abort()
    const old = resultRef.current
    if (old) {
      player.stop(playerIdOf('vocals'))
      player.stop(playerIdOf('music'))
      URL.revokeObjectURL(old.vocals.url)
      URL.revokeObjectURL(old.music.url)
    }
    setResult(null)
    setExports(new Map())
    setStage('idle')
    setProgress(0)
    setError(null)
  }, [])

  // A new file starts from scratch.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on source change only
  useEffect(() => clear(), [source])
  useEffect(() => () => abortRef.current?.abort(), [])

  const run = useCallback(
    async (settings: IsolatorSettings) => {
      if (!source) return
      clear()
      const controller = new AbortController()
      abortRef.current = controller
      const { signal } = controller
      const began = performance.now()
      setError(null)
      try {
        setStage('preparing')
        const [left, right] = await decodeStereo(source, signal)
        if (settings.engine === 'ai') {
          setStage('model')
          await installModel()
        }
        signal.throwIfAborted()
        setStage('separating')
        setProgress(0)
        setStartedAt(performance.now())
        const separation = await separate(left, right, MODEL_RATE, {
          engine: settings.engine,
          ai: aiOptions(settings),
          fast: fastOptions(settings),
          analyzeKey: settings.detectKey,
          signal,
          onProgress: (step, ratio) => {
            setStage(step)
            setProgress(ratio)
          },
        })
        setResult({
          vocals: makeStem('vocals', separation.vocals),
          music: makeStem('music', separation.music),
          key: separation.key,
          settingsKey: resultKey(settings),
          seconds: (performance.now() - began) / 1000,
        })
        setStage('done')
      } catch (err) {
        if (signal.aborted || (err as Error).name === 'AbortError') {
          setStage('idle')
          return
        }
        console.warn('Vocal isolator failed', err)
        setError(
          (err as Error).message?.includes('memory') || String(err).includes('bad_alloc')
            ? 'Not enough memory for this file. Try a shorter file or the Fast engine.'
            : `Separation failed: ${(err as Error).message ?? err}`,
        )
        setStage('error')
      } finally {
        if (abortRef.current === controller) abortRef.current = null
      }
    },
    [source, clear],
  )

  const stop = useCallback(() => abortRef.current?.abort(), [])

  /** Encodes a stem to `format` once; later calls return the cached file. */
  const exportStem = useCallback(
    async (stem: StemKind, format: AudioFormat): Promise<Blob | null> => {
      const current = resultRef.current
      if (!current) return null
      const key = `${current.settingsKey}|${stem}|${format}`
      const cached = exports.get(key)
      if (cached) return cached
      setExporting((s) => new Set(s).add(key))
      try {
        const input = ffmpegEngine.uniqueName('raw')
        const output = ffmpegEngine.uniqueName(formats[format].extension)
        const { files } = await ffmpegEngine.run(
          [{ name: input, data: interleaveF32(current[stem].channels) }],
          buildStemExportArgs(input, output, format),
          [output],
        )
        const blob = new Blob([files[0].data as Uint8Array<ArrayBuffer>], {
          type: formats[format].mimeTypes[0],
        })
        setExports((m) => new Map(m).set(key, blob))
        return blob
      } finally {
        setExporting((s) => {
          const next = new Set(s)
          next.delete(key)
          return next
        })
      }
    },
    [exports],
  )

  const isExporting = (stem: StemKind, format: AudioFormat) =>
    !!result && exporting.has(`${result.settingsKey}|${stem}|${format}`)

  return { stage, progress, startedAt, error, result, run, stop, exportStem, isExporting }
}
