import {
  ChevronDown,
  CircleAlert,
  Dices,
  LoaderCircle,
  Lock,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useState } from 'react'
import { formatMoney, useBalance } from '@/ai/balance'
import { useToolService } from '@/ai/connections'
import { providers } from '@/ai/providers'
import { useLeaveWarning } from '@/components/tool/LeaveGuard'
import { Button } from '@/components/ui/Button'
import { openLightbox } from '@/components/ui/Lightbox'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { MannequinPicker } from '../pose/MannequinPicker'
import { GenerationCard } from '../prompt/GenerationCard'
import {
  clearAll,
  confirmClearAll,
  type Generation,
  generate,
  hydrate,
  isRunning,
  isSending,
  useGenerations,
} from '../prompt/generations'
import { ModelSelect } from '../prompt/ModelSelect'
import {
  listPriceOn,
  MODEL_CATALOG,
  type ModelId,
  models,
  type OutputFormat,
  type PromptOptions,
  defaultOptions as promptDefaults,
  RECOMMENDED_MODEL,
  savedModel,
} from '../prompt/options'
import { approxPrice, formatPrice, LOCAL_PRICE_NOTE } from '../prompt/prices'
import { RunsOn } from '../prompt/RunsOn'
import { AspectFrame } from '../prompt/SizePicker'
import { ImageSlot, useSlot } from '../remix/ImageSlot'
import { MannequinHeight } from './MannequinHeight'
import { extractRunner } from './pipeline'
import {
  cleanHeight,
  cleanHeights,
  DEFAULT_HEIGHTS,
  DEFAULT_MODE,
  extractCost,
  extractSize,
  type Gender,
  genders,
  MAX_DETAILS,
  type Mode,
  modes,
  type Resolution,
  resolutions,
  type Shape,
  shapes,
  titleFor,
} from './recipe'

export const TOOL = 'fashion-extract'
const OPTIONS_KEY = 'fashion-extract:options'
interface ExtractOptions {
  mode: Mode
  gender: Gender
  /** Each mannequin's height, in cm: switching back finds it as it was. */
  heights: Record<Gender, number>
  model: ModelId
  count: PromptOptions['count']
  format: OutputFormat
  seed: string
  shape: Shape
  resolution: Resolution
  catalog: number
}

const defaults: ExtractOptions = {
  mode: DEFAULT_MODE,
  gender: 'female',
  heights: DEFAULT_HEIGHTS,
  model: RECOMMENDED_MODEL,
  count: 1,
  format: 'png',
  seed: '',
  shape: '2:3',
  resolution: '2k',
  catalog: MODEL_CATALOG,
}

