import {
  ArrowLeft,
  ChevronDown,
  CircleAlert,
  Cloud,
  Dices,
  LoaderCircle,
  Lock,
  MapPin,
  PersonStanding,
  Shirt,
  Smile,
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
import { type Character, withNotes } from '@/tools/personal/characters/characters'
import { CameraConflicts, CameraPanel } from '../camera/CameraPanel'
import { type CameraSettings, DEFAULT_CAMERA, sanitizeCamera } from '../camera/camera'
import { describeShot } from '../camera/shot'
import { characterSubject } from '../camera/subject'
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
  referencesCost,
  savedModel,
} from '../prompt/options'
import { formatPrice } from '../prompt/prices'
import { type PreparedReference, prepareReference } from '../prompt/references'
import { AspectFrame } from '../prompt/SizePicker'
import { useProjectForm } from '../prompt/useProjectForm'
import {
  type BodyGender,
  DEFAULT_AGE,
  DEFAULT_HEIGHTS,
  heightForGender,
  heightScore,
  MIN_AGE,
  typicalHeight,
} from '../remix/body'
import { ImageSlot, useSlot } from '../remix/ImageSlot'
import { type Resolution, resolutions } from '../remix/recipe'
import { preparedOf, restoreCustomRef, useCustomRefs } from './customRefs'
import { Mannequin } from './Mannequin'
import { ObjectPicker, type ReadyObject, useObjects } from './ObjectPicker'
import { characterRunner } from './pipeline'
import { RefPicker, type WordChoice } from './RefPicker'
import {
  customPick,
  freshPick,
  type PosePick,
  pickExpression,
  pickPose,
  pickTitle,
  type RefPick,
  refSize,
  withLiveDetail,
} from './refs'
import {
  type CharacterSpec,
  characterSize,
  characterTitle,
  defaultOutfit,
  type Expression,
  expressions,
  type Framing,
  faceHidden,
  framingOrder,
  framings,
  MAX_AGE,
  MAX_DESCRIPTION,
  MAX_HEIGHT,
  MAX_OBJECTS,
  MIN_HEIGHT,
  missingInput,
  planImages,
  poseOf,
  proportionsOf,
  usesGuide,
  viewOf,
} from './spec'
import { TaggedDescription } from './TaggedDescription'

export const TOOL = 'character-create'
// v2: 2K became the default (same price on Nano Banana Pro, more detail in the face).
const OPTIONS_KEY = 'character-create:options:v2'

interface CharacterOptions {
  model: ModelId
  count: PromptOptions['count']
  format: OutputFormat
  seed: string
  resolution: Resolution
  catalog: number
}

const defaults: CharacterOptions = {
  model: RECOMMENDED_MODEL,
  count: 1,
  format: 'png',
  seed: '',
  resolution: '2k',
  catalog: MODEL_CATALOG,
}

function loadOptions(): CharacterOptions {
  try {
    return optionsFrom(JSON.parse(localStorage.getItem(OPTIONS_KEY) ?? 'null') ?? {})
  } catch {
    return defaults
  }
}

