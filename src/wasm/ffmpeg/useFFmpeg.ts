import { useCallback, useState, useSyncExternalStore } from 'react'
import { type InputFile, type RunResult, ffmpegEngine as sharedEngine } from './engine'

/** React binding for an ffmpeg engine (the shared one by default): status, progress and a `run`. */
export function useFFmpeg(ffmpegEngine = sharedEngine) {
  const status = useSyncExternalStore(
    (onChange) => ffmpegEngine.subscribe(onChange),
    () => ffmpegEngine.status,
  )
  const [progress, setProgress] = useState(0)
  const [running, setRunning] = useState(false)

  const run = useCallback(
    async (
      inputs: InputFile[],
      args: string[],
      outputs: string[],
      signal?: AbortSignal,
    ): Promise<RunResult> => {
      setRunning(true)
      setProgress(0)
      try {
        return await ffmpegEngine.run(inputs, args, outputs, { onProgress: setProgress, signal })
      } finally {
        setRunning(false)
      }
    },
    [ffmpegEngine],
  )

  const load = useCallback(() => ffmpegEngine.load(), [ffmpegEngine])

  return { status, progress, running, run, load }
}
