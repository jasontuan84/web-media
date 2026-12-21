import {
  ChevronDown,
  CircleAlert,
  Cloud,
  Dices,
  LoaderCircle,
  Lock,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { formatMoney, useFalBalance } from '@/ai/fal/balance'
import { useFalConnection } from '@/ai/fal/connection'
import { providers } from '@/ai/providers'
import { useDropZone } from '@/components/tool/FileDropArea'
import { Button } from '@/components/ui/Button'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { CameraConflicts, CameraPanel } from '../camera/CameraPanel'
import { type CameraSettings, DEFAULT_CAMERA, sanitizeCamera } from '../camera/camera'
import { cameraPrompt, withCamera } from '../camera/shot'
import { GenerationCard } from './GenerationCard'
import {
  clearAll,
  confirmClearAll,
  type Generation,
  generate,
  hydrate,
  isRunning,
  isSending,
  PROMPT_TOOL,
  useGenerations,
} from './generations'
import { ModelSelect } from './ModelSelect'
import {
  defaultOptions,
  examplePrompts,
  MAX_PROMPT,
  MAX_REFERENCES,
  type ModelId,
  models,
  type OutputFormat,
  type PromptOptions,
  referencesCost,
  referencesLeft,
  sanitizeOptions,
  sizes,
} from './options'
import { formatPrice, sourceLabel, usePrices } from './prices'
import { ReferencePicker, useReferences } from './ReferencePicker'
import type { PreparedReference } from './references'
import { AspectFrame, SizePicker } from './SizePicker'
import { useProjectForm } from './useProjectForm'

const OPTIONS_KEY = 'prompt-to-image:options'

/** The whole form as a project keeps it, run or not: put back when the project opens. */
interface PromptForm {
  prompt: string
  /** Where the camera stands; without it the prompt alone decides. */
  camera?: CameraSettings
  options: PromptOptions
  references: PreparedReference[]
}

/** The form of a new project: every input at its default. */
const EMPTY_FORM: PromptForm = { prompt: '', options: defaultOptions, references: [] }

/** What a run with a camera keeps, to put the form back: the prompt as typed. */
interface PromptMeta {
  prompt: string
  camera: CameraSettings
}

function loadOptions(): PromptOptions {
  try {
    return sanitizeOptions(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null'))
  } catch {
    return defaultOptions
  }
}

const countOptions: SegmentOption<PromptOptions['count']>[] = [1, 2, 3, 4].map((n) => ({
  value: n as PromptOptions['count'],
  label: String(n),
}))

const formatOptions: SegmentOption<OutputFormat>[] = [
  { value: 'png', label: 'PNG', hint: 'Lossless' },
  { value: 'jpeg', label: 'JPEG', hint: 'Smaller file' },
]

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

export default function PromptToImageTool() {
  const connection = useFalConnection()
  const generations = useGenerations()
  const [prompt, setPrompt] = useState('')
  const [camera, setCamera] = useState<CameraSettings>()
  const [options, setOptionsState] = useState(loadOptions)
  const [advanced, setAdvanced] = useState(() => loadOptions().seed !== '')
  const promptRef = useRef<HTMLTextAreaElement>(null)

  const setOptions = (change: Partial<PromptOptions>) => {
    setOptionsState((current) => {
      const next = { ...current, ...change }
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(next))
      return next
    })
  }

  const prices = usePrices(connection?.key)
  const balance = useFalBalance()
  const references = useReferences()
  const refCount = references.items.length
  // The run started from this form locks it until it finishes, fails or is stopped.
  const [activeId, setActiveId] = useState<string | null>(null)
  const active = generations.find((g) => g.id === activeId)
  const locked = !!active && isRunning(active)
  const sending = !!active && isSending(active)
  const drop = useDropZone(references.add, { disabled: locked })
  const size = sizes[options.size]
  // References are billed per megapixel on top, for every image of the run.
  const each =
    prices.price(options.model, options.size) + referencesCost(options.model, references.ready)
  const total = each * options.count
  const tokens = !!models[options.model].tokens
  const priceSource = refCount && !tokens ? 'list' : prices.sourceOf(options.model, options.size)
  const short = balance.status === 'ok' && balance.balance.amount < total
  const priceOf = (model: ModelId) =>
    prices.price(model, options.size) + referencesCost(model, references.ready)
  const trimmed = prompt.trim()
  const canGenerate =
    !!connection && trimmed.length > 0 && !references.preparing && !references.failed

  function start() {
    if (!connection || !canGenerate || locked) return
    const meta: PromptMeta | undefined = camera && { prompt: trimmed, camera }
    setActiveId(
      generate(
        withCamera(trimmed, camera),
        options,
        connection.key,
        references.ready,
        meta ? { title: trimmed, meta } : {},
      ),
    )
  }

  /** A result becomes a reference for the next run. */
  function attachResult(blob: Blob, name: string) {
    references.add([new File([blob], name, { type: blob.type })])
    promptRef.current?.focus()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function reuse(saved: Generation, scroll = true) {
    // A run read back from its project gets its images ready for fal again.
    const generation = await hydrate(saved)
    const meta = generation.meta as PromptMeta | undefined
    setPrompt(meta?.camera ? meta.prompt : generation.prompt)
    setCamera(meta?.camera && sanitizeCamera(meta.camera))
    setOptionsState(generation.options)
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(generation.options))
    if (generation.options.seed) setAdvanced(true)
    references.replace(generation.references)
    if (!scroll) return
    promptRef.current?.focus()
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // The form is kept with the open project, and comes back when it opens.
  const form = useMemo<PromptForm>(
    () => ({
      prompt,
      ...(camera ? { camera } : {}),
      options,
      references: references.items.flatMap((item) => (item.prepared ? [item.prepared] : [])),
    }),
    [prompt, camera, options, references.items],
  )
  function applyForm(f: PromptForm) {
    setPrompt(f.prompt ?? '')
    setCamera(f.camera && sanitizeCamera(f.camera))
    const next = sanitizeOptions(f.options)
    setOptionsState(next)
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(next))
    setAdvanced(next.seed !== '')
    references.replace(f.references ?? [])
  }
  useProjectForm(
    PROMPT_TOOL,
    form,
    applyForm,
    (run) => reuse(run, false),
    () => applyForm(EMPTY_FORM),
  )

  return (
    // Row 1 fits the prompt; row 2 takes the rest of the settings' height, so
    // the results start right under the prompt.
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
      {/* Prompt: first on every screen size. */}
      <section
        aria-label="Prompt"
        aria-busy={locked}
        {...drop.props}
        className={cn(
          'glass relative min-w-0 rounded-3xl p-4 transition-all sm:p-5 lg:col-start-1 lg:row-start-1',
          drop.over
            ? 'outline-2 outline-offset-4 outline-purple-500'
            : drop.armed &&
                refCount < MAX_REFERENCES &&
                'outline-2 outline-offset-4 outline-purple-400/70 outline-dashed',
        )}
      >
        {drop.over && (
          <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-3xl bg-purple-500/15 backdrop-blur-[2px]">
            <p className="glass rounded-full px-4 py-2 text-sm font-semibold text-purple-700 dark:text-purple-200">
              {refCount < MAX_REFERENCES
                ? `Drop to attach (${referencesLeft(refCount)} more)`
                : `${MAX_REFERENCES} images attached already`}
            </p>
          </div>
        )}
        <fieldset disabled={locked} className="min-w-0">
          <label
            htmlFor="prompt"
            className="mb-2 flex items-center justify-between text-sm font-semibold"
          >
            <span className="flex items-center gap-2">
              <Wand2 className="size-4 text-purple-500" aria-hidden="true" />
              Describe the image
            </span>
            <span
              className={cn(
                'text-xs font-normal tabular-nums',
                prompt.length > MAX_PROMPT * 0.9 ? 'text-amber-600' : 'text-zinc-400',
              )}
            >
              {prompt.length}/{MAX_PROMPT}
            </span>
          </label>
          <textarea
            id="prompt"
            ref={promptRef}
            value={prompt}
            maxLength={MAX_PROMPT}
            rows={4}
            onChange={(event) => setPrompt(event.target.value)}
            onPaste={(event) => {
              const files = [...event.clipboardData.files].filter((f) =>
                f.type.startsWith('image/'),
              )
              if (!files.length) return
              event.preventDefault()
              references.add(files)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                event.preventDefault()
                start()
              }
            }}
            placeholder={
              refCount
                ? 'What to do with the images: make it winter, put the cat from image 2 on the sofa in image 1…'
                : 'A lighthouse on a cliff at sunset, dramatic clouds, cinematic photo…'
            }
            className="block min-h-28 w-full resize-y rounded-2xl border border-zinc-200 bg-white/70 px-4 py-3 text-[15px] leading-relaxed transition outline-none placeholder:text-zinc-400 focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60"
          />

          {camera && <CameraConflicts className="mt-2" text={prompt} camera={camera} />}

          <ReferencePicker references={references} disabled={locked} />

          {!prompt && !refCount && (
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="text-xs leading-7 text-zinc-500 dark:text-zinc-400">Try:</span>
              {examplePrompts.map((example) => (
                <button
                  key={example}
                  type="button"
                  onClick={() => {
                    setPrompt(example)
                    promptRef.current?.focus()
                  }}
                  className="max-w-full truncate rounded-full border border-zinc-200 bg-white/60 px-3 py-1 text-xs text-zinc-600 transition hover:border-purple-300 hover:text-purple-700 dark:border-white/10 dark:bg-white/[0.03] dark:text-zinc-300 dark:hover:border-purple-400/40 dark:hover:text-purple-200"
                >
                  {example.split(',')[0]}
                </button>
              ))}
            </div>
          )}

          <div className="mt-4 flex flex-col gap-3 border-t border-zinc-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
            <div className="flex items-center gap-3">
              <AspectFrame size={size} box={36} active />
              <p className="text-xs leading-snug whitespace-nowrap text-zinc-500 dark:text-zinc-400">
                <span className="font-medium text-zinc-800 dark:text-zinc-100">
                  {options.count} × {size.label}
                </span>{' '}
                <span className="tabular-nums">
                  {size.width}×{size.height}
                </span>
                <br />
                <span className="inline-flex items-center gap-1" title="Runs on fal.ai">
                  <providers.fal.Logo className="size-3.5 rounded-[4px]" />
                  {models[options.model].name}
                  {refCount ? ' Edit' : ''}
                </span>
              </p>
            </div>
            <div
              className="text-right sm:ml-auto"
              title={`${sourceLabel[priceSource]}${refCount && !tokens ? ', plus the attached images at fal’s list rate per megapixel' : ''}. An estimate: fal bills the actual cost to your account.`}
            >
              <p className="text-lg leading-tight font-bold tabular-nums">
                ≈ {formatPrice(each)}
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {' '}
                  / image
                </span>
              </p>
              <p className="text-xs whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400">
                {options.count > 1 ? `${formatPrice(total)} for ${options.count} · ` : ''}
                {refCount
                  ? `with ${refCount} ${refCount === 1 ? 'image' : 'images'}`
                  : priceSource === 'account'
                    ? 'your fal price'
                    : 'list price'}
              </p>
            </div>
            <Button
              variant="primary"
              size="lg"
              onClick={start}
              disabled={!canGenerate || locked}
              className="sm:min-w-52"
              title={`${isMac ? '⌘' : 'Ctrl'}+Enter`}
            >
              {references.preparing || locked ? (
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-5" aria-hidden="true" />
              )}
              {locked
                ? sending
                  ? 'Sending…'
                  : 'Generating…'
                : references.preparing
                  ? 'Preparing images…'
                  : references.failed
                    ? 'Remove the unreadable image'
                    : `Generate ${options.count > 1 ? `${options.count} images` : 'image'}`}
              <kbd
                className={cn(
                  'ml-1 hidden rounded bg-white/20 px-1.5 py-0.5 font-sans text-[11px] font-medium',
                  !locked && 'sm:inline',
                )}
              >
                {isMac ? '⌘' : 'Ctrl'} ↵
              </kbd>
            </Button>
          </div>

          {locked && (
            <p
              role="status"
              className="mt-3 flex items-start gap-2 rounded-xl bg-purple-500/10 px-3 py-2 text-xs text-purple-800 dark:text-purple-200"
            >
              <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                {sending ? 'Sending to fal.ai.' : 'fal.ai is working on it.'} The form is locked
                until this run finishes; to change something, press Stop on the run below.
              </span>
            </p>
          )}

          {short && balance.status === 'ok' && !locked && (
            <p
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
            >
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                Your balance ({formatMoney(balance.balance)}) may not cover this run. Top up at{' '}
                <a
                  href="https://fal.ai/dashboard/billing"
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline"
                >
                  fal.ai/dashboard/billing
                </a>
                .
              </span>
            </p>
          )}

          <p className="mt-3 flex items-start gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Cloud className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Runs on fal.ai, unlike the other tools: your prompt
              {refCount
                ? ` and the ${refCount === 1 ? 'attached image' : `${refCount} attached images`} (scaled to 2048 px at most, without location or camera data) are`
                : ' is'}{' '}
              sent to fal.ai with your key and billed to your fal account. Results come back to this
              page.{' '}
              <Link to="/settings#ai" className="underline decoration-dotted hover:text-purple-600">
                AI settings
              </Link>
            </span>
          </p>
        </fieldset>
      </section>

      {/* Settings: beside the prompt on wide screens, under it on phones. */}
      <aside className="glass space-y-6 rounded-3xl p-5 sm:p-6 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <fieldset disabled={locked} className="min-w-0 space-y-6">
          <ModelSelect
            value={options.model}
            onChange={(model) => setOptions({ model })}
            priceOf={priceOf}
            disabled={locked}
          />
          <Segmented
            label="Images"
            value={options.count}
            options={countOptions}
            onChange={(count) => setOptions({ count })}
            disabled={locked}
          />
          <SizePicker
            value={options.size}
            onChange={(id) => setOptions({ size: id })}
            disabled={locked}
            priceOf={(id) => formatPrice(prices.price(options.model, id))}
          />

          {/* The same camera as the Image Workflow's Camera node. */}
          <div className="space-y-4 border-t border-zinc-200/70 pt-4 dark:border-white/10">
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={!!camera}
                onChange={(event) => setCamera(event.target.checked ? DEFAULT_CAMERA : undefined)}
                className="mt-0.5 size-4 accent-purple-600"
              />
              <span>
                <span className="block text-sm font-semibold">Camera</span>
                <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                  {camera
                    ? 'Shot direction, height, aim, lens and shot size, added to the prompt.'
                    : 'Off: the prompt alone decides the angle. Turn on to set it by hand.'}
                </span>
              </span>
            </label>
            {camera && (
              <CameraPanel
                camera={camera}
                onChange={(part) => setCamera({ ...camera, ...part })}
                disabled={locked}
                words={cameraPrompt(camera)}
                note={
                  refCount
                    ? 'Named for a standing adult. When you edit an image, the model tends to keep its angle: the camera works best for new pictures.'
                    : 'Named for a standing adult. An approximation: the model reads words, not a 3D camera.'
                }
              />
            )}
          </div>

          <div className="border-t border-zinc-200/70 pt-4 dark:border-white/10">
            <button
              type="button"
              aria-expanded={advanced}
              onClick={() => setAdvanced((open) => !open)}
              className="flex w-full items-center justify-between text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
            >
              Advanced
              <ChevronDown
                className={cn('size-4 transition-transform', advanced && 'rotate-180')}
                aria-hidden="true"
              />
            </button>
            {advanced && (
              <div className="mt-4 space-y-5">
                <Segmented
                  label="Format"
                  value={options.format}
                  options={formatOptions}
                  onChange={(format) => setOptions({ format })}
                  size="card"
                  columns={2}
                />
                <div>
                  <label
                    htmlFor="seed"
                    className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
                  >
                    Seed
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="seed"
                      inputMode="numeric"
                      value={options.seed}
                      placeholder="Random"
                      onChange={(event) =>
                        setOptions({ seed: event.target.value.replace(/\D/g, '').slice(0, 10) })
                      }
                      className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white/70 px-3 text-sm tabular-nums outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:opacity-60 dark:border-white/10 dark:bg-black/20"
                    />
                    <Button
                      onClick={() => setOptions({ seed: String(Math.floor(Math.random() * 1e9)) })}
                      title="Pick a random seed"
                    >
                      <Dices className="size-4" aria-hidden="true" />
                      <span className="sr-only">Random seed</span>
                    </Button>
                  </div>
                  <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                    The same prompt, seed, size and model give the same image again.
                  </p>
                </div>
              </div>
            )}
          </div>
        </fieldset>
      </aside>

      {/* Results, newest first. */}
      <section aria-label="Results" className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-2">
        {generations.length === 0 ? (
          <div className="flex flex-col items-center gap-4 rounded-3xl border-2 border-dashed border-zinc-300/70 px-6 py-12 text-center dark:border-white/10">
            <AspectFrame size={size} box={120} />
            <div>
              <p className="font-medium">Your images will appear here</p>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                {size.label}, {size.width}×{size.height}. Each run is saved in the project above.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {generations.length} {generations.length === 1 ? 'run' : 'runs'}
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => confirmClearAll(generations.length) && clearAll()}
                disabled={locked}
                title="Delete every run of this project"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Clear all
              </Button>
            </div>
            {generations.map((generation) => (
              <GenerationCard
                key={generation.id}
                generation={generation}
                onReuse={reuse}
                onUseAsReference={refCount < MAX_REFERENCES ? attachResult : undefined}
                locked={locked}
              />
            ))}
          </>
        )}
      </section>
    </div>
  )
}
