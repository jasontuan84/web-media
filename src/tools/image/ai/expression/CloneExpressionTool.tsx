import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  Cloud,
  Dices,
  LoaderCircle,
  Lock,
  ScanFace,
  Sparkles,
  Trash2,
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
import { addCustomRef, useCustomRefs } from '../character/customRefs'
import { describeRef } from '../character/describeRef'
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
import { formatPrice } from '../prompt/prices'
import { type PreparedReference, prepareReference } from '../prompt/references'
import { AspectFrame } from '../prompt/SizePicker'
import { useProjectForm } from '../prompt/useProjectForm'
import { ImageSlot, useSlot } from '../remix/ImageSlot'
import { REMIX_REFERENCE_SIDE, remixSize } from '../remix/recipe'
import { cloneExpressionRunner } from './pipeline'
import {
  baseHeadUrl,
  cloneExpressionCost,
  type Gender,
  genders,
  HEAD_SIZE,
  type Intensity,
  intensities,
  labelOfNote,
  MAX_DETAILS,
} from './recipe'

export const TOOL = 'clone-expression'
const OPTIONS_KEY = 'clone-expression:options'

/** Always 1K, in the shape of the sheets' faces, so results sit beside them. */
const SIZE = { ...remixSize(HEAD_SIZE.width, HEAD_SIZE.height, '1k'), label: '1K head' }

interface CloneOptions {
  model: ModelId
  count: PromptOptions['count']
  format: OutputFormat
  seed: string
  gender: Gender
  intensity: Intensity
  catalog: number
}

const defaults: CloneOptions = {
  model: RECOMMENDED_MODEL,
  count: 1,
  format: 'png',
  seed: '',
  gender: 'female',
  intensity: 'same',
  catalog: MODEL_CATALOG,
}

