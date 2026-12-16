import wasmURL from '@ffmpeg/core/wasm?url'
// Served from our own origin: no CDN, works offline and under COEP.
import coreURL from '@ffmpeg/core?url'
import { FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile } from '@ffmpeg/util'

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface RunOptions {
  /** Called with a 0..1 ratio while ffmpeg encodes. */
  onProgress?: (ratio: number) => void
  /** Called for every line ffmpeg writes to its log. */
  onLog?: (message: string) => void
  signal?: AbortSignal
}

export interface InputFile {
  name: string
  data: File | Blob | Uint8Array | string
}

export interface RunResult {
  files: { name: string; data: Uint8Array }[]
}

/**
 * Single shared ffmpeg.wasm instance. ffmpeg.wasm already runs inside its own
 * Web Worker, so calls here never block the UI thread.
 *
 * The core (~30 MB) is only downloaded on the first `load()`, i.e. when a user
 * opens a tool that needs it, never on the homepage.
 */
class FFmpegEngine {
  private ffmpeg = new FFmpeg()
  private loading: Promise<void> | undefined
  private queue: Promise<unknown> = Promise.resolve()
  private listeners = new Set<(status: EngineStatus) => void>()
  status: EngineStatus = 'idle'

  subscribe(listener: (status: EngineStatus) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private setStatus(status: EngineStatus) {
    this.status = status
    for (const listener of this.listeners) listener(status)
  }

  load(): Promise<void> {
    if (!this.loading) {
      this.setStatus('loading')
      this.loading = this.ffmpeg
        .load({ coreURL, wasmURL })
        .then(() => this.setStatus('ready'))
        .catch((error: unknown) => {
          this.loading = undefined
          this.setStatus('error')
          throw error
        })
    }
    return this.loading
  }

  /**
   * Writes inputs to the in-memory FS, runs one ffmpeg command, reads outputs
   * back and cleans up. Jobs are serialized: ffmpeg.wasm runs one at a time.
   */
  run(
    inputs: InputFile[],
    args: string[],
    outputs: string[],
    options: RunOptions = {},
  ): Promise<RunResult> {
    const job = this.queue.then(() => this.execute(inputs, args, outputs, options))
    this.queue = job.catch(() => undefined)
    return job
  }

  private async execute(
    inputs: InputFile[],
    args: string[],
    outputs: string[],
    { onProgress, onLog, signal }: RunOptions,
  ): Promise<RunResult> {
    await this.load()
    signal?.throwIfAborted()

    const onProgressEvent = ({ progress }: { progress: number }) =>
      onProgress?.(Math.min(Math.max(progress, 0), 1))
    const onLogEvent = ({ message }: { message: string }) => onLog?.(message)
    this.ffmpeg.on('progress', onProgressEvent)
    this.ffmpeg.on('log', onLogEvent)

    try {
      for (const input of inputs) {
        const data = input.data instanceof Uint8Array ? input.data : await fetchFile(input.data)
        await this.ffmpeg.writeFile(input.name, data)
      }

      const exitCode = await this.ffmpeg.exec(args, undefined, { signal })
      if (exitCode !== 0) throw new Error(`ffmpeg exited with code ${exitCode}`)

      const files = []
      for (const name of outputs) {
        const data = await this.ffmpeg.readFile(name)
        if (typeof data === 'string') throw new Error(`Unexpected text output for ${name}`)
        files.push({ name, data })
      }
      return { files }
    } finally {
      this.ffmpeg.off('progress', onProgressEvent)
      this.ffmpeg.off('log', onLogEvent)
      for (const name of [...inputs.map((i) => i.name), ...outputs]) {
        await this.ffmpeg.deleteFile(name).catch(() => undefined)
      }
    }
  }

  /** Lists files in an FS directory, for tools with a variable number of outputs. */
  async list(dir = '/'): Promise<string[]> {
    await this.load()
    const nodes = await this.ffmpeg.listDir(dir)
    return nodes.filter((n) => !n.isDir).map((n) => n.name)
  }
}

export const ffmpegEngine = new FFmpegEngine()
