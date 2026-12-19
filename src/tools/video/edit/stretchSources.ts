/**
 * Time-stretched copies of sources, for clips that change speed but keep
 * their pitch. Each (source, speed) is made once in a worker and kept in
 * the sources map under stretchKey, where audioView finds it.
 */
import type { Source } from '../../audio/edit/sources'
import { needsStretch, stretchKey, type VProject } from './project'

/** Longer results are not made (memory): such clips fall back to tape speed. */
const MAX_STRETCHED_SECONDS = 30 * 60

let worker: Worker | null = null
let nextId = 0
const waiting = new Map<
  number,
  { resolve: (c: Float32Array[]) => void; reject: (e: Error) => void }
>()

function stretchInWorker(
  channels: Float32Array[],
  speed: number,
  sampleRate: number,
): Promise<Float32Array[]> {
  if (!worker) {
    worker = new Worker(new URL('./stretch.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (
      e: MessageEvent<{ id: number; channels?: Float32Array[]; error?: string }>,
    ) => {
      const job = waiting.get(e.data.id)
      if (!job) return
      waiting.delete(e.data.id)
      if (e.data.channels) job.resolve(e.data.channels)
      else job.reject(new Error(e.data.error ?? 'Time-stretch failed.'))
    }
  }
  const id = ++nextId
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject })
    worker?.postMessage(
      { id, channels, speed, sampleRate },
      channels.map((c) => c.buffer),
    )
  })
}

const pending = new Map<string, Promise<void>>()

/**
 * Makes the stretched sources the project's clips need and puts them in
 * `sources`; `onReady` runs after each one lands. Resolves when all are there.
 */
export function ensureStretched(
  project: VProject,
  sources: Map<string, Source>,
  onReady: () => void,
): Promise<void> {
  const jobs: Promise<void>[] = []
  for (const clip of project.clips) {
    if (!needsStretch(clip)) continue
    const source = sources.get(clip.sourceId)
    const speed = clip.speed ?? 1
    const key = stretchKey(clip.sourceId, speed)
    if (!source || sources.has(key) || source.duration / speed > MAX_STRETCHED_SECONDS) continue
    let job = pending.get(key)
    if (!job) {
      const buffer = source.buffer
      // Copies: the worker takes them over.
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
        buffer.getChannelData(i).slice(),
      )
      job = stretchInWorker(channels, speed, buffer.sampleRate)
        .then((out) => {
          const stretched = new AudioBuffer({
            length: out[0].length,
            numberOfChannels: out.length,
            sampleRate: buffer.sampleRate,
          })
          out.forEach((c, i) => {
            stretched.copyToChannel(c as Float32Array<ArrayBuffer>, i)
          })
          sources.set(key, {
            ...source,
            id: key,
            buffer: stretched,
            duration: stretched.duration,
          })
          onReady()
        })
        .catch(() => {
          // Left out: the clip plays at tape speed instead.
        })
        .finally(() => pending.delete(key))
      pending.set(key, job)
    }
    jobs.push(job)
  }
  return Promise.all(jobs).then(() => {})
}