function loadOptions(): CloneOptions {
  try {
    return optionsFrom(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null') ?? {})
  } catch {
    return defaults
  }
}

/** Options as saved (in this browser or in a project), checked against this version. */
// biome-ignore lint/suspicious/noExplicitAny: read from storage, every field is checked.
function optionsFrom(v: any): CloneOptions {
  try {
    return {
      model: savedModel(v),
      count: [1, 2, 3, 4].includes(v.count) ? v.count : 1,
      format: v.format === 'jpeg' ? 'jpeg' : 'png',
      seed: typeof v.seed === 'string' && /^\d{0,10}$/.test(v.seed) ? v.seed : '',
      gender: v.gender in genders ? v.gender : defaults.gender,
      intensity: v.intensity in intensities ? v.intensity : defaults.intensity,
      catalog: MODEL_CATALOG,
    }
  } catch {
    return defaults
  }
}

/** The whole form as a project keeps it. */
interface CloneForm {
  photo?: PreparedReference
  details: string
  options: CloneOptions
}

const EMPTY_FORM: CloneForm = { details: '', options: defaults }

/** What a run keeps to be put back in the form; the photo is its only reference. */
interface CloneMeta {
  details: string
  gender: Gender
  intensity: Intensity
}

const countOptions: SegmentOption<PromptOptions['count']>[] = [1, 2, 3, 4].map((n) => ({
  value: n as PromptOptions['count'],
  label: String(n),
}))

const formatOptions: SegmentOption<OutputFormat>[] = [
  { value: 'png', label: 'PNG', hint: 'Lossless' },
  { value: 'jpeg', label: 'JPEG', hint: 'Smaller file' },
]

const intensityOptions: SegmentOption<Intensity>[] = (Object.keys(intensities) as Intensity[]).map(
  (id) => ({ value: id, label: intensities[id].label, hint: intensities[id].hint }),
)

/** A result's place among the saved expressions: one per image, so saving twice keeps one. */
const savedId = (generation: Generation, index: number) => `${generation.id}:${index}`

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

/** Female or male: the two neutral heads the expression is sculpted on. */
function HeadPicker({ value, onChange }: { value: Gender; onChange: (gender: Gender) => void }) {
  return (
    <div role="radiogroup" aria-label="Mannequin head" className="grid grid-cols-2 gap-2.5">
      {(Object.keys(genders) as Gender[]).map((gender) => {
        const on = gender === value
        return (
          // biome-ignore lint/a11y/useSemanticElements: a picture card, not a radio input.
          <button
            key={gender}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(gender)}
            className={cn(
              'overflow-hidden rounded-2xl border-2 text-left transition',
              on
                ? 'border-purple-500 ring-4 ring-purple-500/15'
                : 'border-transparent opacity-70 hover:opacity-100',
            )}
          >
            <img
              src={baseHeadUrl(gender)}
              alt=""
              style={{ aspectRatio: `${HEAD_SIZE.width} / ${HEAD_SIZE.height}` }}
              className="w-full bg-zinc-800 object-cover"
            />
            <span className="block bg-zinc-900/[0.03] px-3 py-1.5 text-sm font-medium dark:bg-white/[0.04]">
              {genders[gender].label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export default function CloneExpressionTool() {
  const connection = useFalConnection()
  const balance = useFalBalance()
  const generations = useGenerations(TOOL)
  const [options, setOptionsState] = useState(loadOptions)
  const [details, setDetails] = useState('')
  const [advanced, setAdvanced] = useState(() => loadOptions().seed !== '')
  const photo = useSlot()
  // Every saved expression, to mark the results already among them.
  const savedFemale = useCustomRefs('expression', 'female')
  const savedMale = useCustomRefs('expression', 'male')
  const saved = new Set([...savedFemale.items, ...savedMale.items].map((item) => item.id))
  const [saving, setSaving] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  const setOptions = (change: Partial<CloneOptions>) => {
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
  const trimmed = details.trim()
  const priceOf = (model: ModelId) =>
    image ? cloneExpressionCost(model, SIZE, image) : cloneExpressionCost(model, SIZE, SIZE)
  const each = priceOf(options.model)
  const total = each * options.count
  const short = balance.status === 'ok' && !!image && balance.balance.amount < total

  const preparing = photo.state.status === 'preparing'
  const failed = photo.state.status === 'error'
  const canGenerate = !!connection && !!image && !preparing && !locked

  const title = `${genders[options.gender].label} expression`

  function start() {
    if (!connection || !canGenerate || !image) return
    const meta: CloneMeta = {
      details: trimmed,
      gender: options.gender,
      intensity: options.intensity,
    }
    const runner = cloneExpressionRunner({
      photo: image,
      gender: options.gender,
      intensity: options.intensity,
      details: trimmed,
      model: options.model,
      format: options.format,
      seed: options.seed,
      width: SIZE.width,
      height: SIZE.height,
    })
    const name = trimmed ? `${title}: ${trimmed}` : title
    setNotice(null)
    setActiveId(
      generate(
        name,
        { ...promptDefaults, ...options, size: promptDefaults.size },
        connection.key,
        [{ ...image, role: 'Expression' }],
        { tool: TOOL, title: name, size: SIZE, meta, runner },
      ),
    )
  }

  async function reuse(saved: Generation, scroll = true) {
    const generation = await hydrate(saved)
    const meta = generation.meta as CloneMeta | undefined
    if (!meta) return
    photo.restore(generation.references[0])
    setDetails(meta.details)
    const { model, count, format, seed } = generation.options
    setOptions({
      model,
      count,
      format,
      seed,
      gender: meta.gender,
      intensity: meta.intensity in intensities ? meta.intensity : 'same',
    })
    if (seed) setAdvanced(true)
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: the slot's state is what changes.
  const form = useMemo<CloneForm>(
    () => ({ ...(image ? { photo: image } : {}), details, options }),
    [photo.state, details, options],
  )
  function applyForm(f: CloneForm) {
    photo.restore(f.photo)
    setDetails(f.details ?? '')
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

  function view() {
    const { thumbUrl, prepared, name } = photo.state
    if (!thumbUrl || !prepared) return
    openLightbox(
      [
        {
          src: thumbUrl,
          name: name ?? 'photo',
          blob: prepared.blob,
          caption: `Expression · ${prepared.width}×${prepared.height}`,
        },
      ],
      0,
    )
  }

  /** Keeps a result as a custom expression of Character Create, under the name read from the photo. */
  const saveAction: SlotAction = {
    label: 'Save to my expressions',
    title: 'Save to my expressions: use it in Character Create, Expression, Custom',
    icon: <BookmarkPlus className="size-4" aria-hidden="true" />,
    state: (slot) => {
      const generation = generations.find((g) => g.slots.includes(slot))
      if (!generation) return undefined
      const id = savedId(generation, generation.slots.indexOf(slot))
      if (saving === id)
        return {
          icon: <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />,
          title: 'Saving…',
        }
      return saved.has(id)
        ? {
            icon: <BookmarkCheck className="size-4" aria-hidden="true" />,
            title: 'Saved in my expressions',
          }
        : undefined
    },
    onClick: async (blob, name, generation, slot) => {
      const meta = generation.meta as CloneMeta | undefined
      const gender = meta?.gender ?? options.gender
      const id = savedId(generation, generation.slots.indexOf(slot))
      const label = labelOfNote(slot.note)
      if (saved.has(id)) {
        setNotice({ ok: true, text: `“${label}” is already in your ${gender} expressions.` })
        return
      }
      setSaving(id)
      try {
        const prepared = await prepareReference(
          new File([blob], name, { type: blob.type }),
          REMIX_REFERENCE_SIDE,
        )
        // The expression in words, as the sheets' faces have it: read from the mannequin.
        const read = connection
          ? await describeRef('expression', prepared.dataUrl, connection.key)
          : { problem: 'no fal key connected' }
        const detail = read.detail
        await addCustomRef('expression', gender, prepared, label, id, undefined, detail)
        setNotice({
          ok: true,
          text: `Saved “${label}” to your ${gender} expressions${read.detail ? ', with the expression in words.' : `, without words: the expression could not be read (${read.problem}).`}`,
        })
      } catch (error) {
        setNotice({
          ok: false,
          text: error instanceof Error ? error.message : 'The image could not be saved.',
        })
      } finally {
        setSaving(null)
      }
    },
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
      <section
        aria-label="Clone expression"
        aria-busy={locked}
        className="glass min-w-0 rounded-3xl p-4 sm:p-5 lg:col-start-1 lg:row-start-1"
      >
        <fieldset disabled={locked} className="min-w-0">
          <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col">
              <StepTitle n={1}>Photo with the face</StepTitle>
              <div className="flex-1">
                <ImageSlot
                  slot={photo}
                  variant="template"
                  label="Face photo"
                  takes="Only the facial expression: not the face, hair or head angle"
                  empty="A photo of a person with their face clearly visible, ideally from the front"
                  icon={<ScanFace className="size-7" aria-hidden="true" />}
                  number={1}
                  disabled={locked}
                  onView={view}
                />
              </div>
            </div>

            <div className="min-w-0">
              <StepTitle n={2}>Clone onto</StepTitle>
              <HeadPicker value={options.gender} onChange={(gender) => setOptions({ gender })} />
              <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                The same expression on a white mannequin head, facing the camera on a dark grey
                backdrop: framed like the faces of Character Create’s expression sheets, so a result
                can join them.
              </p>
            </div>
          </div>

          <div className="mt-5">
            <StepTitle n={3}>Intensity</StepTitle>
            <Segmented
              label="Intensity"
              value={options.intensity}
              options={intensityOptions}
              onChange={(intensity) => setOptions({ intensity })}
              disabled={locked}
              size="card"
              columns={3}
            />
            <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
              Faces in photos are often subtle; Stronger makes the same expression clearer on a
              mannequin, without turning it into another one.
            </p>
          </div>

          <div className="mt-5">
            <label htmlFor="expression-details" className="block">
              <StepTitle n={4} aside="Optional">
                Extra details
              </StepTitle>
            </label>
            <textarea
              id="expression-details"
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
              placeholder="Eyes looking at the camera, mouth a little more open…"
              className="block min-h-16 w-full resize-y rounded-2xl border border-zinc-200 bg-white/70 px-4 py-3 text-[15px] leading-relaxed transition outline-none placeholder:text-zinc-400 focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60"
            />
          </div>

          <div className="mt-4 flex flex-col gap-3 border-t border-zinc-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
            <div className="flex items-center gap-3">
              <AspectFrame size={SIZE} box={36} active />
              <p className="text-xs leading-snug whitespace-nowrap text-zinc-500 dark:text-zinc-400">
                <span className="font-medium text-zinc-800 dark:text-zinc-100">
                  {options.count} × 1K head
                </span>{' '}
                <span className="tabular-nums">
                  {SIZE.width}×{SIZE.height}
                </span>
                <br />
                <span className="inline-flex items-center gap-1" title="Runs on fal.ai">
                  <providers.fal.Logo className="size-3.5 rounded-[4px]" />
                  {models[options.model].name} Edit · 3 steps
                </span>
              </p>
            </div>
            <div
              className="text-right sm:ml-auto"
              title={
                models[options.model].tokens
                  ? 'An estimate from fal’s token prices: Nano Banana 3 bills its thinking, the image and the two images sent to it by tokens, so the actual cost varies a little; the note on each result shows what fal billed for it. Finding and reading the face and mouth first cost a fraction of a cent more. fal bills the actual cost to your account.'
                  : 'fal’s list price for the chosen model (FLUX.2 also bills the two images sent to it, per megapixel). Finding and reading the face and mouth first cost a fraction of a cent more, billed by tokens. An estimate: fal bills the actual cost to your account.'
              }
            >
              <p className="text-lg leading-tight font-bold tabular-nums">
                ≈ {formatPrice(each)}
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
                  ? 'Preparing photo…'
                  : failed
                    ? 'Remove the unreadable image'
                    : `Clone expression${options.count > 1 ? ` × ${options.count}` : ''}`}
            </Button>
          </div>

          {!image && !preparing && !failed && !locked && (
            <p className="mt-3 text-right text-xs text-zinc-500 dark:text-zinc-400">
              Add a photo of a face to start.
            </p>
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
              Runs on fal.ai: a vision model (Gemini, through fal’s OpenRouter) finds the face and
              the mouth, describes the expression area by area (forehead, eyebrows, eyes and cheeks,
              nose, mouth, chin) from a close crop and reads the mouth from its own closer crop; the
              image model then sculpts that expression into the faceless mannequin. A photo with no
              face stops after the first step. The photo (scaled to 1536 px at most, without
              location or camera data), the crops, the mannequin and your details are sent with your
              key and billed to your fal account.{' '}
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
                    htmlFor="expression-seed"
                    className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
                  >
                    Seed
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="expression-seed"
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
        {notice && (
          <p
            role={notice.ok ? 'status' : 'alert'}
            className={cn(
              'flex items-start gap-2 rounded-xl px-3 py-2 text-xs',
              notice.ok
                ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                : 'bg-red-500/10 text-red-800 dark:text-red-200',
            )}
          >
            {notice.ok ? (
              <CircleCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            )}
            <span className="flex-1">
              {notice.text}
              {notice.ok && (
                <>
                  {' '}
                  Pick it in{' '}
                  <Link to="/tools/character-create" className="font-medium underline">
                    Character Create
                  </Link>
                  , Expression, Custom.
                </>
              )}
            </span>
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
            <p className="font-medium">Your expression clones will appear here</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              Any face in, the same expression on a mannequin head out. Save the ones you like to
              your expressions and use them in Character Create. Each run is saved in the project
              above.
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
                title="Delete every clone of this project"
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
                action={generation.meta ? saveAction : undefined}
              />
            ))}
          </>
        )}
      </section>
    </div>
  )
}
