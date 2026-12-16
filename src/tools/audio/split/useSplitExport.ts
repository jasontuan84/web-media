import { useCallback, useEffect, useRef, useState } from 'react'
import { ffmpegEngine } from '@/wasm'
import { formats } from '../convert/formats'
import { buildPartArgs, type Part, type SplitTarget, targetFormat } from './split'
import type { SplitSource } from './useSplitSource'

/** File names are not stored: numbering follows the current list of parts. */
export interface ExportedPart {
  blob: Blob
  url: string
}

/** Results are cached per part and format, so moving one split re-exports only two parts. */
const keyOf = (part: Part, target: SplitTarget) => `${part.id}|${target}`

export function useSplitExport(source: SplitSource | null) {
  const [results, setResults] = useState<Map<string, ExportedPart>>(new Map())
  const [progress, setProgress] = useState<Map<string, number>>(new Map())
  const [failed, setFailed] = useState<Set<string>>(new Set())
  const [running, setRunning] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const resultsRef = useRef(results)
  resultsRef.current = results

  // A new source invalidates everything.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on source change only
  useEffect(() => {
    abortRef.current?.abort()
    for (const r of resultsRef.current.values()) URL.revokeObjectURL(r.url)
    setResults(new Map())
    setProgress(new Map())
    setFailed(new Set())
  }, [source])

  useEffect(
    () => () => {
      abortRef.current?.abort()
      for (const r of resultsRef.current.values()) URL.revokeObjectURL(r.url)
    },
    [],
  )

  const get = useCallback(
    (part: Part, target: SplitTarget) => results.get(keyOf(part, target)),
    [results],
  )
  const progressOf = (part: Part, target: SplitTarget) => progress.get(keyOf(part, target))
  const hasFailed = (part: Part, target: SplitTarget) => failed.has(keyOf(part, target))

  /** Exports every part not exported yet for this format, one at a time. */
  const exportAll = useCallback(
    async (parts: Part[], target: SplitTarget) => {
      if (!source) return
      const controller = new AbortController()
      abortRef.current = controller
      setRunning(true)
      setFailed(new Set())
      const format = targetFormat(target, source.format)
      const input = `split-source.${formats[source.format].extension}`
      try {
        for (const part of parts) {
          const key = keyOf(part, target)
          if (resultsRef.current.has(key)) continue
          if (controller.signal.aborted) break
          setProgress((m) => new Map(m).set(key, 0))
          const output = ffmpegEngine.uniqueName(formats[format].extension)
          try {
            const { files } = await ffmpegEngine.run(
              [{ name: input, data: source.audio, mount: true }],
              buildPartArgs(input, output, part, source.format, target, source.codec),
              [output],
              {
                signal: controller.signal,
                onProgress: (p) => setProgress((m) => new Map(m).set(key, p)),
              },
            )
            const blob = new Blob([files[0].data as Uint8Array<ArrayBuffer>], {
              type: formats[format].mimeTypes[0],
            })
            const exported = {
              blob,
              url: URL.createObjectURL(blob),
            }
            setResults((m) => new Map(m).set(key, exported))
          } catch (error) {
            if (controller.signal.aborted) break
            console.warn('Audio split: part failed', part, error)
            setFailed((s) => new Set(s).add(key))
          } finally {
            setProgress((m) => {
              const next = new Map(m)
              next.delete(key)
              return next
            })
          }
        }
      } finally {
        abortRef.current = null
        setRunning(false)
      }
    },
    [source],
  )

  const stop = useCallback(() => abortRef.current?.abort(), [])

  return { get, progressOf, hasFailed, exportAll, stop, running }
}
