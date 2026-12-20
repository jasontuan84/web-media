import { LoaderCircle, Mic, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ModelCard } from '@/components/ModelCard'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Segmented } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import {
  installWhisper,
  removeWhisper,
  type WhisperSize,
  whisperModels,
} from '@/wasm/whisper/client'
import type { Segment } from '@/wasm/whisper/core'
import { formatTime } from '../../audio/split/split'
import type { captionLengths } from './captions'
import { textPresets } from './text'

export interface AutoCaptionOptions {
  size: WhisperSize
  /** ISO code, or undefined to detect. */
  language?: string
  source: 'timeline' | 'clip'
  length: keyof typeof captionLengths
  preset: string
}

export interface CaptionRun {
  onStage: (stage: 'audio' | 'model' | 'listening') => void
  onProgress: (done: number, total: number) => void
  onSegments: (segments: Segment[]) => void
}

interface Props {
  /** The selected clip with sound, if any, for "Selected clip". */
  clipName: string | null
  /** Starts a run; resolves with how many captions were added. */
  run: (
    options: AutoCaptionOptions,
    handlers: CaptionRun,
  ) => { done: Promise<number>; stop: () => void }
  onClose: () => void
  onDone: (added: number) => void
  /** Falls back to importing a subtitle file. */
  onImport: () => void
}

const LANGUAGES: [string, string][] = [
  ['', 'Detect automatically'],
  ['vi', 'Tiếng Việt'],
  ['en', 'English'],
  ['zh', '中文'],
  ['ja', '日本語'],
  ['ko', '한국어'],
  ['th', 'ไทย'],
  ['id', 'Bahasa Indonesia'],
  ['fr', 'Français'],
  ['es', 'Español'],
  ['de', 'Deutsch'],
]

const captionPresets = textPresets.filter((p) => p.group === 'Captions')

/**
 * Captions from speech, on this device: Whisper listens to the video's
 * sound and writes timed captions onto a new channel. The model downloads
 * only after the user asks for it.
 */
