import {
  ArrowLeft,
  ChevronDown,
  CircleAlert,
  Cloud,
  Dices,
  Image as ImageIcon,
  LoaderCircle,
  Lock,
  MapPin,
  Ruler,
  Shirt,
  Sparkles,
  Trash2,
  UserRound,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { formatMoney, useFalBalance } from '@/ai/fal/balance'
import { useFalConnection } from '@/ai/fal/connection'
import { providers } from '@/ai/providers'
import { Button } from '@/components/ui/Button'
import { openLightbox } from '@/components/ui/Lightbox'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { type Character, characterFile } from '@/tools/personal/characters/characters'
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
  MODEL_CATALOG,
  type ModelId,
  models,
  type OutputFormat,
  type PromptOptions,
  defaultOptions as promptDefaults,
  RECOMMENDED_MODEL,
  savedModel,
} from '../prompt/options'
import { formatPrice } from '../prompt/prices'
import type { PreparedReference } from '../prompt/references'
import { AspectFrame } from '../prompt/SizePicker'
import { useProjectForm } from '../prompt/useProjectForm'
import { bodyProportions, parseHeight } from './body'
import { ImageSlot, type Slot, useSlot } from './ImageSlot'
import { remixRunner } from './pipeline'
import {
  canKeepOriginal,
  imageNumbers,
  keptSize,
  MAX_DETAILS,
  type PersonBody,
  type Resolution,
  recipeLines,
  remixCost,
  remixSize,
  remixSteps,
  remixTitle,
  resolutions,
  type SwapRole,
  swapInfo,
  swapOrder,
} from './recipe'

export const TOOL = 'photo-remix'
const OPTIONS_KEY = 'photo-remix:options'

interface RemixOptions {
  model: ModelId
  count: PromptOptions['count']
  format: OutputFormat
  seed: string
  resolution: Resolution
  catalog: number
}

const defaults: RemixOptions = {
  model: RECOMMENDED_MODEL,
  count: 1,
  format: 'png',
  seed: '',
  resolution: 'hd',
  catalog: MODEL_CATALOG,
}

