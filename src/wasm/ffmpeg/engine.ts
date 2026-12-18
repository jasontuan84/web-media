import wasmURL from '@ffmpeg/core/wasm?url'
// Served from our own origin: no CDN, works offline and under COEP.
import coreURL from '@ffmpeg/core?url'
import mtWasmURL from '@ffmpeg/core-mt/wasm?url'
import mtWorkerURL from '@ffmpeg/core-mt/worker?url&no-inline'
import mtCoreURL from '@ffmpeg/core-mt?url'
import { type FFFSType, FFmpeg } from '@ffmpeg/ffmpeg'
import { fetchFile } from '@ffmpeg/util'

export type EngineStatus = 'idle' | 'loading' | 'ready' | 'error'

export interface RunOptions {
  /** Called with a 0..1 ratio while ffmpeg encodes. */
  onProgress?: (ratio: number) => void
  /** Called for every line ffmpeg writes to its log. */
  onLog?: (message: string) => void
  /** Aborting stops the job at once: the worker is terminated and recreated. */
  signal?: AbortSignal
  /** Resolve instead of throwing when ffmpeg exits non-zero (e.g. probing). */
  allowFailure?: boolean
}

export interface InputFile {
  name: string
  data: File | Blob | Uint8Array | string
  /**
   * Mount the File or Blob read-only (WORKERFS) instead of copying it into
   * memory: large videos are read on demand, so they do not cost their size
   * twice. Arguments equal to `name` are rewritten to the mounted path.
   */
  mount?: boolean
}

export interface RunResult {
  files: { name: string; data: Uint8Array }[]
  exitCode: number
}

/** ffmpeg ran but failed. `log` holds its last lines, for diagnostics. */
export class FFmpegError extends Error {
  readonly exitCode: number
  readonly log: string[]

  constructor(exitCode: number, log: string[]) {
    super(`ffmpeg exited with code ${exitCode}`)
    this.name = 'FFmpegError'
    this.exitCode = exitCode
    this.log = log
  }
}

/**
 * The ffmpeg.wasm instance itself died (e.g. "memory access out of bounds"
 * after many jobs fragment its heap). The engine recreates the worker.
 */
class FFmpegCrash extends Error {
  constructor(cause: unknown) {
    super(`ffmpeg.wasm crashed: ${String(cause)}`)
    this.name = 'FFmpegCrash'
  }
}

const LOG_TAIL = 20

/**
 * Single shared ffmpeg.wasm instance. ffmpeg.wasm already runs inside its own
 * Web Worker, so calls here never block the UI thread.
 *
 * The core (~32 MB) is only downloaded on the first `load()`, i.e. when a user
 * opens a tool that needs it, never on the homepage.
 */
interface CoreURLs {
  coreURL: string
  wasmURL: string
  workerURL?: string
}

class FFmpegEngine {
  private ffmpeg = new FFmpeg()
  private readonly core: CoreURLs

  constructor(core: CoreURLs) {
    this.core = core
  }