export function AutoCaptionsDialog({ clipName, run, onClose, onDone, onImport }: Props) {
  const [options, setOptions] = useState<AutoCaptionOptions>({
    size: 'small',
    language: 'vi',
    source: 'timeline',
    length: 'normal',
    preset: 'caption-box',
  })
  const set = (patch: Partial<AutoCaptionOptions>) => setOptions((o) => ({ ...o, ...patch }))
  useEffect(() => {
    void whisperModels.base.check()
    void whisperModels.small.check()
  }, [])
  const model = whisperModels[options.size]
  const state = model.useState()
  const [job, setJob] = useState<{
    stage: 'audio' | 'model' | 'listening'
    done: number
    total: number
    lines: Segment[]
    stop: () => void
  } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const ready = state.status === 'ready' || state.status === 'cached'
  const busy =
    state.status === 'downloading' || state.status === 'verifying' || state.status === 'installing'

  function start() {
    setError(null)
    const handle = run(options, {
      onStage: (stage) => setJob((j) => (j ? { ...j, stage } : j)),
      onProgress: (done, total) => setJob((j) => (j ? { ...j, done, total } : j)),
      onSegments: (segments) => setJob((j) => (j ? { ...j, lines: [...j.lines, ...segments] } : j)),
    })
    setJob({ stage: 'audio', done: 0, total: 0, lines: [], stop: handle.stop })
    handle.done.then(
      (added) => {
        setJob(null)
        onDone(added)
      },
      (e: Error) => {
        setJob(null)
        if (e.name !== 'AbortError') setError(e.message)
      },
    )
  }

  const sizeOf = (s: WhisperSize) => formatBytes(whisperModels[s].info.bytes)

  return (
    <Modal
      title="Auto captions"
      subtitle="Speech to captions with AI, on your device. Your video is never uploaded."
      onClose={() => {
        job?.stop()
        onClose()
      }}
      className="w-[min(560px,94vw)]"
      footer={
        job ? (
          <Button variant="ghost" onClick={job.stop}>
            <Square className="size-4" aria-hidden="true" />
            Stop
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button variant="primary" disabled={!ready || busy} onClick={start}>
              <Mic className="size-4" aria-hidden="true" />
              Generate captions
            </Button>
          </>
        )
      }
    >
      {job ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <LoaderCircle className="size-4 animate-spin text-purple-500" aria-hidden="true" />
              {job.stage === 'audio'
                ? 'Preparing the sound…'
                : job.stage === 'model'
                  ? 'Loading the AI model…'
                  : job.total
                    ? `Listening · ${formatTime(job.done)} of ${formatTime(job.total)}`
                    : 'Listening…'}
            </p>
            <div className="h-2 overflow-hidden rounded-full bg-purple-500/15">
              <div
                className={cn(
                  'h-full rounded-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 transition-[width]',
                  job.stage !== 'listening' && 'animate-indeterminate w-1/3',
                )}
                style={
                  job.stage === 'listening' && job.total
                    ? { width: `${Math.max(2, (job.done / job.total) * 100)}%` }
                    : undefined
                }
              />
            </div>
          </div>
          <ol className="max-h-56 space-y-1 overflow-y-auto rounded-xl bg-zinc-900/5 p-3 text-sm dark:bg-white/5">
            {job.lines.length === 0 && (
              <li className="text-zinc-500 dark:text-zinc-400">
                The words appear here as they are heard.
              </li>
            )}
            {job.lines.map((l) => (
              <li key={`${l.start}-${l.text}`} className="flex gap-2">
                <span className="w-12 shrink-0 font-mono text-xs text-zinc-500 tabular-nums">
                  {formatTime(l.start)}
                </span>
                <span>{l.text}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div className="space-y-5">
          <Segmented<WhisperSize>
            label="AI model"
            size="card"
            columns={2}
            value={options.size}
            onChange={(size) => set({ size })}
            options={[
              {
                value: 'small',
                label: 'Accurate',
                hint: `Best for Vietnamese · ${sizeOf('small')}`,
              },
              { value: 'base', label: 'Fast', hint: `Lighter · ${sizeOf('base')}` },
            ]}
          />
          {!ready && (
            <ModelCard
              model={model.info}
              state={state}
              privacy="The sound is analysed on your device; your video is never uploaded."
              cachedNote="AI model saved on this device. It loads when you generate."
              skipLabel="Import a subtitle file instead"
              onInstall={() => {
                void installWhisper(options.size).catch(() => {})
              }}
              onCancel={model.cancel}
              onRemove={() => void removeWhisper(options.size)}
              onSkip={() => {
                onClose()
                onImport()
              }}
            />
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                Spoken language
              </span>
              <select
                value={options.language ?? ''}
                onChange={(e) => set({ language: e.target.value || undefined })}
                className="w-full rounded-xl border border-zinc-200 bg-white/70 px-3 py-2 text-sm dark:border-white/10 dark:bg-white/[0.06]"
              >
                {LANGUAGES.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <Segmented<'timeline' | 'clip'>
              label="Listen to"
              columns={2}
              value={clipName ? options.source : 'timeline'}
              onChange={(source) => set({ source })}
              options={[
                { value: 'timeline', label: 'Whole video' },
                { value: 'clip', label: clipName ? 'Selected clip' : 'No clip selected' },
              ]}
              disabled={!clipName}
            />
          </div>
          <Segmented<keyof typeof captionLengths>
            label="Caption length"
            size="card"
            columns={2}
            value={options.length}
            onChange={(length) => set({ length })}
            options={[
              { value: 'short', label: 'Short', hint: 'A few words, social style' },
              { value: 'normal', label: 'Normal', hint: 'Up to two lines, subtitle style' },
            ]}
          />
          <fieldset>
            <legend className="mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
              Style
            </legend>
            <div className="flex flex-wrap gap-2">
              {captionPresets.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={options.preset === p.id}
                  onClick={() => set({ preset: p.id })}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                    options.preset === p.id
                      ? 'border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-200'
                      : 'border-zinc-200 hover:border-purple-300 dark:border-white/10',
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </fieldset>
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  )
}
