import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Download,
  LoaderCircle,
  Pause,
  Play,
  X,
} from 'lucide-react'
import { Waveform } from '@/components/media/Waveform'
import { AddToEditorButton } from '@/components/tool/AddToEditorButton'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { player, usePlayerState } from '@/lib/player'
import { type ConvertOptions, estimateOutputBytes, formats } from './formats'
import { isCurrent, type Job } from './useConvertQueue'

interface Props {
  job: Job
  options: ConvertOptions
  busy: boolean
  onDownload: () => void
  /** The converted file, to open in the editor. */
  result?: { blob: Blob; name: string }
  onRemove: () => void
}

const badgeColors: Record<string, string> = {
  mp3: 'from-violet-500 to-purple-600',
  m4a: 'from-fuchsia-500 to-pink-500',
  wav: 'from-indigo-500 to-violet-500',
  flac: 'from-purple-500 to-fuchsia-600',
}

export function FileRow({ job, options, busy, onDownload, result, onRemove }: Props) {
  const playerState = usePlayerState()
  const active = playerState.id === job.id
  const playing = active && playerState.playing
  const current = isCurrent(job, options)
  const converting = job.status === 'converting'
  const estimate = job.duration ? estimateOutputBytes(job.duration, options) : undefined

  return (
    <li
      className={cn(
        'glass relative overflow-hidden rounded-2xl p-3 transition-shadow sm:p-4',
        (playing || converting) && 'shadow-lg shadow-purple-500/25',
      )}
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => player.toggle(job.id, job.sourceUrl)}
          className={cn(
            'relative grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white shadow-lg transition-transform hover:scale-105 active:scale-95',
            badgeColors[job.source],
            playing && 'shadow-purple-500/50',
          )}
        >
          {playing && (
            <span
              className="absolute inset-0 animate-ping rounded-full bg-purple-500/30"
              aria-hidden="true"
            />
          )}
          {playing ? (
            <Pause className="relative size-5 fill-current" aria-hidden="true" />
          ) : (
            <Play className="relative size-5 translate-x-0.5 fill-current" aria-hidden="true" />
          )}
          <span className="sr-only">
            {playing ? 'Pause' : 'Play'} {job.file.name}
          </span>
        </button>

        <div className="min-w-0 flex-1">
          <p className="truncate font-medium" title={job.file.name}>
            {job.file.name}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-zinc-500 dark:text-zinc-400">
            <span className="rounded bg-purple-500/10 px-1.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
              {formats[job.source].label}
            </span>
            <span>{formatBytes(job.file.size)}</span>
            <ArrowRight className="size-3" aria-hidden="true" />
            <span className="text-[11px] font-semibold">
              <span className="text-gradient">{formats[options.format].label}</span>
            </span>
            {current && job.result ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CircleCheck className="size-3.5" aria-hidden="true" />
                {formatBytes(job.result.blob.size)}
              </span>
            ) : (
              estimate !== undefined && <span>≈ {formatBytes(estimate)}</span>
            )}
            {job.status === 'done' && !current && (
              <span className="text-amber-600 dark:text-amber-300">· settings changed</span>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5" aria-live="polite">
          {converting && (
            <span className="mr-1 flex items-center gap-1.5 text-sm font-semibold text-purple-600 tabular-nums dark:text-purple-300">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {Math.round(job.progress * 100)}%
            </span>
          )}
          <AddToEditorButton disabled={!result} items={() => (result ? [result] : [])} />
          <button
            type="button"
            onClick={onDownload}
            disabled={!current}
            title={current ? `Download ${job.result?.name}` : 'Available after converting'}
            className={cn(
              'grid size-10 place-items-center rounded-full transition-all',
              current
                ? 'btn-glow'
                : 'cursor-not-allowed border border-zinc-300/70 text-zinc-400 dark:border-white/10 dark:text-zinc-600',
            )}
          >
            <Download className="size-4" aria-hidden="true" />
            <span className="sr-only">
              {current ? `Download ${job.result?.name}` : 'Download, available after converting'}
            </span>
          </button>
          <button
            type="button"
            onClick={onRemove}
            disabled={busy}
            className="grid size-8 place-items-center rounded-full text-zinc-400 transition hover:bg-zinc-500/10 hover:text-zinc-700 disabled:invisible dark:hover:text-zinc-200"
          >
            <X className="size-4" aria-hidden="true" />
            <span className="sr-only">Remove {job.file.name}</span>
          </button>
        </div>
      </div>

      <div className="mt-3 sm:pl-16">
        <Waveform
          peaks={job.peaks}
          duration={job.duration}
          active={active}
          playing={playing}
          label={job.file.name}
          onSeek={(ratio) => player.seek(job.id, job.sourceUrl, ratio, job.duration)}
        />
      </div>

      {job.status === 'error' && (
        <p className="mt-2 flex items-center gap-1.5 text-sm text-red-600 sm:pl-16 dark:text-red-400">
          <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
          {job.error}
        </p>
      )}

      {/* Conversion progress runs along the bottom edge of the row. */}
      {(converting || current) && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-purple-500/10">
          <span
            className={cn(
              'block h-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 transition-[width] duration-300',
              current && 'opacity-70',
            )}
            style={{ width: `${(current ? 1 : job.progress) * 100}%` }}
          />
        </span>
      )}
    </li>
  )
}
