import {
  Ban,
  Check,
  Cpu,
  Layers,
  LoaderCircle,
  Pipette,
  Plus,
  RotateCcw,
  ScanFace,
  Wand2,
  Zap,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ModelCard } from '@/components/ModelCard'
import { Segmented } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import type { ModelInfo, ModelState } from '@/wasm/modelStore'
import {
  type BackgroundRemoval,
  BLUE,
  type ChromaKey,
  defaultAi,
  defaultChroma,
  GREEN,
  type RemovalMode,
} from './background'
import { Section, Slider } from './controls'
import type { MaskProgress } from './matting'
import type { VClip } from './project'
import type { InspectView } from './render/compositor'

export interface RemoveBgControls {
  model: Pick<ModelInfo, 'name' | 'bytes'>
  modelState: ModelState
  /** Loads the AI model (downloading it the first time). */
  onInstall: () => Promise<void>
  onCancelDownload: () => void
  onRemoveModel: () => void
  /** Masks made so far for this clip, and the last analysis error. */
  progress: MaskProgress | null
  error: string | null
  view: InspectView
  onView: (view: InspectView) => void
  checker: boolean
  onChecker: (on: boolean) => void
  picking: boolean
  onPicking: (on: boolean) => void
  /** Finds the screen color in the clip's picture; null when there is none. */
  onAuto: () => Promise<string | null>
  /** Copies this clip's settings to every clip of the same media. */
  onApplyToMedia: () => void
  /** Other clips of the same media, for the "apply to all" button. */
  siblings: number
  /** Nothing is drawn under this clip, so removed areas show the project background. */
  nothingBelow: boolean
  onAddBackground: () => void
}

interface Props extends RemoveBgControls {
  clip: VClip
  onChange: (removal: BackgroundRemoval, live: boolean) => void
}

const methods: { id: RemovalMode; label: string; hint: string; icon: typeof Ban }[] = [
  { id: 'off', label: 'Off', hint: 'Keep it all', icon: Ban },
  { id: 'chroma', label: 'Green screen', hint: 'Instant', icon: Layers },
  { id: 'ai', label: 'AI', hint: 'Any background', icon: ScanFace },
]

const percent = (v: number) => `${Math.round(v * 100)}%`

/**
 * Background removal of the selected picture: a green/blue screen key
 * (instant, in the shader) or AI person cutout (needs the one-time model
 * download, which is asked for here and never started without a click).
 */
