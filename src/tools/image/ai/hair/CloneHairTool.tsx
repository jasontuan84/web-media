import {
  Brush,
  ChevronDown,
  CircleAlert,
  Columns3,
  Dices,
  Images,
  LoaderCircle,
  Lock,
  Sparkles,
  Trash2,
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
import { downloadBlob } from '@/lib/download'
import { zipFiles } from '@/lib/zip'
import { MannequinPicker } from '../pose/MannequinPicker'
import { GenerationCard, type SlotAction } from '../prompt/GenerationCard'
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
import { FramingPicker } from './FramingPicker'
import { cloneHairRunner, readHair, splitViews } from './pipeline'
import {
  cloneHairCost,
  DEFAULT_FRAMING,
  type Framing,
  type FramingChoice,
  framings,
  type Gender,
  genders,
  type HairReading,
  MAX_DETAILS,
  type Resolution,
  resolutions,
  resolveFraming,
  sheetSize,
  titleFor,
} from './recipe'

export const TOOL = 'clone-hair'
const OPTIONS_KEY = 'clone-hair:options'

interface CloneOptions {
  model: ModelId
  count: PromptOptions['count']
  format: OutputFormat
  seed: string
  gender: Gender
  framing: FramingChoice
  /** Clips, ribbons and the like stay in the hair. */
  accessories: boolean
  resolution: Resolution
  catalog: number
}

const defaults: CloneOptions = {
  model: RECOMMENDED_MODEL,
  count: 1,
  format: 'png',
  seed: '',
  gender: 'female',
  framing: DEFAULT_FRAMING,
  accessories: false,
  resolution: '2k',
  catalog: MODEL_CATALOG,
}

function loadOptions(): CloneOptions {
  try {
    return optionsFrom(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null') ?? {})
  } catch {
    return defaults
  }
}

/** Options as saved in this browser, checked against this version. */
// biome-ignore lint/suspicious/noExplicitAny: read from storage, every field is checked.
function optionsFrom(v: any): CloneOptions {
  try {
    return {
      model: savedModel(v),
      count: [1, 2, 3, 4].includes(v.count) ? v.count : 1,
      format: v.format === 'jpeg' ? 'jpeg' : 'png',
      seed: typeof v.seed === 'string' && /^\d{0,10}$/.test(v.seed) ? v.seed : '',
      gender: v.gender in genders ? v.gender : defaults.gender,
      framing: v.framing === 'auto' || v.framing in framings ? v.framing : defaults.framing,
      accessories: v.accessories === true,
      resolution: v.resolution in resolutions ? v.resolution : defaults.resolution,
      catalog: MODEL_CATALOG,
    }
  } catch {
    return defaults
  }
}

/** What a run keeps to be put back in the form; the photos are its references. */
interface CloneMeta {
  details: string
  gender: Gender
  /** What the form asked for, and the framing the run used. */
  choice: FramingChoice
  framing: Framing
  accessories: boolean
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

/** With Auto and nothing read yet, sizes and prices are shown for the middle framing. */
const ASSUMED: Framing = 'bust'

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

export default function CloneHairTool() {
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
  const angleA = useSlot()
  const angleB = useSlot()
  // The hair is read before a run is listed: the sheet's shape comes from it.
  const [reading, setReading] = useState(false)
  // What Auto picked on the last run: the sizes and prices shown follow it.
  const [picked, setPicked] = useState<Framing>()
  const [splitting, setSplitting] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const setOptions = (change: Partial<CloneOptions>) => {
    setOptionsState((current) => {
      const next = { ...current, ...change }
      localStorage.setItem(OPTIONS_KEY, JSON.stringify(next))
      return next
    })
  }

  const [activeId, setActiveId] = useState<string | null>(null)
  const active = generations.find((g) => g.id === activeId)
  const locked = (!!active && isRunning(active)) || reading
  const sending = !!active && isSending(active)

  const slots = [photo, angleA, angleB]
  const image = photo.state.status === 'ready' ? photo.state.prepared : undefined
  const angles = [angleA, angleB].flatMap((slot) =>
    slot.state.status === 'ready' && slot.state.prepared ? [slot.state.prepared] : [],
  )
  const photos = image ? [image, ...angles] : []
  const trimmed = details.trim()
  const auto = options.framing === 'auto'
  const shown: Framing = options.framing === 'auto' ? (picked ?? ASSUMED) : options.framing
  const size = sheetSize(shown, options.resolution)
  const priceOf = (model: ModelId) =>
    cloneHairCost(model, size, photos.length ? photos : [{ width: 1152, height: 1536 }], service)
  const each = priceOf(options.model)
  const total = each * options.count
  const short = balance.status === 'ok' && !!image && balance.balance.amount < total

  const preparing = slots.some((slot) => slot.state.status === 'preparing')
  const failed = slots.some((slot) => slot.state.status === 'error')
  const canGenerate = !!run.key && !!image && !preparing && !failed && !locked

  async function start() {
    if (!run.key || !canGenerate || !image) return
    const key = run.key
    const sent = [image, ...angles]
    setNotice(null)
    setReading(true)
    let read: HairReading
    try {
      read = await readHair(sent, { service, key })
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The hair could not be read.')
      return
    } finally {
      setReading(false)
    }
    const framing = resolveFraming(options.framing, read)
    setPicked(auto ? framing : undefined)
    const sheet = sheetSize(framing, options.resolution)
    const meta: CloneMeta = {
      details: trimmed,
      gender: options.gender,
      choice: options.framing,
      framing,
      accessories: options.accessories,
      resolution: options.resolution,
    }
    const runner = cloneHairRunner({
      photos: sent,
      reading: read,
      gender: options.gender,
      framing,
      accessories: options.accessories,
      details: trimmed,
      model: options.model,
      format: options.format,
      seed: options.seed,
      width: sheet.width,
      height: sheet.height,
    })
    const name = titleFor(options.gender, read.label)
    const title = trimmed ? `${name}: ${trimmed}` : name
    setActiveId(
      generate(
        title,
        { ...promptDefaults, ...options, size: promptDefaults.size, service },
        key,
        sent.map((prepared, index) => ({
          ...prepared,
          role: index === 0 ? 'Hair' : `Angle ${index + 1}`,
        })),
        { tool: TOOL, title, size: sheet, meta, runner },
      ),
    )
  }

  /** A sheet as three files, one per view, in one zip: each is a reference of its own. */
  const viewsAction: SlotAction = {
    label: 'Download the three views',
    title: 'Download the front, side and back views as three images, in one zip',
    icon: <Columns3 className="size-4" aria-hidden="true" />,
    state: (slot) => {
      const generation = generations.find((g) => g.slots.includes(slot))
      if (!generation || splitting !== `${generation.id}:${generation.slots.indexOf(slot)}`)
        return undefined
      return {
        icon: <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />,
        title: 'Cutting the views…',
      }
    },
    onClick: async (blob, name, generation, slot) => {
      setSplitting(`${generation.id}:${generation.slots.indexOf(slot)}`)
      setNotice(null)
      try {
        const base = name.replace(/\.[^.]+$/, '')
        const extension = blob.type === 'image/jpeg' ? 'jpg' : 'png'
        const views = await splitViews(blob)
        const zip = await zipFiles(
          views.map(({ view, blob: file }) => ({
            name: `${base}-${view}.${extension}`,
            blob: file,
          })),
        )
        downloadBlob(zip, `${base}-views.zip`)
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'The views could not be cut.')
      } finally {
        setSplitting(null)
      }
    },
  }

  async function reuse(saved: Generation, scroll = true) {
    const generation = await hydrate(saved)
    const meta = generation.meta as CloneMeta | undefined
    if (!meta) return
    photo.restore(generation.references[0])
    angleA.restore(generation.references[1])
    angleB.restore(generation.references[2])
    setDetails(meta.details)
    const { model, count, format, seed } = generation.options
    setOptions({
      model,
      count,
      format,
      seed,
      gender: meta.gender,
      framing: meta.choice,
      accessories: meta.accessories,
      resolution: meta.resolution,
    })
    setPicked(meta.choice === 'auto' ? meta.framing : undefined)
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
          caption: `Hair · ${prepared.width}×${prepared.height}`,
        },
      ],
      0,
    )
  }

  const resolutionOptions: SegmentOption<Resolution>[] = (
    Object.keys(resolutions) as Resolution[]
  ).map((id) => {
    const s = sheetSize(shown, id)
    return { value: id, label: resolutions[id].label, hint: `${s.width}×${s.height}` }
  })

  const assumed = auto && !picked

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
      <section
        aria-label="Clone hair"
        aria-busy={locked}
        className="glass min-w-0 rounded-3xl p-4 sm:p-5 lg:col-start-1 lg:row-start-1"
      >
        <fieldset disabled={locked} className="min-w-0 space-y-6">
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col">
              <StepTitle n={1}>Photo with the hairstyle</StepTitle>
              <div className="flex-1">
                <ImageSlot
                  slot={photo}
                  variant="template"
                  label="Hair photo"
                  takes="The cut, length, texture, parting and colour of the hair"
                  empty="Any photo of a person: their hairstyle is copied, the face is left out"
                  icon={<Brush className="size-7" aria-hidden="true" />}
                  number={1}
                  disabled={locked}
                  onView={view}
                />
              </div>
            </div>

            <div className="min-w-0">
              <StepTitle n={2}>Clone onto</StepTitle>
              <MannequinPicker
                value={options.gender}
                onChange={(gender) => setOptions({ gender })}
              />
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                The hairstyle on a faceless white mannequin, in its own colour and texture, from the
                front, the side and the back in one picture, on a mid grey backdrop. The face, the
                clothes and the background of the photo are left out.
              </p>
            </div>
          </div>

          <div>
            <StepTitle n={3} aside="Optional">
              More angles of the same hair
            </StepTitle>
            <div className="grid gap-3 sm:grid-cols-2">
              <ImageSlot
                slot={angleA}
                variant="swap"
                label="Second angle"
                takes="What the first photo hides"
                empty="The side or the back"
                icon={<Images className="size-6" aria-hidden="true" />}
                number={angleA.state.status === 'ready' ? 2 : undefined}
                disabled={locked}
              />
              <ImageSlot
                slot={angleB}
                variant="swap"
                label="Third angle"
                takes="What the first photo hides"
                empty="The side or the back"
                icon={<Images className="size-6" aria-hidden="true" />}
                number={
                  angleB.state.status === 'ready'
                    ? angleA.state.status === 'ready'
                      ? 3
                      : 2
                    : undefined
                }
                disabled={locked}
              />
            </div>
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              From one photo, the sides it does not show are worked out: usually the back. A photo
              of the same hair from behind or in profile makes those views true to it.
            </p>
          </div>

          <div>
            <StepTitle n={4}>Framing</StepTitle>
            <FramingPicker
              value={options.framing}
              onChange={(framing) => setOptions({ framing })}
              picked={auto ? picked : undefined}
            />
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              {auto
                ? provider.local
                  ? 'Auto fits the framing to the hair’s length, read from the photo. The local service reads no photos: Auto uses Bust there, so pick Head or Half body yourself for short or very long hair.'
                  : 'Auto fits the framing to the hair’s length, read from the photo: short hair is shown close up, long hair down to where it ends, so the head is never smaller than it has to be.'
                : `Each view shows ${framings[shown].shows}. Hair longer than that is cut off at the bottom.`}
            </p>
          </div>

          <div>
            <StepTitle n={5}>Hair accessories</StepTitle>
            <label
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                options.accessories
                  ? 'border-purple-400 bg-purple-500/10'
                  : 'border-zinc-200/80 bg-white/50 dark:border-white/10 dark:bg-white/[0.03]',
              )}
            >
              <input
                type="checkbox"
                checked={options.accessories}
                onChange={(event) => setOptions({ accessories: event.target.checked })}
                className="size-4 accent-purple-600"
              />
              <span>
                <span className="block text-sm font-semibold">Keep hair accessories</span>
                <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                  {options.accessories
                    ? 'Clips, ribbons, bows, headbands, scrunchies and flowers stay in the hair, as in the photo.'
                    : 'Clips, ribbons, bows and headbands are left out; a ponytail, bun or braid keeps its shape with a plain tie in the hair’s colour.'}{' '}
                  Hats, glasses and headphones are always left out.
                </span>
              </span>
            </label>
          </div>

          <div>
            <label htmlFor="clone-hair-details" className="block">
              <StepTitle n={6} aside="Optional">
                Extra details
              </StepTitle>
            </label>
            <textarea
              id="clone-hair-details"
              value={details}
              maxLength={MAX_DETAILS}
              rows={3}
              onChange={(event) => setDetails(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  start()
                }
              }}
              placeholder="The fringe a little shorter, the hair in black…"
              className="block min-h-24 w-full resize-y rounded-2xl border border-zinc-200 bg-white/70 px-4 py-3 text-[15px] leading-relaxed transition outline-none placeholder:text-zinc-400 focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60"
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
              note={
                assumed
                  ? 'Price for the Bust framing; with Auto it follows the framing picked from the photo.'
                  : image
                    ? undefined
                    : 'Price at this size for a 3:4 photo; it updates once the photo is in.'
              }
              disabled={locked}
            />
            <Segmented
              label="Images"
              value={options.count}
              options={countOptions}
              onChange={(count) => setOptions({ count })}
              disabled={locked}
            />
            <div>
              <Segmented
                label="Resolution"
                value={options.resolution}
                options={resolutionOptions}
                onChange={(resolution) => setOptions({ resolution })}
                disabled={locked}
                size="card"
                columns={3}
              />
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                One sheet of three views, each {Math.floor(size.width / 3)}×{size.height}
                {assumed ? ' with the Bust framing' : ''}. The width divides by three, so a view can
                be cut out exactly.
              </p>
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
                      htmlFor="clone-hair-seed"
                      className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
                    >
                      Seed
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="clone-hair-seed"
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
                  {options.count} ×{' '}
                  {auto ? `${resolutions[options.resolution].label} auto` : size.label}
                </span>{' '}
                <span className="tabular-nums">
                  {size.width}×{size.height}
                </span>
                <br />
                <span className="inline-flex items-center gap-1" title={`Runs on ${provider.name}`}>
                  <provider.Logo className="size-3.5 rounded-[4px]" />
                  {models[options.model].name} Edit{provider.local ? '' : ' · 2 steps'}
                </span>
              </p>
            </div>
            <div
              className="shrink-0 text-right"
              title={
                provider.local
                  ? LOCAL_PRICE_NOTE
                  : `${provider.name}’s list price for the chosen model (on fal.ai, FLUX.2 also bills the images sent to it, per megapixel). Reading the hair first costs a fraction of a cent more, billed by tokens. An estimate: the actual cost is billed to your account.`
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
                !!image && !failed && <Sparkles className="size-5" aria-hidden="true" />
              )}
              {reading
                ? 'Reading the hair…'
                : locked
                  ? sending
                    ? 'Sending…'
                    : 'Generating…'
                  : preparing
                    ? 'Preparing photo…'
                    : failed
                      ? 'Remove the unreadable image'
                      : !image
                        ? 'Add a photo of the hairstyle to start'
                        : `Clone hair${options.count > 1 ? ` × ${options.count}` : ''}`}
            </Button>
          </div>

          {locked && (
            <p
              role="status"
              className="mt-3 flex items-start gap-2 rounded-xl bg-purple-500/10 px-3 py-2 text-xs text-purple-800 dark:text-purple-200"
            >
              <Lock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
              <span>
                {reading
                  ? `Step 1 of 2: a vision model on ${provider.name} reads the hair, which sets the framing.`
                  : `${sending ? `Sending to ${provider.name}.` : `${provider.name} is working on it.`} The form is locked until this run finishes; to change something, press Stop on the run below.`}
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
            Runs on {provider.name} in two steps: a vision model (Gemini) first reads the hair from
            the photos, then the image model styles the mannequin. The photos (scaled to 1536 px at
            most, without location or camera data), the mannequin image and your details are sent
            with your key and billed to your account there.
          </RunsOn>
        </div>
      </aside>

      <section aria-label="Results" className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-2">
        {notice && (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-800 dark:text-red-200"
          >
            <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span className="flex-1">{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="font-medium underline-offset-2 hover:underline"
            >
              Dismiss
            </button>
          </p>
        )}
        {generations.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-zinc-300/70 px-6 py-10 text-center dark:border-white/10">
            <p className="font-medium">Your hair clones will appear here</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              Any photo in, the same hairstyle on a mannequin out, from the front, the side and the
              back. Add the ones to keep to the Gallery, under Hair; the rest go when the page
              reloads.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {generations.length} {generations.length === 1 ? 'clone' : 'clones'}
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => confirmClearAll(generations.length) && clearAll(TOOL)}
                disabled={locked}
                title="Clear every clone from the list"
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
                action={generation.meta ? viewsAction : undefined}
              />
            ))}
          </>
        )}
      </section>
    </div>
  )
}
