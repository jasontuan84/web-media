import { useCallback, useEffect, useRef, useState } from 'react'
import { type ProbeInfo, parseProbe } from '@/lib/probe'
import { dedupeNames } from '@/tools/audio/convert/formats'
import { FFmpegError, ffmpegEngine } from '@/wasm'
import {
  buildConvertArgs,
  type ConvertOptions,
  detectFormat,
  formats,
  outputFileName,
  planStreams,
  remuxTargets,
  type StreamPlan,
  sameOutput,
  undecodableCodecs,
  type VideoFormat,
} from './formats'

export type JobStatus = 'reading' | 'queued' | 'converting' | 'done' | 'error'

export interface ConvertResult {
  name: string
  blob: Blob
  url: string
  options: ConvertOptions
  plan: StreamPlan
}

export interface Job {
  id: string
  file: File
  source: VideoFormat
  /** Streams and duration, once ffmpeg has read the file. */
  probe?: ProbeInfo
  /** Poster frame: undefined while it is made, null if there is none. */
  thumbUrl?: string | null
  status: JobStatus
  progress: number
  result?: ConvertResult
  error?: string
}

/** A done job is still current only if its file matches the options now chosen. */
export const isCurrent = (job: Job, options: ConvertOptions) =>
  job.status === 'done' &&
  !!job.result &&
  !!job.probe &&
  sameOutput(job.probe, job.result.options, options)

/** Finished files for the given options, with names made unique across the batch. */
export function finishedFiles(jobs: Job[], options: ConvertOptions) {
  const done = jobs.filter((job) => isCurrent(job, options) && job.result)
  const names = dedupeNames(done.map((job) => job.result?.name ?? ''))
  return done.map((job, i) => ({ id: job.id, name: names[i], blob: job.result?.blob as Blob }))
}

let nextId = 0

/** Frees a job's object URLs. */
function release(job: Job) {
  if (job.thumbUrl) URL.revokeObjectURL(job.thumbUrl)
  if (job.result) URL.revokeObjectURL(job.result.url)
}

/** Explains why a file cannot be re-encoded, before ffmpeg tries; undefined if it can. */
function cannotDecode(job: Job, plan: StreamPlan): string | undefined {
  const codec = job.probe?.video?.codec
  if (!codec || plan.video !== 'encode' || !undecodableCodecs.includes(codec)) return undefined
  const targets = remuxTargets(codec).map((id) => formats[id].label)
  return `This video uses ${codec.toUpperCase()}, which the converter cannot decode. It can only go to ${new Intl.ListFormat('en', { type: 'disjunction' }).format(targets)} with Fast mode and the original resolution.`
}

function friendlyError(error: unknown, job: Job): string {
  if (error instanceof FFmpegError) {
    console.warn(`ffmpeg failed on ${job.file.name}:\n${error.log.join('\n')}`)
    return `Could not convert this file. It may be damaged or not a real ${formats[job.source].label}.`
  }
  // "memory access out of bounds" is a crash, not a full heap: only real
  // allocation failures mean the file is too big.
  if (
    error instanceof RangeError ||
    /out of memory|cannot enlarge|allocation/i.test(String(error))
  ) {
    return 'This file is too large for your browser’s memory. Try a shorter video or a lower resolution.'
  }
  return 'Something went wrong while converting. Please try again.'
}

/** Reads a file's streams and grabs one frame as a small poster. */
async function readFile(job: Job): Promise<{ probe: ProbeInfo; thumb?: Blob }> {
  const extension = formats[job.source].extension
  const probe = parseProbe(await ffmpegEngine.inspect(job.file, extension))
  if (!probe.video) return { probe }
  try {
    const input = ffmpegEngine.uniqueName(extension)
    const output = ffmpegEngine.uniqueName('jpg')
    // A second in, past fade-ins and black first frames, but never past the end.
    const at = Math.min(1, (probe.duration ?? 0) / 3).toFixed(2)
    const { files } = await ffmpegEngine.run(
      [{ name: input, data: job.file, mount: true }],
      [
        '-hide_banner',
        '-ss',
        at,
        '-i',
        input,
        '-frames:v',
        '1',
        '-vf',
        'scale=-2:144',
        '-q:v',
        '5',
        '-f',
        'image2',
        '-y',
        output,
      ],
      [output],
    )
    return {
      probe,
      thumb: new Blob([files[0].data as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }),
    }
  } catch {
    return { probe }
  }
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
  /** Pending reads, so a conversion can wait for its file's streams. */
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
        added.push({ id: `v${++nextId}`, file, source, status: 'reading', progress: 0 })
      }
      setJobs((list) => [...list, ...added])
      for (const job of added) {
        const read = readFile(job)
          .then(({ probe, thumb }) => {
            // Removed while it was read: nothing to show it on.
            if (!jobsRef.current.some((j) => j.id === job.id)) return
            if (!probe.video) {
              patch(job.id, {
                probe,
                thumbUrl: null,
                status: 'error',
                error: 'Could not find a video stream in this file.',
              })
              return
            }
            patch(job.id, {
              probe,
              thumbUrl: thumb ? URL.createObjectURL(thumb) : null,
              status: 'queued',
            })
          })
          .catch(() =>
            patch(job.id, {
              thumbUrl: null,
              status: 'error',
              error: 'Could not open this video. It may be damaged.',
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
        .filter((job) => job.probe?.video || job.status === 'reading')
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
          if (!job?.probe?.video) continue // removed meanwhile, or not a video
          if (controller.signal.aborted) break

          const probe = job.probe
          const plan = planStreams(probe, options)
          const blocked = cannotDecode(job, plan)
          if (blocked) {
            patch(id, { status: 'error', progress: 0, error: blocked })
            continue
          }

          patch(id, { status: 'converting', progress: 0 })
          const convert = (attemptPlan: StreamPlan) => {
            const input = ffmpegEngine.uniqueName(formats[job.source].extension)
            const output = ffmpegEngine.uniqueName(formats[options.format].extension)
            return ffmpegEngine.run(
              // Mounted, not copied: a large video does not cost its size twice.
              [{ name: input, data: job.file, mount: true }],
              buildConvertArgs(input, output, probe, options, attemptPlan),
              [output],
              { signal: controller.signal, onProgress: (progress) => patch(id, { progress }) },
            )
          }

          try {
            let used = plan
            let run: Awaited<ReturnType<typeof convert>>
            try {
              run = await convert(plan)
            } catch (error) {
              // Copying can fail on odd timestamps or headers: encode everything instead.
              const fullEncode: StreamPlan = {
                video: 'encode',
                audio: plan.audio === 'none' ? 'none' : 'encode',
              }
              const retry =
                error instanceof FFmpegError &&
                (plan.video === 'copy' || plan.audio === 'copy') &&
                !cannotDecode(job, fullEncode)
              if (!retry) throw error
              console.warn(`Copying failed on ${job.file.name}, re-encoding instead`)
              patch(id, { progress: 0 })
              used = fullEncode
              run = await convert(fullEncode)
            }
            const blob = new Blob([run.files[0].data as Uint8Array<ArrayBuffer>], {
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
                plan: used,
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