function loadOptions(): RemixOptions {
  try {
    return optionsFrom(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null') ?? {})
  } catch {
    return defaults
  }
}

/** Options as saved (in this browser or in a project), checked against this version. */
// biome-ignore lint/suspicious/noExplicitAny: read from storage, every field is checked.
function optionsFrom(v: any): RemixOptions {
  try {
    return {
      model: savedModel(v),
      count: [1, 2, 3, 4].includes(v.count) ? v.count : 1,
      format: v.format === 'jpeg' ? 'jpeg' : 'png',
      seed: typeof v.seed === 'string' && /^\d{0,10}$/.test(v.seed) ? v.seed : '',
      resolution: v.resolution in resolutions ? v.resolution : defaults.resolution,
      catalog: MODEL_CATALOG,
    }
  } catch {
    return defaults
  }
}

/** The whole form as a project keeps it, run or not: put back when the project opens. */
interface RemixForm {
  template?: PreparedReference
  /** The template's full-size copy. */
  original?: PreparedReference
  person?: PreparedReference
  outfit?: PreparedReference
  setting?: PreparedReference
  details: string
  /** The height and gender of the character picked as the person. */
  personBody?: PickedBody
  options: RemixOptions
}

/** A picked character's height and gender, kept while their photo is the person. */
interface PickedBody extends PersonBody {
  /** Whose: shown beside the height. */
  name: string
  /** The person photo's file name: another photo there drops the body. */
  file: string
}

/** A picked body as saved, checked. */
// biome-ignore lint/suspicious/noExplicitAny: read from storage, every field is checked.
function pickedFrom(v: any): PickedBody | undefined {
  if (!v || !Number.isFinite(v.cm) || typeof v.file !== 'string') return undefined
  return {
    cm: v.cm,
    gender: v.gender === 'male' ? 'male' : v.gender === 'female' ? 'female' : undefined,
    name: typeof v.name === 'string' ? v.name : '',
    file: v.file,
  }
}

/** The form of a new project: every input at its default. */
const EMPTY_FORM: RemixForm = { details: '', options: defaults }

/** What a run keeps to be put back in the form. */
interface RemixMeta {
  details: string
  resolution: Resolution
  roles: ('template' | SwapRole)[]
  /** The template's full-size copy, to keep it when the run is reused. */
  original?: PreparedReference
  /** The picked character's height and gender, sent with the person. */
  personBody?: PickedBody
}

const countOptions: SegmentOption<PromptOptions['count']>[] = [1, 2, 3, 4].map((n) => ({
  value: n as PromptOptions['count'],
  label: String(n),
}))

const formatOptions: SegmentOption<OutputFormat>[] = [
  { value: 'png', label: 'PNG', hint: 'Lossless' },
  { value: 'jpeg', label: 'JPEG', hint: 'Smaller file' },
]

const swapIcons: Record<SwapRole, typeof UserRound> = {
  person: UserRound,
  outfit: Shirt,
  setting: MapPin,
}

const roleLabel: Record<'template' | SwapRole, string> = {
  template: 'Template',
  person: 'Person',
  outfit: 'Outfit',
  setting: 'Setting',
}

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

export default function PhotoRemixTool() {
  const connection = useFalConnection()
  const balance = useFalBalance()
  const generations = useGenerations(TOOL)
  const [options, setOptionsState] = useState(loadOptions)
  const [details, setDetails] = useState('')
  const [advanced, setAdvanced] = useState(() => loadOptions().seed !== '')
  const [picked, setPicked] = useState<PickedBody>()

  const template = useSlot(true)
  const person = useSlot()
  const outfit = useSlot()
  const setting = useSlot()
  const swapSlots: Record<SwapRole, Slot> = { person, outfit, setting }
  const allSlots = [template, person, outfit, setting]

  const setOptions = (change: Partial<RemixOptions>) => {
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

  // Only ready swaps count: a slot still preparing blocks Generate instead.
  const swaps = new Set(swapOrder.filter((role) => swapSlots[role].state.status === 'ready'))
  const numbers = imageNumbers(swaps)
  const templateImage = template.state.prepared
  // A template restored without its full-size copy is kept at the prepared size.
  const original = template.state.original ?? templateImage
  // What the AI makes, and what the run gives: the template's own size when it is kept.
  const size = templateImage
    ? remixSize(templateImage.width, templateImage.height, options.resolution)
    : undefined
  // Always for an outfit swap: what was not swapped stays the template's own pixels.
  const keeping = canKeepOriginal(swaps, details) && !!original
  const finalSize = keeping && original ? keptSize(original.width, original.height) : size
  const trimmed = details.trim()
  // A picked character's body counts while their photo is the person; a height typed in the details wins.
  const personBody =
    picked && person.state.status !== 'empty' && person.state.name === picked.file
      ? picked
      : undefined
  const written = parseHeight(trimmed)
  const height = written ?? personBody
  const body = height ? bodyProportions(height.cm, height.gender) : undefined
  const steps = remixSteps(swaps, trimmed, keeping)
  // Images the AI receives in the swap step: the setting is never sent.
  const swapInputs = [template, person, outfit].flatMap((s) =>
    s.state.prepared ? [s.state.prepared] : [],
  )
  const priceOf = (model: ModelId) =>
    size && steps.length ? remixCost(model, steps, size, swapInputs) : undefined
  // Before the form is filled, the list shows one AI step at this resolution, for comparing.
  const side = resolutions[options.resolution].side
  const listPriceOf = (model: ModelId) =>
    priceOf(model) ?? models[model].price({ width: (side * 3) / 4, height: side })
  const each = priceOf(options.model)
  const total = each === undefined ? undefined : each * options.count
  const short = balance.status === 'ok' && total !== undefined && balance.balance.amount < total

  const preparing = allSlots.some((s) => s.state.status === 'preparing')
  const failed = allSlots.some((s) => s.state.status === 'error')
  const missing = !templateImage
    ? 'Add a template photo to start.'
    : !swaps.size && !trimmed
      ? 'Add a person, an outfit or a setting, or describe a change.'
      : null
  const canGenerate = !!connection && !missing && !preparing && !failed && !locked

  function start() {
    if (!connection || !canGenerate || !templateImage || !size || !finalSize) return
    const roles: RemixMeta['roles'] = ['template', ...swapOrder.filter((r) => swaps.has(r))]
    const references = roles.map((role) => {
      const prepared = (
        role === 'template' ? templateImage : swapSlots[role].state.prepared
      ) as PreparedReference
      return { ...prepared, role: roleLabel[role] }
    })
    const meta: RemixMeta = {
      details: trimmed,
      resolution: options.resolution,
      roles,
      original,
      ...(personBody && swaps.has('person') ? { personBody } : {}),
    }
    const runner = remixRunner({
      template: templateImage,
      person: swaps.has('person') ? person.state.prepared : undefined,
      outfit: swaps.has('outfit') ? outfit.state.prepared : undefined,
      setting: swaps.has('setting') ? setting.state.prepared : undefined,
      original: keeping ? original : undefined,
      details: trimmed,
      body:
        swaps.has('person') && personBody
          ? { cm: personBody.cm, gender: personBody.gender }
          : undefined,
      model: options.model,
      format: options.format,
      seed: options.seed,
      width: size.width,
      height: size.height,
    })
    setActiveId(
      generate(
        // Kept for the record and the file name; the runner writes each step's prompt.
        remixTitle(swaps, trimmed),
        { ...promptDefaults, ...options, size: promptDefaults.size },
        connection.key,
        references,
        { tool: TOOL, title: remixTitle(swaps, trimmed), size: finalSize, meta, runner },
      ),
    )
  }

  async function reuse(saved: Generation, scroll = true) {
    // A run read back from its project gets its images ready for fal again.
    const generation = await hydrate(saved)
    const meta = generation.meta as RemixMeta | undefined
    if (!meta) return
    const byRole = new Map(meta.roles.map((role, i) => [role, generation.references[i]]))
    template.restore(byRole.get('template'), meta.original)
    for (const role of swapOrder) swapSlots[role].restore(byRole.get(role))
    setDetails(meta.details)
    setPicked(pickedFrom(meta.personBody))
    const { model, count, format, seed } = generation.options
    setOptions({ model, count, format, seed, resolution: meta.resolution })
    if (seed) setAdvanced(true)
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // The form is kept with the open project, and comes back when it opens. The slots'
  // states are what changes; the slot objects are new each render.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above.
  const form = useMemo<RemixForm>(() => {
    const ready = (slot: Slot) => (slot.state.status === 'ready' ? slot.state.prepared : undefined)
    const images = {
      template: ready(template),
      original: template.state.status === 'ready' ? template.state.original : undefined,
      person: ready(person),
      outfit: ready(outfit),
      setting: ready(setting),
    }
    return {
      ...Object.fromEntries(Object.entries(images).filter(([, v]) => v)),
      details,
      ...(personBody ? { personBody } : {}),
      options,
    }
  }, [template.state, person.state, outfit.state, setting.state, details, personBody, options])
  function applyForm(f: RemixForm) {
    template.restore(f.template, f.original)
    person.restore(f.person)
    outfit.restore(f.outfit)
    setting.restore(f.setting)
    setDetails(f.details ?? '')
    setPicked(pickedFrom(f.personBody))
    const next = optionsFrom(f.options ?? {})
    setOptions(next)
    setAdvanced(next.seed !== '')
  }
  useProjectForm(
    TOOL,
    form,
    applyForm,
    (run) => reuse(run, false),
    () => applyForm(EMPTY_FORM),
  )

  /** Opens the form's images in the viewer, starting at one of them. */
  function view(role: 'template' | SwapRole) {
    const filled = (['template', ...swapOrder] as const).flatMap((r) => {
      const slotState = (r === 'template' ? template : swapSlots[r]).state
      return slotState.status === 'ready' && slotState.thumbUrl && slotState.prepared
        ? [
            {
              role: r,
              item: {
                src: slotState.thumbUrl,
                name: slotState.name ?? r,
                blob: slotState.prepared.blob,
                caption: `${roleLabel[r]} · ${slotState.prepared.width}×${slotState.prepared.height}`,
              },
            },
          ]
        : []
    })
    openLightbox(
      filled.map((f) => f.item),
      filled.findIndex((f) => f.role === role),
    )
  }

  /** A result becomes the template of the next remix. */
  function toTemplate(blob: Blob, name: string) {
    template.set(new File([blob], name, { type: blob.type }))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const resolutionOptions: SegmentOption<Resolution>[] = (
    Object.keys(resolutions) as Resolution[]
  ).map((id) => {
    const s = templateImage ? remixSize(templateImage.width, templateImage.height, id) : undefined
    return {
      value: id,
      label: resolutions[id].label,
      hint: s ? `${s.width}×${s.height}` : resolutions[id].hint,
    }
  })

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
      <section
        aria-label="Remix"
        aria-busy={locked}
        className="glass min-w-0 rounded-3xl p-4 sm:p-5 lg:col-start-1 lg:row-start-1"
      >
        <fieldset disabled={locked} className="min-w-0">
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            {/* 1. The photo everything is taken from. */}
            <div className="flex min-w-0 flex-col">
              <StepTitle n={1}>Template photo</StepTitle>
              <div className="flex-1">
                <ImageSlot
                  slot={template}
                  variant="template"
                  label="Template photo"
                  takes="Everything you do not swap"
                  empty="The photo to recreate: its pose, expression, angle and light are kept"
                  icon={<ImageIcon className="size-7" aria-hidden="true" />}
                  number={1}
                  disabled={locked}
                  onView={() => view('template')}
                />
              </div>
            </div>

            {/* 2. What replaces what. */}
            <div className="min-w-0">
              <StepTitle n={2} aside="Add only what should change">
                Swap in
              </StepTitle>
              <div className="space-y-2.5">
                {swapOrder.map((role) => {
                  const Icon = swapIcons[role]
                  return (
                    <ImageSlot
                      key={role}
                      slot={swapSlots[role]}
                      variant="swap"
                      label={swapInfo[role].label}
                      takes={swapInfo[role].takes}
                      empty={swapInfo[role].empty}
                      icon={<Icon className="size-6" aria-hidden="true" />}
                      number={numbers[role]}
                      disabled={locked}
                      onView={() => view(role)}
                      characters={
                        role === 'person'
                          ? {
                              fills:
                                'Sets their photo as the person to swap in, with their height and gender for the body.',
                              onPick: (c: Character) =>
                                setPicked({
                                  cm: c.cm,
                                  gender: c.gender,
                                  name: c.name,
                                  file: characterFile(c)?.name ?? '',
                                }),
                            }
                          : undefined
                      }
                    />
                  )
                })}
              </div>

              {/* What the result takes from where: updates as slots fill. */}
              <div className="mt-4 rounded-2xl bg-zinc-900/[0.03] p-3 dark:bg-white/[0.03]">
                <p className="mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                  The result
                </p>
                <ul className="flex flex-wrap gap-1.5 text-xs">
                  {recipeLines(swaps, keeping, details, personBody).map((line) => {
                    const swapped = line.from !== 'template'
                    return (
                      <li
                        key={line.what}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-1',
                          swapped
                            ? 'bg-fuchsia-500/12 text-fuchsia-800 ring-1 ring-fuchsia-400/40 dark:text-fuchsia-200'
                            : 'bg-zinc-900/5 text-zinc-600 dark:bg-white/5 dark:text-zinc-300',
                        )}
                      >
                        {line.what}
                        <ArrowLeft className="size-3 opacity-60" aria-label="from" />
                        <span className="font-semibold">
                          {line.from === 'details' ? 'Details' : roleLabel[line.from]}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>
          </div>

          {/* 3. Anything the images cannot say. */}
          <div className="mt-5">
            <label htmlFor="remix-details" className="block">
              <StepTitle n={3} aside="Optional">
                Extra details
              </StepTitle>
            </label>
            <textarea
              id="remix-details"
              value={details}
              maxLength={MAX_DETAILS}
              rows={2}
              onChange={(event) => setDetails(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  start()
                }
              }}
              placeholder="Smiling slightly, red lipstick, golden hour light, add sunglasses…"
              className="block min-h-16 w-full resize-y rounded-2xl border border-zinc-200 bg-white/70 px-4 py-3 text-[15px] leading-relaxed transition outline-none placeholder:text-zinc-400 focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60"
            />
            {body && (
              <p className="mt-2 flex items-start gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <Ruler className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  <span className="font-medium text-zinc-700 dark:text-zinc-200">
                    {body.cm} cm{body.gender ? `, ${body.gender}` : ''}
                  </span>{' '}
                  {!written && personBody?.name ? `(${personBody.name}) ` : ''}is sent as
                  proportions, which the AI follows better than a number: 1:
                  {body.heads} head-to-body, legs about {Math.round(body.legShare * 100)}% of the
                  height, shoulders about {body.shoulderCm} cm wide. The body is redrawn, so the
                  original pixels are not kept.
                  {!written && personBody && (
                    <>
                      {' '}
                      <button
                        type="button"
                        onClick={() => setPicked(undefined)}
                        className="font-medium text-purple-700 hover:underline dark:text-purple-300"
                      >
                        Keep the template’s body instead
                      </button>
                    </>
                  )}
                </span>
              </p>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-3 border-t border-zinc-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
            <div className="flex items-center gap-3">
              {finalSize ? (
                <AspectFrame size={finalSize} box={36} active />
              ) : (
                <span className="size-9 rounded-lg border-2 border-dashed border-zinc-300 dark:border-white/15" />
              )}
              <p className="text-xs leading-snug whitespace-nowrap text-zinc-500 dark:text-zinc-400">
                <span className="font-medium text-zinc-800 dark:text-zinc-100">
                  {options.count} ×{' '}
                  {finalSize ? finalSize.label : resolutions[options.resolution].label}
                </span>{' '}
                {finalSize && (
                  <span className="tabular-nums">
                    {finalSize.width}×{finalSize.height}
                  </span>
                )}
                <br />
                <span className="inline-flex items-center gap-1" title="Runs on fal.ai">
                  <providers.fal.Logo className="size-3.5 rounded-[4px]" />
                  {models[options.model].name} Edit
                  {steps.length > 1 ? ` · ${steps.length} steps` : ''}
                </span>
              </p>
            </div>
            <div
              className="text-right sm:ml-auto"
              title="fal’s list price for the chosen model: each AI step bills its result (FLUX.2 also the images sent to it, per megapixel); the cut-out costs a fraction of a cent. An estimate: fal bills the actual cost to your account."
            >
              <p className="text-lg leading-tight font-bold tabular-nums">
                {each === undefined ? '–' : `≈ ${formatPrice(each)}`}
                <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {' '}
                  / image
                </span>
              </p>
              <p className="text-xs whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400">
                {total !== undefined && options.count > 1
                  ? `${formatPrice(total)} for ${options.count} · `
                  : ''}
                {steps.length > 1 ? `${steps.length} steps · list price` : 'list price'}
              </p>
            </div>
            <Button
              variant="primary"
              size="lg"
              onClick={start}
              disabled={!canGenerate}
              className="sm:min-w-52"
              title={`${isMac ? '⌘' : 'Ctrl'}+Enter`}
            >
              {preparing || locked ? (
                <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-5" aria-hidden="true" />
              )}
              {locked
                ? sending
                  ? 'Sending…'
                  : 'Generating…'
                : preparing
                  ? 'Preparing images…'
                  : failed
                    ? 'Remove the unreadable image'
                    : `Remix ${options.count > 1 ? `${options.count} photos` : 'photo'}`}
            </Button>
          </div>

          {missing && !locked && (
            <p className="mt-3 text-right text-xs text-zinc-500 dark:text-zinc-400">{missing}</p>
          )}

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
              Runs on fal.ai: the images (scaled to 1536 px at most, without location or camera
              data) and your details are sent with your key and billed to your fal account. A new
              setting is laid in behind the person here in your browser; only that picture is sent,
              not the setting photo itself. Only use photos of people who agreed to it.{' '}
              <Link to="/settings#ai" className="underline decoration-dotted hover:text-purple-600">
                AI settings
              </Link>
            </span>
          </p>
        </fieldset>
      </section>

      <aside className="glass space-y-6 rounded-3xl p-5 sm:p-6 lg:sticky lg:top-24 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        <fieldset disabled={locked} className="min-w-0 space-y-6">
          <ModelSelect
            value={options.model}
            onChange={(model) => setOptions({ model })}
            priceOf={listPriceOf}
            note={
              priceOf(options.model) === undefined
                ? 'Price of one AI step at this resolution; the full price shows once the photos are in.'
                : undefined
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
              The result keeps the template’s shape
              {size ? ` (${size.ratio})` : ''}.
              {keeping
                ? ' For an outfit swap, the result has the template’s own size: only the new outfit comes from the AI, the face, skin and light stay the template’s.'
                : ''}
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
                    htmlFor="remix-seed"
                    className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
                  >
                    Seed
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="remix-seed"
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
                </div>
              </div>
            )}
          </div>
        </fieldset>
      </aside>

      <section aria-label="Results" className="min-w-0 space-y-4 lg:col-start-1 lg:row-start-2">
        {generations.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-zinc-300/70 px-6 py-10 text-center dark:border-white/10">
            <p className="font-medium">Your remixes will appear here</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              Same photo, new person, outfit or place. Use a result as the next template to keep
              going. Each remix is saved in the project above.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {generations.length} {generations.length === 1 ? 'remix' : 'remixes'}
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => confirmClearAll(generations.length) && clearAll(TOOL)}
                disabled={locked}
                title="Delete every remix of this project"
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
                onUseAsReference={toTemplate}
                useAsReferenceLabel="Use as the template"
                locked={locked}
              />
            ))}
          </>
        )}
      </section>
    </div>
  )
}
