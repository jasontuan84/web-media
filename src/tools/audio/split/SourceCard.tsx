import { Check, FileAudio, FileVideo, LoaderCircle, RefreshCw } from 'lucide-react'
import { useDropZone } from '@/components/tool/FileDropArea'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { formats } from '../convert/formats'
import { formatTime } from './split'
import type { SplitSource, Stage } from './useSplitSource'

interface Props {
  stage: Stage
  progress: number
  file: File
  source: SplitSource | null
  onReplace: () => void
  /** Files dropped on the card replace the source. */
  onDropFiles: (files: File[]) => void
  /** No drop while a job runs on the current file. */
  dropDisabled?: boolean
}

const steps: { stage: Stage; label: string; videoOnly?: boolean }[] = [
  { stage: 'reading', label: 'Reading file' },
  { stage: 'extracting', label: 'Extracting audio from video', videoOnly: true },
  { stage: 'analyzing', label: 'Drawing waveform' },
]
const order: Stage[] = ['reading', 'extracting', 'analyzing', 'ready']

export function SourceCard({
  stage,
  progress,
  file,
  source,
  onReplace,
  onDropFiles,
  dropDisabled,
}: Props) {
  const drop = useDropZone(onDropFiles, { disabled: dropDisabled })
  const isVideo = source ? source.kind === 'video' : file.type.startsWith('video/')
  const Icon = isVideo ? FileVideo : FileAudio
  const current = order.indexOf(stage)

  return (
    <div
      {...drop.props}
      className={cn(
        'glass relative flex flex-wrap items-center gap-4 rounded-3xl p-4 transition-all sm:p-5',
        drop.over
          ? 'scale-[1.01] shadow-xl shadow-purple-500/30 outline-2 outline-offset-2 outline-purple-500'
          : drop.armed && 'outline-2 outline-offset-2 outline-purple-400/80 outline-dashed',
      )}
    >
      <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-500 text-white shadow-lg shadow-purple-500/30">
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-lg font-semibold" title={file.name}>
          {file.name}
        </p>
        {source ? (
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
            <span>{formatBytes(file.size)}</span>
            <span>· {formatTime(source.duration, { ms: false })}</span>
            {source.probe.audio?.sampleRate && (
              <span>· {(source.probe.audio.sampleRate / 1000).toFixed(1)} kHz</span>
            )}
            {source.probe.audio?.channels && <span>· {source.probe.audio.channels}</span>}
            {source.kind === 'video' && source.extracted ? (
              <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-xs font-medium text-purple-700 dark:text-purple-200">
                Audio extracted: {formats[source.format].label}
                {source.extracted.copied ? ' (original quality)' : ' (lossless)'}
              </span>
            ) : (
              <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-xs font-medium text-purple-700 dark:text-purple-200">
                {formats[source.format].label}
                {source.extracted && ' (converted to edit)'}
              </span>
            )}
          </p>
        ) : (
          <ol className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-live="polite">
            {steps
              .filter((s) => !s.videoOnly || isVideo || stage === 'extracting')
              .map((s) => {
                const index = order.indexOf(s.stage)
                const done = current > index
                const active = current === index
                return (
                  <li
                    key={s.stage}
                    className={cn(
                      'flex items-center gap-1.5',
                      done && 'text-emerald-600 dark:text-emerald-400',
                      active && 'font-medium text-purple-700 dark:text-purple-200',
                      !done && !active && 'text-zinc-400',
                    )}
                  >
                    {done ? (
                      <Check className="size-3.5" aria-hidden="true" />
                    ) : active ? (
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                    )}
                    {s.label}
                    {active && s.stage === 'extracting' && progress > 0 && (
                      <span className="tabular-nums">{Math.round(progress * 100)}%</span>
                    )}
                  </li>
                )
              })}
          </ol>
        )}
      </div>
      <button
        type="button"
        onClick={onReplace}
        className="glass inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-sm font-medium transition hover:bg-white/90 dark:hover:bg-white/10"
      >
        <RefreshCw className="size-4" aria-hidden="true" />
        {drop.over ? 'Release to replace' : drop.armed ? 'Drop here to replace' : 'Replace'}
      </button>
    </div>
  )
}
