import {
  Cpu,
  Download,
  HardDriveDownload,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { formatBytes } from '@/lib/format'
import type { ModelInfo, ModelState } from '@/wasm/modelStore'

interface Props {
  model: Pick<ModelInfo, 'name' | 'bytes'>
  state: ModelState
  /** What stays private, e.g. "Your audio never leaves your device." */
  privacy: string
  /** Shown while the model is saved but not loaded yet. */
  cachedNote: string
  /** The non-AI way to go on, e.g. "Skip, use Fast". */
  skipLabel: string
  onInstall: () => void
  onCancel: () => void
  onRemove: () => void
  onSkip: () => void
}

const formatEta = (seconds: number) =>
  seconds >= 60
    ? `${Math.floor(seconds / 60)}m ${Math.round(seconds % 60)}s`
    : `${Math.max(1, Math.round(seconds))}s`

function Bar({ value }: { value?: number }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-purple-500/15">
      {value === undefined ? (
        <div className="animate-indeterminate h-full w-1/3 rounded-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500" />
      ) : (
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 transition-[width]"
          style={{ width: `${Math.max(2, value * 100)}%` }}
        />
      )}
    </div>
  )
}

/** Tells the user about the one-time AI download, shows its progress, and lets them skip it. */
export function ModelCard({
  model,
  state,
  privacy,
  cachedNote,
  skipLabel,
  onInstall,
  onCancel,
  onRemove,
  onSkip,
}: Props) {
  const size = formatBytes(model.bytes)

  if (state.status === 'ready') {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2.5 text-sm">
        {state.backend === 'webgpu' ? (
          <Zap
            className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
        ) : (
          <Cpu
            className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
        )}
        <span className="flex-1 text-emerald-800 dark:text-emerald-200">
          AI ready ·{' '}
          {state.backend === 'webgpu'
            ? 'GPU accelerated'
            : `CPU, ${state.threads} thread${state.threads > 1 ? 's' : ''}`}
        </span>
        <button
          type="button"
          onClick={onRemove}
          title={`Remove the AI model from this browser (frees ${size})`}
          className="grid size-7 place-items-center rounded-full text-zinc-500 transition hover:bg-red-500/10 hover:text-red-600"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          <span className="sr-only">Remove AI model</span>
        </button>
      </div>
    )
  }

  if (state.status === 'cached') {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-purple-500/25 bg-purple-500/10 px-3 py-2.5 text-sm">
        <ShieldCheck
          className="size-4 shrink-0 text-purple-600 dark:text-purple-300"
          aria-hidden="true"
        />
        <span className="flex-1">{cachedNote}</span>
        <button
          type="button"
          onClick={onRemove}
          title={`Remove the AI model from this browser (frees ${size})`}
          className="grid size-7 place-items-center rounded-full text-zinc-500 transition hover:bg-red-500/10 hover:text-red-600"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          <span className="sr-only">Remove AI model</span>
        </button>
      </div>
    )
  }

  const busy =
    state.status === 'downloading' || state.status === 'verifying' || state.status === 'installing'
  const elapsed = state.status === 'downloading' ? (performance.now() - state.startedAt) / 1000 : 0
  const speed = state.status === 'downloading' && elapsed > 0.5 ? state.loaded / elapsed : 0
  const eta = state.status === 'downloading' && speed > 0 ? (state.total - state.loaded) / speed : 0

  return (
    <div className="space-y-3 rounded-2xl border border-purple-500/30 bg-gradient-to-br from-violet-500/10 via-purple-500/5 to-fuchsia-500/10 p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-md shadow-purple-500/30">
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="size-4" aria-hidden="true" />
          )}
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <p className="font-semibold">
            {state.status === 'downloading'
              ? 'Downloading the AI model…'
              : state.status === 'verifying'
                ? 'Checking the download…'
                : state.status === 'installing'
                  ? 'Installing on your device…'
                  : 'One-time AI download'}
          </p>
          <p className="mt-0.5 leading-relaxed text-zinc-600 dark:text-zinc-300">
            {state.status === 'installing'
              ? 'Preparing the engine and testing your GPU. This takes a few seconds.'
              : `${model.name}, ${size}. Saved in this browser and reused offline. ${privacy}`}
          </p>
        </div>
      </div>

      {state.status === 'downloading' && (
        <div className="space-y-1.5" aria-live="polite">
          <Bar value={state.loaded / state.total} />
          <p className="flex justify-between text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
            <span>
              {formatBytes(state.loaded)} of {formatBytes(state.total)}
              {speed > 0 && <> · {formatBytes(speed)}/s</>}
            </span>
            <span>
              {state.source === 'cdn' ? 'from Hugging Face CDN' : 'from this site'}
              {eta > 0 && <> · {formatEta(eta)} left</>}
            </span>
          </p>
        </div>
      )}
      {(state.status === 'verifying' || state.status === 'installing') && <Bar />}

      {state.status === 'error' && (
        <p className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300">
          {state.message}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {state.status === 'downloading' ? (
          <Button size="sm" onClick={onCancel}>
            <X className="size-4" aria-hidden="true" />
            Cancel
          </Button>
        ) : (
          !busy && (
            <Button size="sm" variant="primary" onClick={onInstall}>
              {state.status === 'error' ? (
                <HardDriveDownload className="size-4" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              {state.status === 'error' ? 'Try again' : `Download (${size})`}
            </Button>
          )
        )}
        <Button size="sm" variant="ghost" onClick={onSkip}>
          <Zap className="size-4" aria-hidden="true" />
          {skipLabel}
        </Button>
      </div>
    </div>
  )
}
