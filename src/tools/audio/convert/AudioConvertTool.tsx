import {
  CircleAlert,
  Download,
  FileArchive,
  Plus,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileDropArea, useDropZone } from '@/components/tool/FileDropArea'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'
import { formatBytes } from '@/lib/format'
import { takePendingFiles } from '@/lib/pendingFile'
import { player } from '@/lib/player'
import { zipFiles } from '@/lib/zip'
import { useFFmpeg } from '@/wasm'
import { FileRow } from './FileRow'
import {
  acceptAttribute,
  type ConvertOptions,
  defaultOptions,
  estimateOutputBytes,
  formats,
  isLosslessTarget,
  isLossy,
} from './formats'
import { OutputSettings } from './OutputSettings'
import { finishedFiles, isCurrent, useConvertQueue } from './useConvertQueue'

const OPTIONS_KEY = 'audio-convert:options'

function loadOptions(): ConvertOptions {
  try {
    const saved = JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null')
    return saved ? { ...defaultOptions, ...saved } : defaultOptions
  } catch {
    return defaultOptions
  }
}

export default function AudioConvertTool() {
  const { jobs, running, addFiles, remove, clear, stop, convertAll } = useConvertQueue()
  const [options, setOptionsState] = useState(loadOptions)
  const [rejected, setRejected] = useState<string[]>([])
  const [zipping, setZipping] = useState(false)
  const { status: engineStatus, load } = useFFmpeg()

  const setOptions = (next: ConvertOptions) => {
    setOptionsState(next)
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(next))
  }

  const add = useCallback(
    (files: File[]) => {
      if (files.length === 0) return
      setRejected(addFiles(files))
    },
    [addFiles],
  )

  // Warm up the converter while the user is still picking files.
  useEffect(() => {
    load().catch(() => undefined)
  }, [load])

  // Pick up a file dropped on the homepage.
  useEffect(() => {
    const files = takePendingFiles()
    if (files.length) add(files)
  }, [add])

  const listDrop = useDropZone(add, { disabled: running })

  // Leaving the page stops any preview.
  useEffect(() => () => player.stop(), [])

  const pending = jobs.filter((job) => !isCurrent(job, options))
  const doneCount = jobs.length - pending.length
  const totalSize = jobs.reduce((sum, job) => sum + job.file.size, 0)
  const convertingIndex = jobs.findIndex((job) => job.status === 'converting')
  const finished = useMemo(() => finishedFiles(jobs, options), [jobs, options])

  const estimate = useMemo(() => {
    let sum = 0
    for (const job of pending) {
      const bytes = job.duration ? estimateOutputBytes(job.duration, options) : undefined
      if (bytes === undefined) return undefined
      sum += bytes
    }
    return sum
  }, [pending, options])

  const losslessWarning =
    isLosslessTarget(options) &&
    jobs.some((job) => isLossy(job.source) && job.source !== options.format)

  async function downloadAll() {
    if (finished.length === 1) return downloadBlob(finished[0].blob, finished[0].name)
    setZipping(true)
    try {
      downloadBlob(await zipFiles(finished), `converted-${formats[options.format].extension}.zip`)
    } finally {
      setZipping(false)
    }
  }

  const label = formats[options.format].label

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <section aria-label="Files" className="min-w-0 space-y-4">
        {rejected.length > 0 && (
          <div
            role="alert"
            className="flex items-start gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p className="flex-1">
              Skipped {rejected.length === 1 ? rejected[0] : `${rejected.length} files`}: only MP3,
              M4A, WAV and FLAC are supported.
            </p>
            <button
              type="button"
              onClick={() => setRejected([])}
              className="opacity-70 hover:opacity-100"
            >
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Dismiss</span>
            </button>
          </div>
        )}

        {jobs.length === 0 ? (
          <FileDropArea
            onFiles={add}
            accept={acceptAttribute}
            title="Drop audio files here"
            subtitle={
              <>
                or click to browse. MP3, M4A, WAV and FLAC,
                <br className="sm:hidden" /> as many as you like.
              </>
            }
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-zinc-600 dark:text-zinc-400">
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                  {jobs.length} {jobs.length === 1 ? 'file' : 'files'}
                </span>{' '}
                · {formatBytes(totalSize)}
              </p>
              <div className="flex gap-2">
                <label
                  className={cn(
                    'glass inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-sm font-medium transition hover:bg-white/90 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500 dark:hover:bg-white/10',
                    running && 'pointer-events-none opacity-50',
                  )}
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Add files
                  <input
                    type="file"
                    multiple
                    accept={acceptAttribute}
                    disabled={running}
                    className="sr-only"
                    onChange={(event) => {
                      add([...(event.target.files ?? [])])
                      event.target.value = ''
                    }}
                  />
                </label>
                <Button variant="ghost" size="sm" onClick={clear} disabled={running}>
                  <Trash2 className="size-4" aria-hidden="true" />
                  Clear
                </Button>
              </div>
            </div>

            <div
              {...listDrop.props}
              className={cn(
                'space-y-2.5 rounded-3xl transition-all',
                listDrop.over
                  ? 'bg-purple-500/10 outline-2 outline-offset-4 outline-purple-500'
                  : listDrop.armed &&
                      'outline-2 outline-offset-4 outline-purple-400/80 outline-dashed',
              )}
            >
              <ul className="space-y-2.5">
                {jobs.map((job) => (
                  <FileRow
                    key={job.id}
                    job={job}
                    options={options}
                    busy={running}
                    onDownload={() => {
                      const item = finished.find((f) => f.id === job.id)
                      if (item) downloadBlob(item.blob, item.name)
                    }}
                    result={finished.find((f) => f.id === job.id)}
                    onRemove={() => remove(job.id)}
                  />
                ))}
              </ul>

              <p
                className={cn(
                  'rounded-2xl border-2 border-dashed py-3 text-center text-sm transition',
                  listDrop.over
                    ? 'border-purple-500 font-semibold text-purple-700 dark:text-purple-200'
                    : listDrop.armed
                      ? 'border-purple-400/80 text-purple-700 dark:text-purple-200'
                      : 'border-zinc-300/70 text-zinc-500 dark:border-white/10 dark:text-zinc-400',
                )}
              >
                {listDrop.over
                  ? 'Release to add to the list'
                  : 'Drop more files on this list to add them'}
              </p>
            </div>
          </>
        )}
      </section>

      <aside className="glass space-y-6 rounded-3xl p-5 sm:p-6 lg:sticky lg:top-24">
        <OutputSettings
          options={options}
          onChange={setOptions}
          disabled={running}
          losslessWarning={losslessWarning}
        />

        <div className="space-y-3 border-t border-zinc-200/70 pt-5 dark:border-white/10">
          {jobs.length > 0 && !running && pending.length > 0 && estimate !== undefined && (
            <p className="flex justify-between text-sm text-zinc-500 dark:text-zinc-400">
              <span>Estimated output</span>
              <span className="font-medium text-zinc-900 tabular-nums dark:text-zinc-100">
                ≈ {formatBytes(estimate)}
              </span>
            </p>
          )}

          {running ? (
            <div className="flex gap-2">
              <Button variant="primary" size="lg" className="flex-1" disabled>
                Converting {Math.max(convertingIndex + 1, doneCount + 1)} of {jobs.length}…
              </Button>
              <Button size="lg" onClick={stop} className="px-4">
                <Square className="size-4 fill-current" aria-hidden="true" />
                <span className="sr-only">Stop</span>
              </Button>
            </div>
          ) : (
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              disabled={pending.length === 0}
              onClick={() => convertAll(options)}
            >
              {jobs.length === 0
                ? 'Add files to start'
                : pending.length === 0
                  ? 'All files converted'
                  : `Convert ${pending.length} ${pending.length === 1 ? 'file' : 'files'} to ${label}`}
            </Button>
          )}

          {jobs.length > 0 && (
            <Button
              size="lg"
              className="w-full"
              onClick={downloadAll}
              disabled={finished.length === 0 || running || zipping}
              title={finished.length === 0 ? 'Available after converting' : undefined}
            >
              {finished.length > 1 ? (
                <FileArchive className="size-5" aria-hidden="true" />
              ) : (
                <Download className="size-5" aria-hidden="true" />
              )}
              {zipping
                ? 'Zipping…'
                : finished.length > 1
                  ? `Download all ${finished.length} (.zip)`
                  : 'Download'}
            </Button>
          )}

          <p className="flex items-center justify-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span
              className={cn(
                'size-1.5 rounded-full',
                engineStatus === 'ready' && 'bg-emerald-500',
                engineStatus === 'loading' && 'animate-pulse bg-amber-400',
                engineStatus === 'error' && 'bg-red-500',
                engineStatus === 'idle' && 'bg-zinc-400',
              )}
              aria-hidden="true"
            />
            {engineStatus === 'loading' ? (
              'Preparing converter (one-time download)…'
            ) : engineStatus === 'error' ? (
              'Converter failed to load. Check your connection.'
            ) : (
              <>
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                Converts on this device. Nothing is uploaded.
              </>
            )}
          </p>
        </div>
      </aside>
    </div>
  )
}
