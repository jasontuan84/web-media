import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Download,
  Film,
  LoaderCircle,
  Play,
  RefreshCw,
  X,
  Zap,
} from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { formatBytes, formatDuration } from '@/lib/format'
import { type ConvertOptions, formats, isRemux, planStreams } from './formats'
import { isCurrent, type Job } from './useConvertQueue'

interface Props {
  job: Job
  options: ConvertOptions
  busy: boolean
  onDownload: () => void
  onRemove: () => void
}

/** Results a browser plays on its own, so they get a preview. */
function playable(job: Job): boolean {
  const result = job.result
  if (!result) return false
  const { format, movCodec } = result.options
  if (format === 'mp4' || format === 'webm') return true
  // H.264 in MOV plays in every browser; ProRes does not.
  return format === 'mov' && movCodec === 'h264'
}

export function FileRow({ job, options, busy, onDownload, onRemove }: Props) {
  const [previewing, setPreviewing] = useState(false)
  const current = isCurrent(job, options)
  const converting = job.status === 'converting'
  const reading = job.status === 'reading'
  const video = job.probe?.video
  const plan = job.probe?.video ? planStreams(job.probe, options) : undefined
  const fast = plan && isRemux(plan)
  const canPreview = current && playable(job)

  return (
    <li
      className={cn(
        'glass relative overflow-hidden rounded-2xl p-3 transition-shadow sm:p-4',
        converting && 'shadow-lg shadow-purple-500/25',
      )}
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          disabled={!canPreview}
          onClick={() => setPreviewing((open) => !open)}
          title={canPreview ? 'Preview the converted video' : undefined}
          className="group relative grid aspect-video w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20 sm:w-28"
        >
          {job.thumbUrl ? (
            <img src={job.thumbUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : job.thumbUrl === undefined ? (
            <LoaderCircle className="size-5 animate-spin text-purple-500" aria-hidden="true" />
          ) : (
            <Film className="size-6 text-purple-500/70" aria-hidden="true" />
          )}
          {job.probe?.duration !== undefined && (
            <span className="absolute right-1 bottom-1 rounded bg-black/60 px-1 text-[10px] font-medium text-white tabular-nums">
              {formatDuration(job.probe.duration)}
            </span>
          )}
          {canPreview && (
            <span className="absolute inset-0 grid place-items-center bg-black/30 opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
              <Play className="size-6 translate-x-0.5 fill-white text-white" aria-hidden="true" />
            </span>
          )}
          <span className="sr-only">
            {canPreview ? `Preview ${job.result?.name}` : job.file.name}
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
              fast && <span>≈ {formatBytes(job.file.size)}</span>
            )}
            {job.status === 'done' && !current && (
              <span className="text-amber-600 dark:text-amber-300">· settings changed</span>
            )}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            {reading && <span>Reading video…</span>}
            {video && (
              <span className="tabular-nums">
                {video.codec.toUpperCase()}
                {video.width && video.height ? ` · ${video.width}×${video.height}` : ''}
                {job.probe?.audio ? ` · ${job.probe.audio.codec.toUpperCase()}` : ' · no audio'}
              </span>
            )}
            {plan && job.status !== 'error' && (
              <span
                className={cn(
                  'inline-flex items-center gap-1 rounded-full px-1.5 py-px font-medium',
                  fast
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
                )}
                title={
                  fast
                    ? 'The streams are copied as they are: quick and lossless'
                    : plan.video === 'copy'
                      ? 'The video is copied as it is; only the audio is re-encoded'
                      : 'The video is decoded and encoded again'
                }
              >
                {fast ? (
                  <Zap className="size-3" aria-hidden="true" />
                ) : (
                  <RefreshCw className="size-3" aria-hidden="true" />
                )}
                {fast ? 'Fast copy' : plan.video === 'copy' ? 'Audio re-encode' : 'Re-encode'}
              </span>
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

      {previewing && canPreview && job.result && (
        // biome-ignore lint/a11y/useMediaCaption: user video, no captions to offer
        <video
          src={job.result.url}
          controls
          autoPlay
          className="mt-3 max-h-80 w-full rounded-xl bg-black"
        />
      )}

      {job.status === 'error' && (
        <p className="mt-2 flex items-start gap-1.5 text-sm text-red-600 dark:text-red-400">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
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