/** Options as saved (in this browser or in a project), checked against this version. */
// biome-ignore lint/suspicious/noExplicitAny: read from storage, every field is checked.
function optionsFrom(v: any): CharacterOptions {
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
interface CharacterForm {
  heightText: string
  ageText: string
  gender: BodyGender
  framing: Framing
  angle: number
  /** Height, aim and lens; without it the photographer's default, eye level and 85 mm. */
  camera?: CameraSettings
  turnaround: boolean
  expression: Expression
  pose?: PosePick
  face?: RefPick
  description: string
  character?: PreparedReference
  outfit?: PreparedReference
  setting?: PreparedReference
  objects: ReadyObject[]
  options: CharacterOptions
}

/** The form of a new project: every input at its default. */
const EMPTY_FORM: CharacterForm = {
  heightText: String(DEFAULT_HEIGHTS.female),
  ageText: String(DEFAULT_AGE),
  gender: 'female',
  framing: 'face',
  angle: 0,
  turnaround: false,
  expression: 'neutral',
  description: '',
  objects: [],
  options: defaults,
}

/** What a run keeps to be put back in the form. */
interface CharacterMeta {
  spec: CharacterSpec
  resolution: Resolution
  /** What each reference was, in order; a refine run starts with the result. */
  roles: ('result' | 'character' | 'outfit' | 'setting' | 'object' | 'pose' | 'face')[]
  /** The @tag of each object reference, in order. */
  objectTags?: string[]
  /** The camera set by hand, to put back in the form. */
  camera?: CameraSettings
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

const countOptions: SegmentOption<PromptOptions['count']>[] = [1, 2, 3, 4].map((n) => ({
  value: n as PromptOptions['count'],
  label: String(n),
}))

const formatOptions: SegmentOption<OutputFormat>[] = [
  { value: 'png', label: 'PNG', hint: 'Lossless' },
  { value: 'jpeg', label: 'JPEG', hint: 'Smaller file' },
]

const genderOptions: SegmentOption<BodyGender>[] = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
]

/** The expressions the sheets have no face for, chosen in words. */
const WORDS: WordChoice[] = [
  {
    id: 'tearfulSmile',
    label: expressions.tearfulSmile.label,
    hint: 'Smiling through tears, moved and relieved',
  },
  {
    id: 'silentTears',
    label: expressions.silentTears.label,
    hint: 'A still face, tears running quietly down both cheeks',
  },
]

/** How much of a picked pose the framing shows. */
const poseFraming: Record<Framing, string> = {
  face: 'Close-up: only the head, the shoulders and a hand at the face show of this pose.',
  half: 'Half body: the upper body of the pose, waist up; the legs are out of the picture.',
  full: 'Full body: the whole pose; a seated or floor pose gets a squarer picture.',
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** Shown in the preview until height, age and gender are in. */
const SAMPLE = { age: 25, gender: 'female' as BodyGender }

function StepTitle({ n, children, aside }: { n: number; children: string; aside?: string }) {
  return (
    <span className="mb-3 flex items-center gap-2 text-sm font-semibold">
      <span className="grid size-5 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-500 text-[11px] text-white">
        {n}
      </span>
      {children}
      {aside && (
        <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">{aside}</span>
      )}
    </span>
  )
}

const inputClass =
  'h-12 w-full rounded-2xl border border-zinc-200 bg-white/70 pr-14 pl-4 text-lg font-semibold tabular-nums outline-none transition focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:opacity-60 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60'

/** A number field's text as a number, or undefined while it is empty or not a number. */
const numberOf = (text: string) => {
  const n = Number(text.replace(',', '.'))
  return text.trim() === '' || !Number.isFinite(n) ? undefined : n
}

export default function CharacterCreateTool() {
  const connection = useFalConnection()
  const balance = useFalBalance()
  const generations = useGenerations(TOOL)
  const [options, setOptionsState] = useState(loadOptions)
  const [advanced, setAdvanced] = useState(() => loadOptions().seed !== '')

  const [heightText, setHeightText] = useState(String(DEFAULT_HEIGHTS.female))
  const [ageText, setAgeText] = useState(String(DEFAULT_AGE))
  const [gender, setGender] = useState<BodyGender>('female')
  const [framing, setFraming] = useState<Framing>('face')
  const [angle, setAngle] = useState(0)
  const [rig, setRig] = useState<CameraSettings>()
  const [turnaround, setTurnaround] = useState(false)
  const [expression, setExpression] = useState<Expression>('neutral')
  const [pose, setPose] = useState<PosePick>()
  const [face, setFace] = useState<RefPick>()
  const [description, setDescription] = useState('')

  const character = useSlot()
  const outfit = useSlot()
  const setting = useSlot()
  const objects = useObjects()
  const slots = [character, outfit, setting]

  const setOptions = (change: Partial<CharacterOptions>) => {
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

  const cm = numberOf(heightText)
  const age = numberOf(ageText)
  const bodyMissing = missingInput({ cm, age, gender })
  // Until the form is complete, the preview takes what is there (always the
  // chosen gender) and fills the rest with a usual body.
  const okAge = age !== undefined && age >= MIN_AGE && age <= MAX_AGE
  const okCm = cm !== undefined && cm >= MIN_HEIGHT && cm <= MAX_HEIGHT
  const bodyGender = gender ?? SAMPLE.gender
  const bodyAge = okAge ? (age as number) : SAMPLE.age
  const body = {
    gender: bodyGender,
    age: bodyAge,
    cm: okCm ? (cm as number) : Math.round(typicalHeight(bodyAge, bodyGender).mean),
  }
  const p = proportionsOf(body)
  const typical = typicalHeight(body.age, body.gender)
  const unusual = !bodyMissing && Math.abs(heightScore(body.cm, body.age, body.gender)) > 2.5

  // The user's own pose and face images; a custom pick sends the words its image has now.
  const customPoses = useCustomRefs('pose', body.gender).items
  const customFaces = useCustomRefs('expression', body.gender).items
  const livePose = pose && withLiveDetail(pose, customPoses)
  const liveFace = face && withLiveDetail(face, customFaces)

  const baseSpec: CharacterSpec = {
    ...body,
    framing,
    angle,
    turnaround,
    expression,
    ...(livePose ? { pose: livePose } : {}),
    ...(liveFace ? { face: liveFace } : {}),
    description: description.trim(),
  }
  // A camera set by hand replaces the default one; a turnaround sheet keeps its own.
  const camera = rig && !turnaround ? { ...rig, direction: angle } : undefined
  const shot = camera && !bodyMissing ? describeShot(camera, characterSubject(baseSpec)) : undefined
  const spec: CharacterSpec = shot ? { ...baseSpec, camera: shot } : baseSpec
  // What the camera panel shows: the hand-set camera, or the default one at eye height.
  const shown: CameraSettings = rig
    ? { ...rig, direction: angle }
    : {
        ...DEFAULT_CAMERA,
        direction: angle,
        height: bodyMissing ? DEFAULT_CAMERA.height : characterSubject(baseSpec).eyeCm,
        lens: '85mm',
      }
  const posed = poseOf(spec)
  const characterImage = character.state.status === 'ready' ? character.state.prepared : undefined
  const outfitImage = outfit.state.status === 'ready' ? outfit.state.prepared : undefined
  const settingImage = setting.state.status === 'ready' ? setting.state.prepared : undefined
  const objectImages = objects.ready
  const objectIds = objects.items.filter((i) => i.status === 'ready' && i.prepared).map((i) => i.id)
  // The images as fal will receive them, numbered as the prompt names them.
  const formPlan = planImages({
    spec,
    character: characterImage,
    outfit: outfitImage,
    setting: settingImage,
    objects: objectImages.map((o) => ({ name: o.tag })),
  })
  const imageNumbers = formPlan.numbers
  const objectNumbers = new Map(
    (imageNumbers.objects ?? []).map((o, i) => [objectIds[i], o.n] as const),
  )
  const size = characterSize(framing, turnaround, options.resolution, posed?.seat)
  const view = viewOf(angle)
  const outfitDefault = defaultOutfit(body.age)

  // What the model receives besides the prompt: the photos, and the guide drawn at 1024 px.
  const guideScale = Math.min(1, 1024 / Math.max(size.width, size.height))
  const inputs = [
    ...(characterImage ? [characterImage] : []),
    ...(outfitImage ? [outfitImage] : []),
    ...(settingImage ? [settingImage] : []),
    ...objectImages,
    ...(posed ? [refSize('pose', posed)] : []),
    ...(face ? [refSize('expression', face)] : []),
    ...(usesGuide(spec)
      ? [{ width: size.width * guideScale, height: size.height * guideScale }]
      : []),
  ]
  const priceOf = (model: ModelId) => models[model].price(size) + referencesCost(model, inputs)
  const each = priceOf(options.model)
  const total = each * options.count
  const short = balance.status === 'ok' && balance.balance.amount < total
  const sendsImages = inputs.length > 0

  const preparing = slots.some((s) => s.state.status === 'preparing') || objects.preparing
  const failed = slots.some((s) => s.state.status === 'error') || objects.failed
  // Each model takes so many images; more would be dropped by fal without a word.
  const imageCount = formPlan.order.length
  const maxImages = models[options.model].maxImages
  const tooMany = imageCount > maxImages
  // The user's own pose and face images, kept with the run so its project has them.
  const customPose = posed?.custom && customPoses.find((i) => i.id === posed.custom?.id)
  const customFace = face?.custom && customFaces.find((i) => i.id === face.custom?.id)
  const customMissing = (!!posed?.custom && !customPose) || (!!face?.custom && !customFace)
  const canGenerate =
    !!connection && !bodyMissing && !preparing && !failed && !locked && !tooMany && !customMissing

  function start() {
    if (!connection || !canGenerate) return
    const roles: CharacterMeta['roles'] = [
      ...(characterImage ? (['character'] as const) : []),
      ...(outfitImage ? (['outfit'] as const) : []),
      ...(settingImage ? (['setting'] as const) : []),
      ...objectImages.map(() => 'object' as const),
      ...(customPose ? (['pose'] as const) : []),
      ...(customFace ? (['face'] as const) : []),
    ]
    const references = [
      ...(characterImage ? [{ ...characterImage, role: 'Character' }] : []),
      ...(outfitImage ? [{ ...outfitImage, role: 'Outfit' }] : []),
      ...(settingImage ? [{ ...settingImage, role: 'Setting' }] : []),
      ...objectImages.map(({ tag, ...o }) => ({ ...o, role: `@${tag}` })),
      ...(customPose ? [{ ...preparedOf(customPose), role: 'Pose' }] : []),
      ...(customFace ? [{ ...preparedOf(customFace), role: 'Expression' }] : []),
    ]
    const extras = [...(settingImage ? ['Setting'] : []), ...objectImages.map((o) => `@${o.tag}`)]
    const title = [characterTitle(spec), ...extras].join(' · ')
    const meta: CharacterMeta = {
      spec,
      resolution: options.resolution,
      roles,
      objectTags: objectImages.map((o) => o.tag),
      ...(camera ? { camera } : {}),
    }
    const runner = characterRunner({
      spec,
      character: characterImage,
      outfit: outfitImage,
      setting: settingImage,
      objects: objectImages,
      model: options.model,
      format: options.format,
      seed: options.seed,
      width: size.width,
      height: size.height,
    })
    setActiveId(
      generate(
        title,
        { ...promptDefaults, ...options, size: promptDefaults.size },
        connection.key,
        references,
        { tool: TOOL, title, size, meta, runner },
      ),
    )
  }

  async function reuse(saved: Generation, scroll = true) {
    // A run read back from its project gets its images ready for fal again.
    const generation = await hydrate(saved)
    const meta = generation.meta as CharacterMeta | undefined
    if (!meta) return
    const byRole = new Map(meta.roles.map((role, i) => [role, generation.references[i]]))
    character.restore(byRole.get('character'))
    outfit.restore(byRole.get('outfit'))
    setting.restore(byRole.get('setting'))
    const restored: ReadyObject[] = []
    meta.roles.forEach((role, i) => {
      const reference = generation.references[i]
      if (role !== 'object' || !reference) return
      const { url: _url, role: _role, ...prepared } = reference
      restored.push({ ...prepared, tag: meta.objectTags?.[restored.length] ?? 'object' })
    })
    objects.restore(restored)
    const s = meta.spec
    setHeightText(String(s.cm))
    setAgeText(String(s.age))
    setGender(s.gender)
    setFraming(s.framing)
    setAngle(s.angle)
    setRig(meta.camera && sanitizeCamera(meta.camera))
    setTurnaround(s.turnaround)
    setExpression(s.expression)
    setPose(s.pose && freshPick('pose', s.pose))
    setFace(s.face && freshPick('expression', s.face))
    // A custom image deleted since, or from another browser, comes back from the run.
    for (const [role, pick, kind] of [
      ['pose', s.pose, 'pose'],
      ['face', s.face, 'expression'],
    ] as const) {
      const at = meta.roles.indexOf(role)
      const reference = at >= 0 ? generation.references[at] : undefined
      if (pick?.custom && reference)
        restoreCustomRef(
          {
            id: pick.custom.id,
            kind,
            gender: pick.gender,
            label: pick.label,
            ...('seat' in pick ? { seat: pick.seat } : {}),
            ...(pick.detail ? { detail: pick.detail } : {}),
          },
          reference,
        ).catch(() => {})
    }
    setDescription(s.description)
    const { model, count, format, seed } = generation.options
    setOptions({ model, count, format, seed, resolution: meta.resolution })
    if (seed) setAdvanced(true)
    if (scroll) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // The form is kept with the open project, and comes back when it opens.
  const readyOf = (state: typeof character.state) =>
    state.status === 'ready' ? state.prepared : undefined
  // The slots' states are what changes; the slot objects are new each render.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above.
  const form = useMemo<CharacterForm>(
    () => ({
      heightText,
      ageText,
      gender,
      framing,
      angle,
      ...(rig ? { camera: rig } : {}),
      turnaround,
      expression,
      ...(pose ? { pose } : {}),
      ...(face ? { face } : {}),
      description,
      ...(readyOf(character.state) ? { character: readyOf(character.state) } : {}),
      ...(readyOf(outfit.state) ? { outfit: readyOf(outfit.state) } : {}),
      ...(readyOf(setting.state) ? { setting: readyOf(setting.state) } : {}),
      objects: objects.items.flatMap((i) =>
        i.status === 'ready' && i.prepared ? [{ ...i.prepared, tag: i.tag }] : [],
      ),
      options,
    }),
    [
      heightText,
      ageText,
      gender,
      framing,
      angle,
      rig,
      turnaround,
      expression,
      pose,
      face,
      description,
      character.state,
      outfit.state,
      setting.state,
      objects.items,
      options,
    ],
  )
  function applyForm(f: CharacterForm) {
    setHeightText(f.heightText)
    setAgeText(f.ageText)
    setGender(f.gender)
    setFraming(f.framing)
    setAngle(f.angle)
    setRig(f.camera && sanitizeCamera(f.camera))
    setTurnaround(f.turnaround)
    setExpression(f.expression)
    setPose(f.pose && freshPick('pose', f.pose))
    setFace(f.face && freshPick('expression', f.face))
    setDescription(f.description)
    character.restore(f.character)
    outfit.restore(f.outfit)
    setting.restore(f.setting)
    objects.restore(f.objects ?? [])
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

  /** Opens the form's images in the viewer: a slot by role, or an object by its id. */
  function view2(key: 'character' | 'outfit' | 'setting' | string) {
    const named = { character: 'Character', outfit: 'Outfit', setting: 'Setting' } as const
    const filled = [
      ...(['character', 'outfit', 'setting'] as const).flatMap((r) => {
        const s = { character, outfit, setting }[r].state
        return s.status === 'ready' && s.thumbUrl && s.prepared
          ? [
              {
                key: r as string,
                src: s.thumbUrl,
                name: s.name ?? r,
                prepared: s.prepared,
                label: named[r],
              },
            ]
          : []
      }),
      ...objects.items.flatMap((i) =>
        i.status === 'ready' && i.thumbUrl && i.prepared
          ? [
              {
                key: i.id,
                src: i.thumbUrl,
                name: i.prepared.name,
                prepared: i.prepared,
                label: `@${i.tag}`,
              },
            ]
          : [],
      ),
    ]
    openLightbox(
      filled.map((f) => ({
        src: f.src,
        name: f.name,
        blob: f.prepared.blob,
        caption: `${f.label} · ${f.prepared.width}×${f.prepared.height}`,
      })),
      Math.max(
        0,
        filled.findIndex((f) => f.key === key),
      ),
    )
  }

  /** An object's tag changed: the description's @tags follow it. */
  function retagDescription(from: string, to: string) {
    const pattern = new RegExp(`@${escapeRegExp(from)}(?![\\p{L}\\p{N}_-])`, 'giu')
    setDescription((d) => d.replace(pattern, `@${to}`))
  }

  /**
   * A second pass over a result: the same picture, the body corrected toward
   * the run's proportions and the face pulled back to its character photo.
   */
  async function refine(blob: Blob, name: string, saved: Generation) {
    if (!connection || locked || !saved.meta) return
    // The character photo goes to fal again: a run read back needs it ready.
    const generation = await hydrate(saved)
    const meta = generation.meta as CharacterMeta
    const result = await prepareReference(new File([blob], name, { type: blob.type }))
    const at = meta.roles.indexOf('character')
    const character = at >= 0 ? generation.references[at] : undefined
    const spec = meta.spec
    const { size } = generation
    const title = `Refined · ${generation.title ?? characterTitle(spec)}`
    // The run's other images are kept too (not sent): Reuse of the refined run puts them all back.
    const roles: CharacterMeta['roles'] = ['result', ...meta.roles]
    const references = [{ ...result, role: 'Result' }, ...generation.references]
    const runOptions = { ...generation.options, count: 1 as const, seed: '' }
    setActiveId(
      generate(title, runOptions, connection.key, references, {
        tool: TOOL,
        title,
        size,
        meta: {
          spec,
          resolution: meta.resolution,
          roles,
          objectTags: meta.objectTags,
        } satisfies CharacterMeta,
        runner: characterRunner({
          spec,
          result,
          character,
          model: runOptions.model,
          format: runOptions.format,
          seed: '',
          width: size.width,
          height: size.height,
        }),
      }),
    )
  }

  const refineAction: SlotAction = {
    label: 'Refine the body',
    title: `Refine the body: the same picture, the proportions corrected and the face brought back to the character photo (one more run, ≈ ${formatPrice(models[options.model].price(size))})`,
    icon: <PersonStanding className="size-4" aria-hidden="true" />,
    onClick: (blob, name, generation) => {
      refine(blob, name, generation)
    },
  }

  /** A saved character: their photo is set by the slot; their body and notes fill the form. */
  function pickCharacter(c: Character) {
    // The sheets differ for women and men: a pick does not carry over.
    if (c.gender !== gender) {
      setPose(undefined)
      setFace(undefined)
    }
    setGender(c.gender)
    setAgeText(String(c.age))
    setHeightText(String(c.cm))
    setDescription((d) => withNotes(d, c.notes, MAX_DESCRIPTION))
  }

  /** A result becomes the character photo: other views and expressions keep the same face. */
  function toCharacter(blob: Blob, name: string) {
    character.set(new File([blob], name, { type: blob.type }))
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const resolutionOptions: SegmentOption<Resolution>[] = (
    Object.keys(resolutions) as Resolution[]
  ).map((id) => {
    const s = characterSize(framing, turnaround, id, posed?.seat)
    return { value: id, label: resolutions[id].label, hint: `${s.width}×${s.height}` }
  })

  const recipe: { what: string; from: string; custom: boolean }[] = [
    {
      what: 'Face & hair',
      from: characterImage ? 'Character photo' : spec.description ? 'Description' : 'AI',
      custom: !!characterImage || !!spec.description,
    },
    {
      what: 'Body',
      from: bodyMissing ? '–' : `${p.heads} heads, legs ${Math.round(p.legShare * 100)}%`,
      custom: !bodyMissing,
    },
    { what: 'Outfit', from: outfitImage ? 'Outfit photo' : 'QT studio set', custom: !!outfitImage },
    {
      what: 'Framing',
      from: turnaround ? 'Turnaround sheet' : framings[framing].label,
      custom: true,
    },
    ...(turnaround ? [] : [{ what: 'View', from: view.name, custom: true }]),
    {
      what: 'Pose',
      from: posed ? pickTitle('pose', posed) : 'Standing, relaxed',
      custom: !!posed,
    },
    {
      what: 'Expression',
      from: face ? face.label : expressions[expression].label,
      custom: !!face || expression !== 'neutral',
    },
    ...(objectImages.length
      ? [{ what: 'Objects', from: objectImages.map((o) => `@${o.tag}`).join(', '), custom: true }]
      : []),
    {
      what: 'Background',
      from: settingImage ? 'Setting photo' : 'Grey studio',
      custom: !!settingImage,
    },
  ]

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:grid-rows-[auto_1fr]">
      <section
        aria-label="Character"
        aria-busy={locked}
        className="glass min-w-0 rounded-3xl p-4 sm:p-5 lg:col-start-1 lg:row-start-1"
      >
        <fieldset disabled={locked} className="min-w-0 space-y-7">
          {/* 1–3. Photos the picture takes from: all optional. */}
          <div className="grid gap-5 sm:grid-cols-3">
            <div className="min-w-0">
              <StepTitle n={1} aside="Optional">
                Character
              </StepTitle>
              <ImageSlot
                slot={character}
                variant="swap"
                label="Character photo"
                takes="Face, hair and skin"
                empty="A clear photo of the face to keep"
                icon={<UserRound className="size-6" aria-hidden="true" />}
                number={imageNumbers.character}
                disabled={locked}
                onView={() => view2('character')}
                characters={{
                  fills:
                    'Sets the character photo, gender, age and height, and adds the notes to the description.',
                  onPick: pickCharacter,
                }}
              />
            </div>
            <div className="min-w-0">
              <StepTitle n={2} aside="Optional">
                Outfit
              </StepTitle>
              <ImageSlot
                slot={outfit}
                variant="swap"
                label="Outfit photo"
                takes="The clothes, fitted to the body"
                empty="Worn, on a hanger or laid flat"
                icon={<Shirt className="size-6" aria-hidden="true" />}
                number={imageNumbers.outfit}
                disabled={locked}
                onView={() => view2('outfit')}
              />
            </div>
            <div className="min-w-0">
              <StepTitle n={3} aside="Optional">
                Setting
              </StepTitle>
              <ImageSlot
                slot={setting}
                variant="swap"
                label="Setting photo"
                takes="The place, instead of the grey studio"
                empty="A street, a room, a beach…"
                icon={<MapPin className="size-6" aria-hidden="true" />}
                number={imageNumbers.setting}
                disabled={locked}
                onView={() => view2('setting')}
              />
            </div>
          </div>
          {!outfitImage && (
            <div className="-mt-3 flex items-center gap-3 rounded-2xl bg-zinc-900/[0.03] p-3 dark:bg-white/[0.04]">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white text-base font-black tracking-tight text-red-600 ring-1 ring-zinc-200 dark:ring-0">
                QT
              </span>
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                  Default outfit:
                </span>{' '}
                {outfitDefault.summary}
                {body.age < 18 && !bodyMissing && (
                  <span className="text-zinc-500 dark:text-zinc-400">
                    {' '}
                    Under 18: regular fit, knee-length shorts.
                  </span>
                )}
              </p>
            </div>
          )}

          {/* 4. Things to put in the picture, tagged by name in the description. */}
          <div>
            <StepTitle n={4} aside={`Optional, up to ${MAX_OBJECTS}`}>
              Objects
            </StepTitle>
            <ObjectPicker
              objects={objects}
              numbers={objectNumbers}
              disabled={locked}
              onRetag={retagDescription}
              onView={view2}
            />
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              A car, a motorbike, a guitar, a pet… copied as they are, at their real size next to
              the person. Name them in the description with their @tag: “sitting on @vespa”.
            </p>
          </div>

          {/* 5. The body: height, age and gender set the proportions. */}
          <div>
            <StepTitle n={5}>Body</StepTitle>
            <div className="flex flex-col gap-5 sm:flex-row">
              <div className="min-w-0 flex-1 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium">
                      Height{' '}
                      <span className="font-normal text-zinc-500 dark:text-zinc-400">Required</span>
                    </span>
                    <span className="relative block">
                      <input
                        inputMode="decimal"
                        value={heightText}
                        placeholder="170"
                        aria-describedby="character-typical"
                        onChange={(event) =>
                          setHeightText(event.target.value.replace(/[^\d.,]/g, '').slice(0, 5))
                        }
                        className={inputClass}
                      />
                      <span className="pointer-events-none absolute top-3.5 right-4 text-sm text-zinc-500 dark:text-zinc-400">
                        cm
                      </span>
                    </span>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-medium">
                      Age{' '}
                      <span className="font-normal text-zinc-500 dark:text-zinc-400">Required</span>
                    </span>
                    <span className="relative block">
                      <input
                        inputMode="numeric"
                        value={ageText}
                        placeholder="25"
                        onChange={(event) =>
                          setAgeText(event.target.value.replace(/\D/g, '').slice(0, 3))
                        }
                        className={inputClass}
                      />
                      <span className="pointer-events-none absolute top-3.5 right-4 text-sm text-zinc-500 dark:text-zinc-400">
                        years
                      </span>
                    </span>
                  </label>
                </div>
                <Segmented
                  label="Gender"
                  value={gender}
                  options={genderOptions}
                  onChange={(next) => {
                    // The sheets differ for women and men: a pick does not carry over.
                    if (next !== gender) {
                      setPose(undefined)
                      setFace(undefined)
                      // A height still at the old gender's default moves to the new one's.
                      if (cm !== undefined) setHeightText(String(heightForGender(cm, gender, next)))
                    }
                    setGender(next)
                  }}
                  columns={2}
                  disabled={locked}
                />
                {unusual && (
                  <p
                    role="status"
                    className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
                  >
                    <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {body.cm} cm is unusual at {body.age} (most are {typical.low}–{typical.high}{' '}
                      cm). Check the numbers; the body is kept within a real build.
                    </span>
                  </p>
                )}
                <dl className="grid grid-cols-2 gap-2">
                  {[
                    ['Head lengths', `${p.heads}`],
                    ['Head', `${p.headCm} cm`],
                    ['Legs', `${Math.round(p.legShare * 100)}% · ${p.legCm} cm`],
                    ['Shoulders', `${p.shoulderCm} cm`],
                  ].map(([term, value]) => (
                    <div
                      key={term}
                      className={cn(
                        'rounded-xl bg-zinc-900/[0.03] px-3 py-2 dark:bg-white/[0.04]',
                        bodyMissing && 'opacity-50',
                      )}
                    >
                      <dt className="text-[11px] text-zinc-500 dark:text-zinc-400">{term}</dt>
                      <dd className="text-base font-bold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
                <p
                  id="character-typical"
                  className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400"
                >
                  {bodyMissing
                    ? `${bodyMissing} The figure shows a sample until then.`
                    : `Most ${body.age < 18 ? `${body.age}-year-olds` : 'adults'} of this gender are ${typical.low}–${typical.high} cm. Taller than usual gets a little more head lengths and longer legs, capped to a real build.`}
                </p>
              </div>
              <figure className="relative mx-auto shrink-0 self-start sm:mx-0">
                <Mannequin
                  proportions={p}
                  gender={body.gender}
                  age={body.age}
                  width={200}
                  height={330}
                  headLines
                  className="rounded-2xl"
                  label={`Mannequin at ${body.cm} cm, ${p.heads} head lengths, legs ${Math.round(p.legShare * 100)}% of the height`}
                />
                <figcaption className="absolute inset-x-0 bottom-1.5 text-center text-[11px] font-semibold text-white tabular-nums">
                  {body.cm} cm · {p.heads} heads
                </figcaption>
              </figure>
            </div>
          </div>

          {/* 4. How much of the person is in the picture. */}
          <fieldset className={cn('min-w-0', turnaround && 'opacity-50')} disabled={turnaround}>
            <legend>
              <StepTitle n={6} aside={turnaround ? 'The turnaround sheet is full body' : undefined}>
                Framing
              </StepTitle>
            </legend>
            <div className="grid gap-2.5 sm:grid-cols-3">
              {framingOrder.map((id) => {
                const checked = framing === id
                return (
                  <label
                    key={id}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-2xl border p-2.5 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                      checked
                        ? 'border-glow border-2 shadow-lg shadow-purple-500/20'
                        : 'border-zinc-200/80 bg-white/50 hover:border-purple-300 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-purple-400/40',
                    )}
                  >
                    <input
                      type="radio"
                      name="character-framing"
                      checked={checked}
                      onChange={() => setFraming(id)}
                      className="sr-only"
                    />
                    <Mannequin
                      proportions={p}
                      gender={body.gender}
                      age={body.age}
                      width={48}
                      height={64}
                      crop={id}
                      className="shrink-0 rounded-lg"
                    />
                    <span className="min-w-0">
                      <span
                        className={cn('block text-sm font-semibold', checked && 'text-gradient')}
                      >
                        {framings[id].label}
                      </span>
                      <span className="block text-xs leading-snug text-zinc-500 dark:text-zinc-400">
                        {framings[id].hint}
                      </span>
                    </span>
                  </label>
                )
              })}
            </div>
          </fieldset>

          {/* 7. The camera: the same panel as the Image Workflow's Camera node. */}
          <div>
            <StepTitle n={7} aside={turnaround ? 'A turnaround sheet is shot level' : undefined}>
              Camera
            </StepTitle>
            <CameraPanel
              camera={shown}
              onChange={({ direction, ...part }) => {
                if (direction !== undefined) setAngle(direction)
                // Height, aim or lens set by hand replace the default camera.
                if (Object.keys(part).length) setRig({ ...shown, ...part })
              }}
              disabled={locked}
              subject={bodyMissing ? undefined : characterSubject(baseSpec)}
              ownFraming="How much of the person shows is set by Framing above."
              name={
                turnaround
                  ? 'Turnaround sheet'
                  : rig
                    ? undefined
                    : `Default: ${posed && angle === 0 ? 'as in the pose' : view.name.toLowerCase()}, eye level, 85 mm`
              }
              note={
                turnaround
                  ? 'Front, profile and back of the same person, level and straight on; the height, aim and lens are not used.'
                  : rig
                    ? `Worked out for this person's height, pose and framing.${shot && !shot.level ? ' Not level: the proportion guide is left out so the angle can change the look.' : ''}`
                    : `${posed ? (angle === 0 ? 'Seen from the same side as the pose image.' : `Turned ${Math.abs(angle)}° from the pose image.`) : view.detail} Move the camera up or down, tilt it or change the lens to set your own.`
              }
              words={turnaround ? undefined : shot?.words}
              action={
                rig && (
                  <button
                    type="button"
                    onClick={() => setRig(undefined)}
                    className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium text-purple-700 hover:bg-purple-500/10 dark:text-purple-300"
                  >
                    Default camera
                  </button>
                )
              }
            >
              <label
                className={cn(
                  'mt-3 flex cursor-pointer items-center gap-3 rounded-2xl border p-3 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                  turnaround
                    ? 'border-purple-400 bg-purple-500/10'
                    : 'border-zinc-200/80 bg-white/50 dark:border-white/10 dark:bg-white/[0.03]',
                )}
              >
                <input
                  type="checkbox"
                  checked={turnaround}
                  onChange={(event) => setTurnaround(event.target.checked)}
                  className="size-4 accent-purple-600"
                />
                <span>
                  <span className="block text-sm font-semibold">Turnaround sheet</span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    Front, profile and back side by side in one 16:9 image
                  </span>
                </span>
              </label>
            </CameraPanel>
          </div>

          {/* 8–9. The pose and the face, picked from the reference sheets. */}
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="min-w-0">
              <StepTitle
                n={8}
                aside={turnaround ? 'The turnaround sheet stands straight' : 'Optional'}
              >
                Pose
              </StepTitle>
              <RefPicker
                kind="pose"
                gender={body.gender}
                value={livePose}
                onPick={(set, n) => setPose(pickPose(body.gender, set, n))}
                onCustom={(item) => setPose(customPick(item))}
                onClear={() => setPose(undefined)}
                empty="Standing, relaxed"
                emptyHint="Pick a pose from the sheets"
                icon={<PersonStanding className="size-6" aria-hidden="true" />}
                number={imageNumbers.pose}
                disabled={locked || turnaround}
              />
              <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {posed
                  ? poseFraming[framing]
                  : 'Without a pose the person stands upright, arms at the sides.'}
              </p>
            </div>
            <div className="min-w-0">
              <StepTitle
                n={9}
                aside={faceHidden(spec) ? 'The face is not seen from behind' : 'Optional'}
              >
                Expression
              </StepTitle>
              <RefPicker
                kind="expression"
                gender={body.gender}
                value={liveFace}
                onPick={(set, n) => {
                  setFace(pickExpression(body.gender, set, n))
                  setExpression('neutral')
                }}
                onCustom={(item) => {
                  const { seat: _seat, ...pick } = customPick(item)
                  setFace(pick)
                  setExpression('neutral')
                }}
                onClear={() => {
                  setFace(undefined)
                  setExpression('neutral')
                }}
                words={WORDS}
                wordValue={
                  expression === 'neutral'
                    ? undefined
                    : (WORDS.find((w) => w.id === expression) ?? {
                        id: expression,
                        label: expressions[expression].label,
                        hint: '',
                      })
                }
                onWord={(id) => {
                  setFace(undefined)
                  setExpression(id as Expression)
                }}
                empty="Neutral"
                emptyHint="Pick a face from the sheets"
                icon={<Smile className="size-6" aria-hidden="true" />}
                number={imageNumbers.face}
                disabled={locked}
              />
              <p className="mt-2 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {face
                  ? framing === 'face' && !turnaround
                    ? 'Close-up: the expression shows in full.'
                    : 'The face is smaller in this framing; the expression is kept sharp so it reads.'
                  : 'Without one the face is calm and neutral.'}
              </p>
            </div>
          </div>

          {/* 9. Anything else, with the objects tagged. */}
          <div>
            <label htmlFor="character-description" className="block">
              <StepTitle n={10} aside="Optional">
                Description
              </StepTitle>
            </label>
            <TaggedDescription
              id="character-description"
              value={description}
              onChange={setDescription}
              onSubmit={start}
              tags={objects.items.filter((i) => i.status !== 'error').map((i) => i.tag)}
              maxLength={MAX_DESCRIPTION}
              disabled={locked}
              placeholder={
                objects.items.length
                  ? `Sitting on @${objects.items[0].tag}, short black bob, silver hoop earrings…`
                  : 'Short black bob, freckles, light brown skin, silver hoop earrings…'
              }
            />
            <CameraConflicts
              className="mt-2"
              text={description}
              camera={camera ?? { ...DEFAULT_CAMERA, direction: angle }}
              ownFraming
            />
          </div>

          {/* What the result takes from where. */}
          <div className="rounded-2xl bg-zinc-900/[0.03] p-3 dark:bg-white/[0.03]">
            <p className="mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
              The result
            </p>
            <ul className="flex flex-wrap gap-1.5 text-xs">
              {recipe.map((line) => (
                <li
                  key={line.what}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1',
                    line.custom
                      ? 'bg-fuchsia-500/12 text-fuchsia-800 ring-1 ring-fuchsia-400/40 dark:text-fuchsia-200'
                      : 'bg-zinc-900/5 text-zinc-600 dark:bg-white/5 dark:text-zinc-300',
                  )}
                >
                  {line.what}
                  <ArrowLeft className="size-3 opacity-60" aria-label="from" />
                  <span className="font-semibold">{line.from}</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="flex flex-col gap-3 border-t border-zinc-200/70 pt-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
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
                    {sendsImages ? ' Edit' : ''}
                  </span>
                </p>
              </div>
              <div
                className="text-right sm:ml-auto"
                title="fal’s list price for the chosen model (FLUX.2 also bills the images sent to it, per megapixel). An estimate: fal bills the actual cost to your account."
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
                  list price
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
                      : `Create ${options.count > 1 ? `${options.count} images` : 'character'}`}
              </Button>
            </div>

            {bodyMissing && !locked && (
              <p className="mt-3 text-right text-xs text-zinc-500 dark:text-zinc-400">
                {bodyMissing}
              </p>
            )}

            {customMissing && !locked && (
              <p
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
              >
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  The custom {posed?.custom && !customPose ? 'pose' : 'expression'} picked here is
                  no longer in this browser. Pick another one, or clear it.
                </span>
              </p>
            )}

            {tooMany && !locked && (
              <p
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
              >
                <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  This run sends {imageCount} images
                  {usesGuide(spec) ? ' (with the mannequin guide)' : ''}, and{' '}
                  {models[options.model].name} takes {maxImages} at most. Remove some photos, or
                  pick Nano Banana 3 or Pro (up to {models['nano-banana-3'].maxImages}) or Seedream
                  4.5 (up to {models.seedream.maxImages}).
                </span>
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
                Runs on fal.ai: your photos (scaled to 1536 px at most, without location or camera
                data), a mannequin guide drawn here at the body’s proportions, and the text are sent
                with your key and billed to your fal account. Only use photos of people who agreed
                to it.{' '}
                <Link
                  to="/settings#ai"
                  className="underline decoration-dotted hover:text-purple-600"
                >
                  AI settings
                </Link>
              </span>
            </p>
          </div>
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
          <div>
            <p className="mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
              Background
            </p>
            <div className="flex items-center gap-3 rounded-2xl bg-zinc-900/[0.03] p-3 dark:bg-white/[0.04]">
              {setting.state.status === 'ready' && setting.state.thumbUrl ? (
                <img
                  src={setting.state.thumbUrl}
                  alt=""
                  className="size-10 shrink-0 rounded-xl object-cover"
                />
              ) : (
                <span
                  className="size-10 shrink-0 rounded-xl"
                  style={{ background: 'radial-gradient(circle at 50% 35%, #b4b4b4, #858585 75%)' }}
                  aria-hidden="true"
                />
              )}
              <p className="text-xs leading-relaxed">
                <span className="font-semibold">
                  {settingImage ? 'Setting photo' : 'Grey studio'}
                </span>{' '}
                <span className="text-zinc-500 dark:text-zinc-400">
                  · {settingImage ? 'from step 3' : 'without a setting photo'}
                </span>
                <br />
                <span className="text-zinc-500 dark:text-zinc-400">
                  {settingImage
                    ? 'The person is put in that place, in its light'
                    : 'Seamless backdrop, soft even light, a floor shadow'}
                </span>
              </p>
            </div>
          </div>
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
              The shape follows the framing: {size.ratio}.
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
                    htmlFor="character-seed"
                    className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
                  >
                    Seed
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="character-seed"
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
            <p className="font-medium">Your characters will appear here</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-zinc-500 dark:text-zinc-400">
              Make the front view first, then use it as the character photo for other views and
              expressions: the face stays the same. Each character is saved in the project above.
            </p>
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">
                {generations.length} {generations.length === 1 ? 'character' : 'characters'}
              </h2>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => confirmClearAll(generations.length) && clearAll(TOOL)}
                disabled={locked}
                title="Delete every character of this project"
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
                onUseAsReference={toCharacter}
                useAsReferenceLabel="Use as the character"
                action={generation.meta ? refineAction : undefined}
                locked={locked}
              />
            ))}
          </>
        )}
      </section>
    </div>
  )
}
