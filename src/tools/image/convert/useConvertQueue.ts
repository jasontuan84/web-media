import { useCallback, useEffect, useRef, useState } from 'react'
import { dedupeNames } from '@/tools/audio/convert/formats'
import { FFmpegError } from '@/wasm'
import { convertImage, ImageError, type ImageInfo, inspectImage } from '@/wasm/image/client'
import {
  type ConvertOptions,
  detectFormat,
  fitSize,
  formats,
  type ImageFormat,
  outputFileName,
  sameOutput,
} from './formats'

export type JobStatus = 'reading' | 'queued' | 'converting' | 'done' | 'error'

export interface ConvertResult {
  name: string
  blob: Blob
  url: string
  width: number
  height: number
  options: ConvertOptions
}

export interface Job {
  id: string
  file: File
  /** From the name until the file is read, then from its bytes. */
  source: ImageFormat
  info?: ImageInfo
  thumbUrl?: string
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

function release(job: Job) {
  if (job.thumbUrl) URL.revokeObjectURL(job.thumbUrl)
  if (job.result) URL.revokeObjectURL(job.result.url)
}

function friendlyError(error: unknown, job: Job, target: ImageFormat): string {
  if (error instanceof ImageError && error.kind === 'decode') {
    return `Could not read this image. It may be damaged or not a real ${formats[job.source].label}.`
  }
  if (error instanceof ImageError && error.kind === 'memory') {
    return 'This image is too large for your browser’s memory. Try a smaller Max size in Advanced.'
  }
  if (error instanceof FFmpegError) {
    console.warn(`ffmpeg failed on ${job.file.name}:\n${error.log.join('\n')}`)
  } else {
    console.warn(`Converting ${job.file.name} failed:`, error)
  }
  return `Could not convert this image to ${formats[target].label}. Please try again.`
}

/**
 * The batch: files in, one conversion at a time, results out as object URLs.
 * All state lives here so the UI components stay presentational.
 */
export function useConvertQueue() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [running, setRunning] = useState(false)
  const jobsRef = useRef(jobs)
  jobsRef.current = jobs
  const abortRef = useRef<AbortController | null>(null)
  const readsRef = useRef(new Map<string, Promise<void>>())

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
        added.push({ id: `i${++nextId}`, file, source, status: 'reading', progress: 0 })
      }
      setJobs((list) => [...list, ...added])
      for (const job of added) {
        const read = inspectImage(job.file)
          .then((info) => {
            if (!jobsRef.current.some((j) => j.id === job.id)) return
            patch(job.id, {
              info,
              source: info.format,
              thumbUrl: URL.createObjectURL(info.thumb),
              status: 'queued',
            })
          })
          .catch(() =>
            patch(job.id, {
              status: 'error',
              error: `Could not open this image. It may be damaged or not a real ${formats[job.source].label}.`,
            }),
          )
          .finally(() => readsRef.current.delete(job.id))
        readsRef.current.set(job.id, read)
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

  /** Converts every readable job whose current result is missing or out of date. */
  const convertAll = useCallback(
    async (options: ConvertOptions) => {
      const todo = jobsRef.current
        .filter((job) => job.info || job.status === 'reading')
        .filter((job) => !isCurrent(job, options))
        .map((job) => job.id)
      if (todo.length === 0) return
      const controller = new AbortController()
      abortRef.current = controller
      setRunning(true)
      for (const id of todo) {
        const job = jobsRef.current.find((j) => j.id === id)
        if (job?.status !== 'reading')
          patch(id, { status: 'queued', progress: 0, error: undefined })
      }

      try {
        for (const id of todo) {
          await readsRef.current.get(id)
          const job = jobsRef.current.find((j) => j.id === id)
          if (!job?.info) continue // removed meanwhile, or unreadable
          if (controller.signal.aborted) break

          const { width, height } = fitSize(job.info.width, job.info.height, options.maxSize)
          patch(id, { status: 'converting', progress: 0 })
          try {
            const blob = await convertImage({
              file: job.file,
              source: job.source,
              width,
              height,
              options,
              signal: controller.signal,
              onProgress: (progress) => patch(id, { progress }),
            })
            const previous = jobsRef.current.find((j) => j.id === id)?.result
            if (previous) URL.revokeObjectURL(previous.url)
            patch(id, {
              status: 'done',
              progress: 1,
              result: {
                name: outputFileName(job.file.name, options),
                blob,
                url: URL.createObjectURL(blob),
                width,
                height,
                options,
              },
            })
          } catch (error) {
            if (controller.signal.aborted) {
              patch(id, { status: 'queued', progress: 0 })
              break
            }
            patch(id, {
              status: 'error',
              progress: 0,
              error: friendlyError(error, job, options.format),
            })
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