  private loading: Promise<void> | undefined
  private queue: Promise<unknown> = Promise.resolve()
  private listeners = new Set<(status: EngineStatus) => void>()
  private nextId = 0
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
        .load(this.core)
        .then(() => this.setStatus('ready'))
        .catch((error: unknown) => {
          this.loading = undefined
          this.setStatus('error')
          throw error
        })
    }
    return this.loading
  }

  /** A file name no other job uses, so jobs never clash in the shared FS. */
  uniqueName(extension: string): string {
    return `job${++this.nextId}.${extension}`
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
    const attempt = () => this.execute(inputs, args, outputs, options)
    // A crash leaves a fresh worker behind; one retry on it is enough.
    const job = this.queue.then(() =>
      attempt().catch((error: unknown) => {
        if (error instanceof FFmpegCrash && !options.signal?.aborted) return attempt()
        throw error
      }),
    )
    this.queue = job.catch(() => undefined)
    return job
  }

  /**
   * ffmpeg.wasm's own abort only rejects the promise and lets the worker keep
   * encoding, so cancelling means terminating the worker. The next job loads a
   * fresh one; the core is in the HTTP cache by then.
   */
  private reset() {
    this.ffmpeg.terminate()
    this.ffmpeg = new FFmpeg()
    this.loading = undefined
    this.setStatus('idle')
  }

  private async execute(
    inputs: InputFile[],
    args: string[],
    outputs: string[],
    { onProgress, onLog, signal, allowFailure }: RunOptions,
  ): Promise<RunResult> {
    signal?.throwIfAborted()
    await this.load()
    signal?.throwIfAborted()

    const ffmpeg = this.ffmpeg
    const tail: string[] = []
    const onProgressEvent = ({ progress }: { progress: number }) =>
      onProgress?.(Math.min(Math.max(progress, 0), 1))
    const onLogEvent = ({ message }: { message: string }) => {
      tail.push(message)
      if (tail.length > LOG_TAIL) tail.shift()
      onLog?.(message)
    }
    const onAbort = () => this.reset()
    ffmpeg.on('progress', onProgressEvent)
    ffmpeg.on('log', onLogEvent)
    signal?.addEventListener('abort', onAbort, { once: true })

    let crashed = false
    const mounts: string[] = []
    const paths = new Map<string, string>()
    try {
      for (const input of inputs) {
        if (input.mount && input.data instanceof Blob) {
          const dir = `/mnt${++this.nextId}`
          await ffmpeg.createDir(dir)
          await ffmpeg.mount(
            'WORKERFS' as FFFSType,
            { blobs: [{ name: input.name, data: input.data }] },
            dir,
          )
          mounts.push(dir)
          paths.set(input.name, `${dir}/${input.name}`)
          continue
        }
        // writeFile transfers (detaches) the buffer it gets, so pass a copy:
        // the caller's bytes stay usable for another run.
        const data =
          input.data instanceof Uint8Array ? input.data.slice() : await fetchFile(input.data)
        await ffmpeg.writeFile(input.name, data)
      }

      const exitCode = await ffmpeg.exec(args.map((arg) => paths.get(arg) ?? arg))
      if (exitCode !== 0 && !allowFailure) throw new FFmpegError(exitCode, tail)

      const files = []
      for (const name of outputs) {
        const data = await ffmpeg.readFile(name)
        if (typeof data === 'string') throw new Error(`Unexpected text output for ${name}`)
        files.push({ name, data })
      }
      return { files, exitCode }
    } catch (error) {
      // A terminated worker rejects with its own error; report the abort instead.
      signal?.throwIfAborted()
      if (error instanceof FFmpegError) throw error
      crashed = true
      if (this.ffmpeg === ffmpeg) this.reset()
      throw new FFmpegCrash(error)
    } finally {
      signal?.removeEventListener('abort', onAbort)
      if (!signal?.aborted && !crashed) {
        ffmpeg.off('progress', onProgressEvent)
        ffmpeg.off('log', onLogEvent)
        for (const name of [...inputs.map((i) => i.name), ...outputs]) {
          if (!paths.has(name)) await ffmpeg.deleteFile(name).catch(() => undefined)
        }
        for (const dir of mounts) {
          await ffmpeg.unmount(dir).catch(() => undefined)
          await ffmpeg.deleteDir(dir).catch(() => undefined)
        }
      }
    }
  }

  /**
   * Runs `ffmpeg -i` on a file and returns everything it logs: the input's
   * duration and streams. The file is mounted, never copied.
   */
  async inspect(file: Blob, extension: string, signal?: AbortSignal): Promise<string[]> {
    const lines: string[] = []
    const name = this.uniqueName(extension)
    await this.run([{ name, data: file, mount: true }], ['-hide_banner', '-i', name], [], {
      allowFailure: true,
      onLog: (line) => lines.push(line),
      signal,
    })
    return lines
  }

  /** Lists files in an FS directory, for tools with a variable number of outputs. */
  async list(dir = '/'): Promise<string[]> {
    await this.load()
    const nodes = await this.ffmpeg.listDir(dir)
    return nodes.filter((n) => !n.isDir).map((n) => n.name)
  }
}

export const ffmpegEngine = new FFmpegEngine({ coreURL, wasmURL })

/**
 * The multi-threaded core, for encoders that cannot run without threads:
 * libx265 hangs in the single-thread build. Needs cross-origin isolation
 * (SharedArrayBuffer). A separate instance, so it only downloads when used.
 */
export const ffmpegThreadedEngine = new FFmpegEngine({
  coreURL: mtCoreURL,
  wasmURL: mtWasmURL,
  workerURL: mtWorkerURL,
})