function loadOptions(): ExtractOptions {
  try {
    return optionsFrom(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null') ?? {})
  } catch {
    return defaults
  }
}

/** Options as saved in this browser, checked against this version. */
// biome-ignore lint/suspicious/noExplicitAny: read from storage, every field is checked.
function optionsFrom(v: any): ExtractOptions {
  try {
    return {
      mode: v.mode in modes ? v.mode : defaults.mode,
      gender: v.gender in genders ? v.gender : defaults.gender,
      heights: cleanHeights(v.heights),
      model: savedModel(v),
      count: [1, 2, 3, 4].includes(v.count) ? v.count : 1,
      format: v.format === 'jpeg' ? 'jpeg' : 'png',
      seed: typeof v.seed === 'string' && /^\d{0,10}$/.test(v.seed) ? v.seed : '',
      shape: v.shape in shapes ? v.shape : defaults.shape,
      resolution: v.resolution in resolutions ? v.resolution : defaults.resolution,
      catalog: MODEL_CATALOG,
    }
  } catch {
    return defaults
  }
}

/** What a run keeps to be put back in the form; the photo is its only reference. */
interface ExtractMeta {
  /** Runs made before the mannequin have none: they are flat lays. */
  mode?: Mode
  gender?: Gender
  /** The mannequin's height; older runs have none (their mannequin was not drawn to one). */
  cm?: number
  details: string
  shape: Shape
  resolution: Resolution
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

function StepTitle({ n, children, aside }: { n: number; children: string; aside?: string }) {
  return (
    <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
      <span className="grid size-5 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-[11px] text-white">
        {n}
      </span>
      {children}
      {aside && (
        <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">{aside}</span>
      )}
    </h2>
  )
}

export default function FashionExtractTool() {
  const run = useToolService(TOOL)
  const service = run.service ?? 'fal'
  const provider = providers[service]
  const balance = useBalance(service)
  const generations = useGenerations(TOOL)
  // Results live only in this page: leaving or reloading asks first.
  useLeaveWarning(generations.length > 0)
  const [options, setOptionsState] = useState(loadOptions)
  const [details, setDetails] = useState('')
  const [advanced, setAdvanced] = useState(() => loadOptions().seed !== '')
  const photo = useSlot()

  const setOptions = (change: Partial<ExtractOptions>) => {
    setOptionsState((current) => {
      const next = { ...current, ...change }
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(next))
      return next
    })
  }

  const [activeId, setActiveId] = useState<string | null>(null)
  const active = generations.find((g) => g.id === activeId)
  const locked = !!active && isRunning(active)
  const sending = !!active && isSending(active)

  const image = photo.state.status === 'ready' ? photo.state.prepared : undefined
  const mannequin = options.mode === 'mannequin'
  const cm = options.heights[options.gender]
  const size = extractSize(options.mode, options.shape, options.resolution)
  const trimmed = details.trim()
  // Before a photo is in, the list compares one image at this size.
  const priceOf = (model: ModelId) =>
    image
      ? extractCost(options.mode, model, size, image, service)
      : listPriceOn(service, model, size)
  const each = priceOf(options.model)
  const total = each * options.count
  const short = balance.status === 'ok' && !!image && balance.balance.amount < total

  const preparing = photo.state.status === 'preparing'
  const failed = photo.state.status === 'error'
  const canGenerate = !!run.key && !!image && !preparing && !locked

  function start() {
    if (!run.key || !canGenerate || !image) return
    const meta: ExtractMeta = {
      mode: options.mode,
      gender: options.gender,
      ...(mannequin ? { cm } : {}),
      details: trimmed,
      shape: options.shape,
      resolution: options.resolution,
    }
    const title = titleFor(options.mode, options.gender)
    const runner = extractRunner({
      mode: options.mode,
      gender: options.gender,
      cm,
      photo: image,
      details: trimmed,
      model: options.model,
      format: options.format,
      seed: options.seed,
      width: size.width,
      height: size.height,
    })
    setActiveId(
      generate(
        trimmed ? `${title}: ${trimmed}` : title,
        { ...promptDefaults, ...options, size: promptDefaults.size, service },
        run.key,
        [{ ...image, role: 'Photo' }],
        { tool: TOOL, title: trimmed || title, size, meta, runner },
      ),
    )
  }

  async function reuse(saved: Generation, scroll = true) {
    const generation = await hydrate(saved)
    const meta = generation.meta as ExtractMeta | undefined
    if (!meta) return
    photo.restore(generation.references[0])
    setDetails(meta.details)
    const { model, count, format, seed } = generation.options
    const gender = meta.gender ?? options.gender
    setOptions({
      model,
      count,
      format,
      seed,
      mode: meta.mode ?? 'flatlay',
      gender,
      ...(meta.cm
        ? { heights: { ...options.heights, [gender]: cleanHeight(meta.cm, gender) } }
        : {}),
      shape: meta.shape,
      resolution: meta.resolution,
    })
    if (seed) setAdvanced(true)
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function view() {
    const { thumbUrl, prepared, name } = photo.state
    if (!thumbUrl || !prepared) return
    openLightbox(
      [
        {
          src: thumbUrl,
          name: name ?? 'photo',
          blob: prepared.blob,
          caption: `Photo · ${prepared.width}×${prepared.height}`,
        },
      ],
      0,
    )
  }

  const modeOptions: SegmentOption<Mode>[] = (Object.keys(modes) as Mode[]).map((id) => ({
    value: id,
    label: modes[id].label,
    hint: modes[id].hint,
  }))
  const shapeOptions: SegmentOption<Shape>[] = (Object.keys(shapes) as Shape[]).map((id) => ({
    value: id,
    label: shapes[id].label,
    hint: shapes[id].hint,
  }))
  const resolutionOptions: SegmentOption<Resolution>[] = (
    Object.keys(resolutions) as Resolution[]
  ).map((id) => {
    const s = extractSize(options.mode, options.shape, id)
    return { value: id, label: resolutions[id].label, hint: `${s.width}×${s.height}` }
  })

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
      <section
        aria-label="Extract"
        aria-busy={locked}
        className="glass min-w-0 rounded-3xl p-4 sm:p-5 lg:col-start-1 lg:row-start-1"
      >
        <fieldset disabled={locked} className="min-w-0">
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col">
              <StepTitle n={1}>Photo of a person</StepTitle>
              <div className="flex-1">
                <ImageSlot
                  slot={photo}
                  variant="template"
                  label="Photo"
                  takes="Every garment, shoe and accessory"
                  empty="A photo of someone in the outfit; full body shows the shoes too"
                  icon={<UserRound className="size-7" aria-hidden="true" />}
                  disabled={locked}
                  onView={view}
                />
              </div>
            </div>

            <div className="min-w-0">
              <StepTitle n={2}>Show the outfit</StepTitle>
              <Segmented
                label="Show the outfit"
                hideLabel
                value={options.mode}
                options={modeOptions}
                onChange={(mode) => setOptions({ mode })}
                disabled={locked}
                size="card"
                columns={2}
              />
              {mannequin && (
                <div className="mt-3">
                  <MannequinPicker
                    value={options.gender}
                    onChange={(gender) => setOptions({ gender })}
                    captions={{
                      female: `${options.heights.female} cm`,
                      male: `${options.heights.male} cm`,
                    }}
                  />
                </div>
              )}
            </div>
          </div>

          {/* A row of its own under the two columns: what the result shows, then the height. */}
          <div className="mt-5 grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <ul
              className={cn(
                'space-y-1.5 self-start rounded-2xl bg-zinc-900/[0.03] p-3 text-sm text-zinc-600 dark:bg-white/[0.03] dark:text-zinc-300',
                !mannequin && 'sm:col-span-2',
              )}
            >
              {mannequin ? (
                <>
                  <li>
                    The whole outfit worn by this mannequin at its height, full body, front on
                  </li>
                  <li>Worn the same way: open or closed, on which shoulder, where the bag hangs</li>
                  <li>Grey studio backdrop, soft light; no hair, face, skin or background</li>
                </>
              ) : (
                <>
                  <li>Every item the person wears, laid out flat from above, each once</li>
                  <li>Clothes, shoes as a pair, bag, hat, glasses, jewellery and more</li>
                  <li>Plain light grey backdrop, soft studio light</li>
                  <li>No person and no text: no titles, labels or arrows</li>
                </>
              )}
            </ul>
            {mannequin && (
              <MannequinHeight
                gender={options.gender}
                value={cm}
                onChange={(next) =>
                  setOptions({ heights: { ...options.heights, [options.gender]: next } })
                }
                disabled={locked}
              />
            )}
          </div>

          <div className="mt-5">
            <label htmlFor="extract-details" className="block">
              <StepTitle n={3} aside="Optional">
                Extra details
              </StepTitle>
            </label>
            <textarea
              id="extract-details"
              value={details}
              maxLength={MAX_DETAILS}
              rows={6}
              onChange={(event) => setDetails(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  start()
                }
              }}
              placeholder="Leave out the bag, white sneakers if the shoes are hidden…"
              className="block min-h-48 w-full resize-y rounded-2xl border border-zinc-200 bg-white/70 px-4 py-3 text-[15px] leading-relaxed transition outline-none placeholder:text-zinc-400 focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60"
            />
          </div>
        </fieldset>
      </section>

      {/* No taller than the screen: the settings scroll and the run block stays at the bottom. */}
      <aside className="glass flex flex-col gap-5 rounded-3xl p-5 sm:p-6 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100dvh-7.5rem)]">
        {/* A div scrolls, not the fieldset: a fieldset does not shrink below its content. */}
        <div className="lg:-mr-3 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-3">
          <fieldset disabled={locked} className="min-w-0 space-y-6">
            <ModelSelect
              run={run}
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
            {!mannequin && (
              <Segmented
                label="Shape"
                value={options.shape}
                options={shapeOptions}
                onChange={(shape) => setOptions({ shape })}
                disabled={locked}
                size="card"
                columns={3}
              />
            )}
            <Segmented
              label="Resolution"
              value={options.resolution}
              options={resolutionOptions}
              onChange={(resolution) => setOptions({ resolution })}
              disabled={locked}
              size="card"
              columns={3}
            />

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
                      htmlFor="extract-seed"
                      className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
                    >
                      Seed
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="extract-seed"
                        inputMode="numeric"
                        value={options.seed}
                        placeholder="Random"
                        onChange={(event) =>
                          setOptions({ seed: event.target.value.replace(/\D/g, '').slice(0, 10) })
                        }
                        className="h-10 min-w-0 flex-1 rounded-xl border border-zinc-200 bg-white/70 px-3 text-sm tabular-nums outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:opacity-60 dark:border-white/10 dark:bg-black/20"
                      />
                      <Button
                        onClick={() =>
                          setOptions({ seed: String(Math.floor(Math.random() * 1e9)) })
                        }
                        title="Pick a random seed"
                      >
                        <Dices className="size-4" aria-hidden="true" />
                        <span className="sr-only">Random seed</span>
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </fieldset>
        </div>
        {/* The run: what it makes, what it costs, and the button. Always in view. */}
        <div className="shrink-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-3 border-t border-zinc-200/70 pt-4 dark:border-white/10">
            {/* What it makes and what it costs share one row: the words give way, the price never wraps. */}
            <div className="flex min-w-0 flex-1 basis-0 items-center gap-3">
              <AspectFrame size={size} box={36} active />
              <p className="min-w-0 truncate text-xs leading-snug text-zinc-500 dark:text-zinc-400">
                <span className="font-medium text-zinc-800 dark:text-zinc-100">
                  {options.count} × {size.label}
                </span>{' '}
                <span className="tabular-nums">
                  {size.width}×{size.height}
                </span>
                <br />
                <span className="inline-flex items-center gap-1" title={`Runs on ${provider.name}`}>
                  <provider.Logo className="size-3.5 rounded-[4px]" />
                  {mannequin ? 'Vision + ' : ''}
                  {models[options.model].name} Edit
                </span>
              </p>
            </div>
            <div
              className="shrink-0 text-right"
              title={
                provider.local
                  ? LOCAL_PRICE_NOTE
                  : `${provider.name}’s list price for the chosen model (on fal.ai, FLUX.2 also bills the photo sent to it, per megapixel). An estimate: the actual cost is billed to your account.`
              }
            >
              <p className="text-lg leading-tight font-bold tabular-nums">
                {approxPrice(each)}
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {' '}
                  / image
                </span>
              </p>
              <p className="text-xs whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400">
                {options.count > 1 ? `${formatPrice(total)} for ${options.count} · ` : ''}list price
              </p>
            </div>
            <Button
              variant="primary"
              size="lg"
              onClick={start}
              disabled={!canGenerate}
              className="w-full"
              title={`${isMac ? '⌘' : 'Ctrl'}+Enter`}
            >
              {preparing || locked ? (
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                // Nothing to run yet: the button says what is missing instead.
                !!image && <Sparkles className="size-5" aria-hidden="true" />
              )}
              {locked
                ? sending
                  ? 'Sending…'
                  : 'Generating…'
                : preparing
                  ? 'Preparing photo…'
                  : failed
                    ? 'Remove the unreadable image'
                    : !image
                      ? 'Add a photo of a person to start'
                      : `Extract outfit${options.count > 1 ? ` × ${options.count}` : ''}`}
            </Button>
          </div>

          {locked && (
            <p
              role="status"
              className="mt-3 flex items-start gap-2 rounded-xl bg-purple-500/10 px-3 py-2 text-xs text-purple-800 dark:text-purple-200"
            >
              <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                {sending ? `Sending to ${provider.name}.` : `${provider.name} is working on it.`}{' '}
                The form is locked until this run finishes; to change something, press Stop on the
                run below.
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
                  href={provider.billingUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium underline"
                >
                  {provider.billingLabel}
                </a>
                .
              </span>
            </p>
          )}

          <RunsOn provider={provider}>
            Runs on {provider.name}:{' '}
            {mannequin
              ? 'a vision model reads the outfit from the photo, then the image model dresses the mannequin. The photo'
              : 'the photo'}{' '}
            (scaled to 1536 px at most, without location or camera data)
            {mannequin ? ', the mannequin image' : ''} and your details are sent with your key and
            billed to your account there. Only use photos of people who agreed to it.
          </RunsOn>
        </div>
      </aside>

      <section aria-label="Results" className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-2">
        {generations.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-zinc-300/70 px-6 py-10 text-center dark:border-white/10">
            <p className="font-medium">Your outfits will appear here</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              One photo in, the whole outfit out: worn by a white mannequin, or laid out on grey
              item by item. Add the ones to keep to the Gallery; the rest go when the page reloads.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {generations.length} {generations.length === 1 ? 'outfit' : 'outfits'}
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => confirmClearAll(generations.length) && clearAll(TOOL)}
                disabled={locked}
                title="Clear every outfit from the list"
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
                locked={locked}
              />
            ))}
          </>
        )}
      </section>
    </div>
  )
}
