import {
  ArrowRight,
  CircleAlert,
  CircleCheck,
  Download,
  Image as ImageIcon,
  LoaderCircle,
  X,
} from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { type ConvertOptions, extensionFor, fitSize, formats } from './formats'
import { isCurrent, type Job } from './useConvertQueue'

interface Props {
  job: Job
  options: ConvertOptions
  busy: boolean
  onDownload: () => void
  onRemove: () => void
}

/** Transparency checkerboard behind thumbnails and previews. */
const checkerboard =
  'bg-[conic-gradient(#e4e4e7_25%,#fff_0_50%,#e4e4e7_0_75%,#fff_0)] bg-[length:12px_12px] dark:bg-[conic-gradient(#27272a_25%,#3f3f46_0_50%,#27272a_0_75%,#3f3f46_0)]'

export function FileRow({ job, options, busy, onDownload, onRemove }: Props) {
  const [previewing, setPreviewing] = useState(false)
  /** The result URL the browser failed to show (HEIC outside Safari). */
  const [unviewable, setUnviewable] = useState<string>()
  const current = isCurrent(job, options)
  const converting = job.status === 'converting'
  const info = job.info
  const target = info ? fitSize(info.width, info.height, options.maxSize) : undefined
  const resized = info && target && target.width !== info.width
  const canPreview = current
  const change = current && job.result ? job.result.blob.size / job.file.size - 1 : undefined
  const flattens = info?.alpha && !formats[options.format].alpha
  /** Neutral backdrop, or a checkerboard where there is transparency to show. */
  const backdrop = (transparent: boolean | undefined) =>
    transparent ? checkerboard : 'bg-zinc-900/5 dark:bg-black/30'
  const resultTransparent = info?.alpha && job.result && formats[job.result.options.format].alpha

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
          title={canPreview ? 'Preview the converted image' : undefined}
          className={cn(
            'group relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl sm:size-20',
            job.thumbUrl
              ? backdrop(info?.alpha)
              : 'bg-gradient-to-br from-violet-500/20 to-fuchsia-500/20',
          )}
        >
          {job.thumbUrl ? (
            <img src={job.thumbUrl} alt="" className="absolute inset-0 size-full object-contain" />
          ) : job.status === 'reading' ? (
            <LoaderCircle className="size-5 animate-spin text-purple-500" aria-hidden="true" />
          ) : (
            <ImageIcon className="size-6 text-purple-500/70" aria-hidden="true" />
          )}
          {canPreview && (
            <span className="absolute inset-0 grid place-items-center bg-black/30 text-[11px] font-semibold text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100">
              {previewing ? 'Hide' : 'Preview'}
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
              <span className="text-gradient">.{extensionFor(options)}</span>
            </span>
            {current && job.result && (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <CircleCheck className="size-3.5" aria-hidden="true" />
                {formatBytes(job.result.blob.size)}
                {change !== undefined && (
                  <span
                    className={cn(
                      'tabular-nums',
                      change > 0 && 'text-amber-600 dark:text-amber-300',
                    )}
                  >
                    ({change > 0 ? '+' : '−'}
                    {Math.abs(Math.round(change * 100))}%)
                  </span>
                )}
              </span>
            )}
            {job.status === 'done' && !current && (
              <span className="text-amber-600 dark:text-amber-300">· settings changed</span>
            )}
          </p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
            {job.status === 'reading' && <span>Reading image…</span>}
            {info && target && (
              <span className="tabular-nums">
                {info.width}×{info.height}
                {resized && ` → ${target.width}×${target.height}`}
              </span>
            )}
            {info?.alpha && (
              <span
                className={cn(
                  'rounded-full px-1.5 py-px font-medium',
                  flattens
                    ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
                )}
                title={
                  flattens
                    ? `${formats[options.format].label} has no transparency: transparent areas get the background color`
                    : 'Transparency is kept'
                }
              >
                {flattens ? 'Transparency filled' : 'Transparent'}
              </span>
            )}
            {info?.animated && (
              <span
                className="rounded-full bg-amber-500/10 px-1.5 py-px font-medium text-amber-700 dark:text-amber-300"
                title="Animated images are converted as a still of their first frame"
              >
                Animated: first frame only
              </span>
            )}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-1.5" aria-live="polite">
          {converting && (
            <span className="mr-1 flex items-center gap-1.5 text-sm font-semibold text-purple-600 tabular-nums dark:text-purple-300">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              {job.progress > 0 && `${Math.round(job.progress * 100)}%`}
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
        <div
          className={cn(
            'mt-3 grid place-items-center overflow-hidden rounded-xl',
            backdrop(resultTransparent),
          )}
        >
          {unviewable === job.result.url ? (
            <p className="bg-white/80 px-4 py-6 text-center text-sm text-zinc-600 dark:bg-zinc-900/80 dark:text-zinc-300">
              This browser cannot show {formats[job.result.options.format].label} files. Download it
              to open it in Photos or Preview.
            </p>
          ) : (
            <img
              src={job.result.url}
              alt={`Converted ${job.file.name}`}
              onError={() => setUnviewable(job.result?.url)}
              className="max-h-96 w-auto object-contain"
            />
          )}
        </div>
      )}

      {job.status === 'error' && (
        <p className="mt-2 flex items-start gap-1.5 text-sm text-red-600 dark:text-red-400">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {job.error}
        </p>
      )}

      {(converting || current) && (
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1 bg-purple-500/10">
          <span
            className={cn(
              'block h-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 transition-[width] duration-300',
              current && 'opacity-70',
              converting && job.progress === 0 && 'w-1/3 animate-pulse',
            )}
            style={
              converting && job.progress === 0
                ? undefined
                : { width: `${(current ? 1 : job.progress) * 100}%` }
            }
          />
        </span>
      )}
    </li>
  )
}
