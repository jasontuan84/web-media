import { useCallback, useEffect, useRef, useState } from 'react'
import { readDuration } from '@/lib/media'
import { player } from '@/lib/player'
import { computePeaks } from '@/lib/waveform'
import { FFmpegError, ffmpegEngine } from '@/wasm'
import {
  type AudioFormat,
  buildConvertArgs,
  type ConvertOptions,
  dedupeNames,
  detectFormat,
  formats,
  outputFileName,
  sameOutput,
} from './formats'

export type JobStatus = 'queued' | 'converting' | 'done' | 'error'

export interface ConvertResult {
  name: string
  blob: Blob
  url: string
  options: ConvertOptions
}

export interface Job {
  id: string
  file: File
  source: AudioFormat
  duration?: number
  /** Waveform bars: undefined while computing, null if the file cannot be drawn. */
  peaks?: Float32Array | null
  /** Object URL of the input, for previews. */
  sourceUrl: string
  status: JobStatus
  progress: number
  result?: ConvertResult
  error?: string
}

/** A done job is still current only if its file matches the options now chosen. */
export const isCurrent = (job: Job, options: ConvertOptions) =>
  job.status === 'done' && !!job.result && sameOutput(job.result.options, options)

/** Finished files for the given options, with names made unique across the batch. */
export function finishedFiles(jobs: Job[], options: ConvertOptions) {
  const done = jobs.filter((job) => isCurrent(job, options) && job.result)
  const names = dedupeNames(done.map((job) => job.result?.name ?? ''))
  return done.map((job, i) => ({ id: job.id, name: names[i], blob: job.result?.blob as Blob }))
}

let nextId = 0

/** Waveforms are computed one file at a time to keep memory flat. */
let peaksQueue: Promise<unknown> = Promise.resolve()

/** Stops its preview and frees its object URLs. */
function release(job: Job) {
  player.stop(job.id)
  URL.revokeObjectURL(job.sourceUrl)
  if (job.result) URL.revokeObjectURL(job.result.url)
}

function friendlyError(error: unknown, job: Job): string {
  if (error instanceof FFmpegError) {
    console.warn(`ffmpeg failed on ${job.file.name}:\n${error.log.join('\n')}`)
    return `Could not read this file. It may be damaged or not a real ${formats[job.source].label}.`
  }
  if (error instanceof RangeError || String(error).includes('memory')) {
    return 'This file is too large for your browser’s memory. Try a smaller file.'
  }
  return 'Something went wrong while converting. Please try again.'
}

/**
 * The batch: files in, one ffmpeg job at a time, results out as object URLs.
 * All state lives here so the UI components stay presentational.
 */
export function useConvertQueue() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [running, setRunning] = useState(false)
  const jobsRef = useRef(jobs)
  jobsRef.current = jobs
  const abortRef = useRef<AbortController | null>(null)

  const patch = useCallback((id: string, changes: Partial<Job>) => {
    setJobs((list) => list.map((job) => (job.id === id ? { ...job, ...changes } : job)))
  }, [])

  /** Adds supported files and returns the names of the ones it refused. */
  const addFiles = useCallback(
    (files: File[]): string[] => {
      const rejected: string[] = []
      const added: Job[] = []
      for (const file of files) {
        const source = detectFormat(file)
        if (!source) {
          rejected.push(file.name)
          continue
        }
        added.push({
          id: `f${++nextId}`,
          file,
          source,
          sourceUrl: URL.createObjectURL(file),
          status: 'queued',
          progress: 0,
        })
      }
      setJobs((list) => [...list, ...added])
      for (const job of added) {
        readDuration(job.file).then((duration) => duration && patch(job.id, { duration }))
        peaksQueue = peaksQueue.then(async () => {
          // Skip files removed before their turn came.
          if (!jobsRef.current.some((j) => j.id === job.id)) return
          const peaks = await computePeaks(job.file, formats[job.source].extension)
          patch(job.id, { peaks: peaks ?? null })
        })
      }
      return rejected
    },
    [patch],
  )

  const remove = useCallback((id: string) => {
    setJobs((list) => {
      const job = list.find((j) => j.id === id)
      if (job) release(job)
      return list.filter((j) => j.id !== id)
    })
  }, [])

  const clear = useCallback(() => {
    for (const job of jobsRef.current) release(job)
    setJobs([])
  }, [])

  const stop = useCallback(() => abortRef.current?.abort(), [])

  /** Converts every job whose current result is missing or out of date. */
  const convertAll = useCallback(
    async (options: ConvertOptions) => {
      const todo = jobsRef.current.filter((job) => !isCurrent(job, options)).map((job) => job.id)
      if (todo.length === 0) return
      const controller = new AbortController()
      abortRef.current = controller
      setRunning(true)
      for (const id of todo) patch(id, { status: 'queued', progress: 0, error: undefined })

      try {
        for (const id of todo) {
          const job = jobsRef.current.find((j) => j.id === id)
          if (!job) continue // removed meanwhile
          if (controller.signal.aborted) break

          patch(id, { status: 'converting', progress: 0 })
          const input = ffmpegEngine.uniqueName(formats[job.source].extension)
          const output = ffmpegEngine.uniqueName(formats[options.format].extension)
          try {
            const { files } = await ffmpegEngine.run(
              [{ name: input, data: job.file }],
              buildConvertArgs(input, output, options),
              [output],
              { signal: controller.signal, onProgress: (progress) => patch(id, { progress }) },
            )
            const blob = new Blob([files[0].data as Uint8Array<ArrayBuffer>], {
              type: formats[options.format].mimeTypes[0],
            })
            const previous = jobsRef.current.find((j) => j.id === id)?.result
            if (previous) URL.revokeObjectURL(previous.url)
            patch(id, {
              status: 'done',
              progress: 1,
              result: {
                name: outputFileName(job.file.name, options.format),
                blob,
                url: URL.createObjectURL(blob),
                options,
              },
            })
          } catch (error) {
            if (controller.signal.aborted) {
              patch(id, { status: 'queued', progress: 0 })
              break
            }
            patch(id, { status: 'error', progress: 0, error: friendlyError(error, job) })
          }
        }
      } finally {
        abortRef.current = null
        setRunning(false)
      }
    },
    [patch],
  )

  // Leaving the page cancels work and frees every result.
  useEffect(
    () => () => {
      abortRef.current?.abort()
      for (const job of jobsRef.current) release(job)
    },
    [],
  )

  // Warn before closing the tab mid-conversion.
  useEffect(() => {
    if (!running) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [running])

  return { jobs, running, addFiles, remove, clear, stop, convertAll }
}