export function RemoveBgPanel(props: Props) {
  const { clip, onChange, modelState } = props
  const removal = clip.background
  const ready = modelState.status === 'ready'
  // AI chosen but not usable yet: the clip keeps its current setting until the model is loaded.
  const [wantsAi, setWantsAi] = useState(false)
  const shown: RemovalMode = wantsAi ? 'ai' : removal.mode
  const [autoNote, setAutoNote] = useState<string | null>(null)
  const [autoBusy, setAutoBusy] = useState(false)

  // Always build on the latest settings: Auto detect answers after a moment,
  // and must not undo what changed meanwhile.
  const latest = useRef(removal)
  latest.current = removal
  const set = (patch: Partial<BackgroundRemoval>, live = false) => {
    latest.current = { ...latest.current, ...patch }
    onChange(latest.current, live)
  }
  const setKey = (patch: Partial<ChromaKey>, live = false) =>
    set({ chroma: { ...latest.current.chroma, ...patch } }, live)

  async function auto(first = false) {
    setAutoBusy(true)
    setAutoNote(null)
    try {
      const color = await props.onAuto()
      if (color) {
        setKey({ color })
        if (!first) setAutoNote(`Screen color found: ${color.toUpperCase()}`)
      } else if (!first) {
        setAutoNote('No green or blue screen at the edges. Use the eyedropper.')
      }
    } finally {
      setAutoBusy(false)
    }
  }

  async function loadAi() {
    // Once loaded, the effect below turns AI on; on failure the card shows why.
    await props.onInstall().catch(() => undefined)
  }

  function choose(mode: RemovalMode) {
    props.onPicking(false)
    if (mode !== 'ai') {
      setWantsAi(false)
      if (mode !== removal.mode) {
        set({ mode })
        // First time on: find the screen so one click is usually enough.
        if (mode === 'chroma' && removal.chroma.color === defaultChroma.color) void auto(true)
      }
      return
    }
    if (ready) {
      setWantsAi(false)
      set({ mode: 'ai' })
    } else {
      setWantsAi(true)
      // Already on this device: loading needs no download, so no need to ask.
      if (modelState.status === 'cached') void loadAi()
    }
  }

  // The model finished loading while AI was waiting (e.g. download done).
  useEffect(() => {
    if (wantsAi && ready) {
      setWantsAi(false)
      onChange({ ...removal, mode: 'ai' }, false)
    }
  }, [wantsAi, ready, removal, onChange])

  return (
    <>
      <Section title="Method">
        <fieldset className="grid min-w-0 grid-cols-3 gap-2">
          <legend className="sr-only">Background removal</legend>
          {methods.map((m) => {
            const on = shown === m.id
            return (
              <label
                key={m.id}
                className={cn(
                  'relative flex cursor-pointer flex-col items-center gap-1 rounded-xl border px-1.5 py-2.5 text-center transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                  on
                    ? 'border-glow border-2 shadow-lg shadow-purple-500/20'
                    : 'border-zinc-200/80 bg-white/50 hover:border-purple-300 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-purple-400/40',
                )}
              >
                <input
                  type="radio"
                  name={`removal-${clip.id}`}
                  checked={on}
                  onChange={() => choose(m.id)}
                  className="sr-only"
                />
                <m.icon
                  className={cn('size-4', on ? 'text-purple-500' : 'text-zinc-500')}
                  aria-hidden="true"
                />
                <span className={cn('text-xs font-semibold', on && 'text-gradient')}>
                  {m.label}
                </span>
                <span className="text-[10px] leading-tight text-zinc-500 dark:text-zinc-400">
                  {m.hint}
                </span>
                {m.id === 'ai' && !ready && (
                  <span className="absolute -top-1.5 -right-1.5 rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 px-1.5 py-px text-[9px] font-bold text-white shadow">
                    {modelState.status === 'cached' ? 'SAVED' : 'DOWNLOAD'}
                  </span>
                )}
              </label>
            )
          })}
        </fieldset>
      </Section>

      {shown === 'ai' && !ready && (
        <ModelCard
          model={props.model}
          state={modelState}
          privacy="Frames are analysed on your device; your video is never uploaded."
          cachedNote="AI model saved on this device. Loading it…"
          skipLabel="Use green screen instead"
          onInstall={() => void loadAi()}
          onCancel={props.onCancelDownload}
          onRemove={props.onRemoveModel}
          onSkip={() => choose('chroma')}
        />
      )}

      {shown === 'chroma' && (
        <>
          <Section
            title="Screen color"
            action={
              <button
                type="button"
                onClick={() => set({ chroma: { ...defaultChroma, color: removal.chroma.color } })}
                className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-zinc-900/5 dark:hover:bg-white/5"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Reset
              </button>
            }
          >
            <div className="flex items-center gap-2">
              <label
                className="relative size-9 shrink-0 cursor-pointer overflow-hidden rounded-xl shadow-inner ring-1 ring-black/10 dark:ring-white/15"
                style={{ background: removal.chroma.color }}
                title="Choose a color"
              >
                <input
                  type="color"
                  value={removal.chroma.color}
                  onChange={(e) => setKey({ color: e.target.value }, true)}
                  onBlur={(e) => setKey({ color: e.target.value })}
                  className="absolute inset-0 cursor-pointer opacity-0"
                  aria-label="Screen color"
                />
              </label>
              <span className="min-w-0 flex-1 font-mono text-xs text-zinc-600 dark:text-zinc-300">
                {removal.chroma.color.toUpperCase()}
              </span>
              {(
                [
                  ['Green', GREEN],
                  ['Blue', BLUE],
                ] as const
              ).map(([label, color]) => (
                <button
                  key={label}
                  type="button"
                  title={`${label} screen`}
                  onClick={() => setKey({ color })}
                  className={cn(
                    'flex items-center gap-1 rounded-lg border px-1.5 py-1 text-[11px] font-medium transition',
                    removal.chroma.color === color
                      ? 'border-purple-400 bg-purple-500/10'
                      : 'border-zinc-200 hover:border-purple-300 dark:border-white/10',
                  )}
                >
                  <span className="size-2.5 rounded-full" style={{ background: color }} />
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                aria-pressed={props.picking}
                onClick={() => props.onPicking(!props.picking)}
                className={cn(
                  'flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition',
                  props.picking
                    ? 'border-transparent bg-gradient-to-r from-violet-500 to-fuchsia-500 text-white shadow-md shadow-purple-500/30'
                    : 'border-zinc-200 hover:border-purple-300 hover:bg-purple-500/5 dark:border-white/10',
                )}
              >
                <Pipette className="size-3.5" aria-hidden="true" />
                {props.picking ? 'Picking… (Esc)' : 'Pick on preview'}
              </button>
              <button
                type="button"
                onClick={() => void auto()}
                disabled={autoBusy}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 py-2 text-xs font-semibold transition hover:border-purple-300 hover:bg-purple-500/5 disabled:opacity-50 dark:border-white/10"
              >
                {autoBusy ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Wand2 className="size-3.5" aria-hidden="true" />
                )}
                Auto detect
              </button>
            </div>
            {autoNote && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400" aria-live="polite">
                {autoNote}
              </p>
            )}
          </Section>
          <Section title="Fine-tune">
            <Slider
              label="Strength"
              value={removal.chroma.similarity}
              min={0}
              max={1}
              step={0.01}
              format={percent}
              reset={defaultChroma.similarity}
              onChange={(v, live) => setKey({ similarity: v }, live)}
            />
            <Slider
              label="Edge softness"
              value={removal.chroma.smoothness}
              min={0}
              max={0.5}
              step={0.005}
              format={(v) => percent(v * 2)}
              reset={defaultChroma.smoothness}
              onChange={(v, live) => setKey({ smoothness: v }, live)}
            />
            <Slider
              label="Spill removal"
              value={removal.chroma.spill}
              min={0}
              max={1}
              step={0.01}
              format={percent}
              reset={defaultChroma.spill}
              onChange={(v, live) => setKey({ spill: v }, live)}
            />
            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              Screen still showing: raise Strength. Holes in the subject: lower it. Green fringe on
              hair: raise Spill removal.
            </p>
          </Section>
        </>
      )}

      {shown === 'ai' && ready && removal.mode === 'ai' && (
        <>
          <AiStatus progress={props.progress} error={props.error} state={modelState} />
          <Section
            title="Fine-tune"
            action={
              <button
                type="button"
                onClick={() => set({ ai: defaultAi })}
                className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-zinc-500 hover:bg-zinc-900/5 dark:hover:bg-white/5"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                Reset
              </button>
            }
          >
            <Slider
              label="Edge"
              value={removal.ai.edge}
              min={-1}
              max={1}
              step={0.02}
              format={(v) =>
                Math.abs(v) < 0.01 ? '0' : v < 0 ? `Shrink ${percent(-v)}` : `Grow ${percent(v)}`
              }
              reset={defaultAi.edge}
              onChange={(v, live) => set({ ai: { ...removal.ai, edge: v } }, live)}
            />
            <Slider
              label="Edge softness"
              value={removal.ai.softness}
              min={0}
              max={1}
              step={0.01}
              format={percent}
              reset={defaultAi.softness}
              onChange={(v, live) => set({ ai: { ...removal.ai, softness: v } }, live)}
            />
            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              Made for people (portrait cutout). Analysis runs in the background; the export waits
              for it to finish.
            </p>
          </Section>
        </>
      )}

      {removal.mode !== 'off' && !wantsAi && (
        <>
          <Segmented
            label="Preview shows"
            columns={3}
            value={props.view}
            options={[
              { value: 'result', label: 'Result' },
              { value: 'matte', label: 'Matte' },
              { value: 'original', label: 'Original' },
            ]}
            onChange={props.onView}
          />
          <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-600 dark:text-zinc-300">
            <input
              type="checkbox"
              checked={props.checker}
              onChange={(e) => props.onChecker(e.target.checked)}
              className="size-3.5 accent-purple-500"
            />
            Show transparency as a checkerboard
          </label>
          <p className="-mt-2 text-[11px] text-zinc-500 dark:text-zinc-400">
            Matte: white is kept, black removed. Hold{' '}
            <kbd className="rounded border border-zinc-300 px-1 font-mono dark:border-white/20">
              \
            </kbd>{' '}
            to see the original. Views change the preview only, never the export.
          </p>
          {props.siblings > 0 && (
            <button
              type="button"
              onClick={props.onApplyToMedia}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-zinc-200 py-2 text-xs font-semibold transition hover:border-purple-300 hover:bg-purple-500/5 dark:border-white/10"
            >
              <Check className="size-3.5" aria-hidden="true" />
              Apply to {props.siblings} other clip{props.siblings > 1 ? 's' : ''} of this media
            </button>
          )}
          {props.nothingBelow && (
            <div className="space-y-2 rounded-2xl border border-dashed border-purple-400/50 bg-purple-500/5 p-3 text-xs">
              <p className="text-zinc-600 dark:text-zinc-300">
                Nothing is under this clip yet, so removed areas show the project background. Put a
                new background on a channel below it.
              </p>
              <button
                type="button"
                onClick={props.onAddBackground}
                className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 to-fuchsia-500 px-2.5 py-1.5 font-semibold text-white shadow-md shadow-purple-500/30"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Add background…
              </button>
            </div>
          )}
        </>
      )}
    </>
  )
}

function AiStatus({
  progress,
  error,
  state,
}: {
  progress: MaskProgress | null
  error: string | null
  state: ModelState
}) {
  if (error) {
    return (
      <p className="rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
        {error}
      </p>
    )
  }
  const done = !progress || progress.done >= progress.total
  const ratio = progress && progress.total > 0 ? progress.done / progress.total : 1
  const backend =
    state.status === 'ready' ? (state.backend === 'webgpu' ? 'GPU' : `CPU ×${state.threads}`) : ''
  return (
    <div className="space-y-2 rounded-2xl border border-purple-500/25 bg-purple-500/5 p-3">
      <p className="flex items-center gap-2 text-xs font-medium">
        {done ? (
          <Check className="size-3.5 text-emerald-500" aria-hidden="true" />
        ) : (
          <LoaderCircle className="size-3.5 animate-spin text-purple-500" aria-hidden="true" />
        )}
        <span className="flex-1">{done ? 'Background removed' : 'Analysing frames…'}</span>
        <span className="flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400">
          {state.status === 'ready' && state.backend === 'webgpu' ? (
            <Zap className="size-3" aria-hidden="true" />
          ) : (
            <Cpu className="size-3" aria-hidden="true" />
          )}
          {backend}
        </span>
      </p>
      {!done && progress && (
        <>
          <div className="h-1.5 overflow-hidden rounded-full bg-purple-500/15">
            <div
              className="h-full rounded-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 transition-[width]"
              style={{ width: `${Math.max(2, ratio * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
            {progress.done} of {progress.total} frames · the frame under the playhead goes first
          </p>
        </>
      )}
    </div>
  )
}
