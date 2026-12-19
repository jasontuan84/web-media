/// <reference lib="webworker" />
/** Runs timeStretch off the main thread: { id, channels, speed, sampleRate } in, { id, channels } out. */
import { timeStretch } from './stretch'

interface Job {
  id: number
  channels: Float32Array[]
  speed: number
  sampleRate: number
}

self.onmessage = (e: MessageEvent<Job>) => {
  const { id, channels, speed, sampleRate } = e.data
  try {
    const out = timeStretch(channels, speed, sampleRate)
    ;(self as unknown as DedicatedWorkerGlobalScope).postMessage(
      { id, channels: out },
      out.map((c) => c.buffer),
    )
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
