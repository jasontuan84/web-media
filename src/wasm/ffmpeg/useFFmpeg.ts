import { useCallback, useState, useSyncExternalStore } from 'react'
import { ffmpegEngine, type InputFile, type RunResult } from './engine'

/** React binding for the shared ffmpeg engine: status, progress and a `run`. */
export function useFFmpeg() {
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
    [],
  )

  const load = useCallback(() => ffmpegEngine.load(), [])

  return { status, progress, running, run, load }
}
