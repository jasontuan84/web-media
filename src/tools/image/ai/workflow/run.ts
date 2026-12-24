import type { ServiceId } from '@/ai/connections'
/**
 * What the nodes do: each AI tool node turns what is wired into it into a
 * Recipe, using the same prompt builders and pipelines as the tool on its
 * own page; Generate starts a run of that recipe, saved in the project like
 * any other tool's run. Only Generate costs money.
 */

import { type CameraSettings, sanitizeCamera } from '../camera/camera'
import { describeShot, withCamera } from '../camera/shot'
import { characterSubject } from '../camera/subject'
import { characterRunner } from '../character/pipeline'
import {
  buildCharacterPrompt,
  type CharacterSpec,
  characterSize,
  characterTitle,
  type Framing,
  faceHidden,
  framings,
  MAX_DESCRIPTION,
  MAX_OBJECTS,
  missingInput,
  normalizeAngle,
  planImages,
  poseOf,
  uniqueTag,
} from '../character/spec'
import { cloneExpressionRunner } from '../expression/pipeline'
import {
  buildCloneExpressionPrompt,
  type Gender as ExpressionGender,
  genders as expressionGenders,
  labelOfNote as expressionLabelOfNote,
  HEAD_SIZE,
  type Intensity,
  intensities,
} from '../expression/recipe'
import { extractRunner } from '../fashion/pipeline'
import {
  buildFlatLayPrompt,
  buildMannequinPrompt,
  cleanHeights,
  extractSize,
  type Gender as FashionGender,
  type Mode as FashionMode,
  genders as fashionGenders,
  titleFor as fashionTitle,
} from '../fashion/recipe'
import { clonePoseRunner } from '../pose/pipeline'
import {
  buildClonePosePrompt,
  type Gender as PoseGender,
  genders as poseGenders,
  labelOfNote as poseLabelOfNote,
  seatOfNote,
} from '../pose/recipe'
import type { SlotRunner } from '../prompt/generations'
import { type Generation, generate } from '../prompt/generations'
import {
  defaultOptions,
  MODEL_CATALOG,
  type ModelId,
  modelOn,
  models,
  type OutputFormat,
  type PromptOptions,
  RECOMMENDED_MODEL,
  type SizeId,
  type SizePreset,
  sizes,
} from '../prompt/options'
import { type PreparedReference, prepareReference } from '../prompt/references'
import { DEFAULT_AGE, DEFAULT_HEIGHTS } from '../remix/body'
import { remixRunner } from '../remix/pipeline'
import { buildRemixPrompt, REMIX_REFERENCE_SIDE, remixSize, type SwapRole } from '../remix/recipe'
import { upstream, type Workflow, type WorkflowNode, wiresInto } from './graph'
import { titleOf } from './nodes'
import {
  type ExpressionValue,
  expressionOf,
  type PoseValue,
  pickedFace,
  pickedPose,
  pickFor,
  wiredPick,
} from './refNodes'

export const TOOL = 'image-workflow'

/** A problem that stops a run, on the node that has it. */
export class WorkflowError extends Error {
  readonly nodeId: string
  constructor(nodeId: string, message: string) {
    super(message)
    this.name = 'WorkflowError'
    this.nodeId = nodeId
  }
}

/** The render settings Generate gives a recipe. */
export interface Render {
  model: ModelId
  format: OutputFormat
  seed: string
  width: number
  height: number
  /** The Camera node wired into the Generate, for a tool that takes one. */
  cameraSettings?: CameraSettings
}

/** What an AI tool node hands to Generate. */
export interface Recipe {
  tool: string
  title: string
  /** The prompt as far as it is known before a run; some tools read the photo first. */
  preview: string
  /** Shown above the preview when part of the prompt is written at run time. */
  previewNote?: string
  references: (PreparedReference & { role?: string })[]
  /** Takes a Camera node; the other tools keep the camera of their photo or their own. */
  usesCamera?: boolean
  /** What the user wrote, to check against the camera. */
  userText?: string
  /** The @tags the description can use for wired object photos. */
  objectTags?: string[]
  /** The size when no Size node is wired. */
  defaultSize: SizePreset
  build: (render: Render) => { prompt: string; runner?: SlotRunner }
}

/** What a run keeps, to find its node and to tell whether it is still current. */
export interface RunMeta {
  nodeId: string
  signature: string
}

export function metaOf(run: Generation): RunMeta | undefined {
  const meta = run.meta as Partial<RunMeta> | undefined
  return meta && typeof meta.nodeId === 'string'
    ? { nodeId: meta.nodeId, signature: String(meta.signature ?? '') }
    : undefined
}

/** A Generate node's runs, newest first. */
export function runsOf(generations: Generation[], nodeId: string): Generation[] {
  return generations
    .filter((g) => metaOf(g)?.nodeId === nodeId)
    .sort((a, b) => b.startedAt - a.startedAt)
}

/** An Output's pick, as its node saves it. */
export interface Pick {
  run: string
  index: number
}

export function pickOf(node: WorkflowNode): Pick | undefined {
  const p = node.params.pick as Partial<Pick> | undefined
  return p && typeof p.run === 'string' && typeof p.index === 'number'
    ? { run: p.run, index: p.index }
    : undefined
}

/** The Generate node wired into an Output, if any. */
export function sourceOf(workflow: Workflow, output: WorkflowNode): WorkflowNode | undefined {
  const wire = wiresInto(workflow, output.id, 'images')[0]
  const node = wire && workflow.nodes.find((n) => n.id === wire.from.node)
  return node?.type === 'generate' ? node : undefined
}

/**
 * The image an Output sends on: the one picked, from any run of its Generate
 * still kept; without a pick, the only image of the newest run.
 */
export function pickedSlot(
  workflow: Workflow,
  output: WorkflowNode,
  generations: Generation[],
): { run: Generation; index: number } | undefined {
  const source = sourceOf(workflow, output)
  if (!source) return undefined
  const runs = runsOf(generations, source.id)
  const isDone = (run: Generation, i: number) =>
    run.slots[i]?.status === 'done' && !!run.slots[i]?.blob
  const pick = pickOf(output)
  const pickedRun = pick && runs.find((r) => r.id === pick.run)
  if (pick && pickedRun && isDone(pickedRun, pick.index))
    return { run: pickedRun, index: pick.index }
  const newest = runs[0]
  if (!newest) return undefined
  const done = newest.slots.map((_, i) => i).filter((i) => isDone(newest, i))
  return done.length === 1 ? { run: newest, index: done[0] } : undefined
}

/**
 * A short fingerprint of everything that decides a Generate's result: the
 * settings of every node above it, its images and the picks it depends on.
 * A run made with another fingerprint is out of date.
 */
export function signatureOf(workflow: Workflow, nodeId: string, generations: Generation[]): string {
  const ids = upstream(workflow.edges, nodeId)
  const parts = workflow.nodes
    .filter((n) => ids.has(n.id) && n.type !== 'note' && n.type !== 'preview')
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((n) => {
      const params = { ...n.params } as Record<string, unknown>
      const image = params.image as PreparedReference | undefined
      if (image) params.image = `${image.name}:${image.blob?.size}:${image.width}x${image.height}`
      if (n.type === 'output') {
        const picked = pickedSlot(workflow, n, generations)
        params.pick = picked ? `${picked.run.id}:${picked.index}` : ''
      }
      return `${n.id}|${n.type}|${JSON.stringify(params)}`
    })
  const wires = workflow.edges
    .filter((e) => ids.has(e.to.node))
    .map((e) => `${e.from.node}.${e.from.port}>${e.to.node}.${e.to.port}`)
    .sort()
  return hash([...parts, ...wires].join('\n'))
}

/** FNV-1a, as hex: short and stable, not for security. */
function hash(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16)
}

/** Picked results made ready to send on, once per image. */
const preparedPicks = new Map<string, Promise<PreparedReference>>()

async function pickedImage(
  workflow: Workflow,
  output: WorkflowNode,
  generations: Generation[],
): Promise<PreparedReference> {
  const source = sourceOf(workflow, output)
  if (!source)
    throw new WorkflowError(output.id, `${titleOf(output)} has no Generate wired into it.`)
  const picked = pickedSlot(workflow, output, generations)
  if (!picked) {
    const run = runsOf(generations, source.id)[0]
    throw new WorkflowError(
      run ? output.id : source.id,
      run
        ? `Pick one image in ${titleOf(output)} first.`
        : `${titleOf(source)} has no results yet. Press Run on it first.`,
    )
  }
  const slot = picked.run.slots[picked.index]
  const key = `${picked.run.id}:${picked.index}`
  let prepared = preparedPicks.get(key)
  if (!prepared) {
    const blob = slot.blob as Blob
    prepared = prepareReference(
      new File([blob], slot.name ?? 'result.png', { type: blob.type }),
      REMIX_REFERENCE_SIDE,
    )
    preparedPicks.set(key, prepared)
    prepared.catch(() => preparedPicks.delete(key))
  }
  return prepared
}

interface Context {
  workflow: Workflow
  generations: Generation[]
}

const nodeById = (ctx: Context, id: string) => ctx.workflow.nodes.find((n) => n.id === id)

/** The value one output port gives. */
async function portValue(ctx: Context, node: WorkflowNode, port: string): Promise<unknown> {
  switch (node.type) {
    case 'image': {
      const image = node.params.image as PreparedReference | undefined
      if (!image)
        throw new WorkflowError(
          node.id,
          `${titleOf(node)} has no image yet: choose one, or remove its wire.`,
        )
      return image
    }
    case 'text':
      return String(node.params.text ?? '').trim()
    case 'size':
      return sizes[
        (node.params.size as SizeId) in sizes ? (node.params.size as SizeId) : '2k_portrait'
      ]
    case 'camera':
      return sanitizeCamera(node.params.camera)
    case 'pose':
      return poseValue(ctx, node)
    case 'expression':
      return expressionValue(ctx, node)
    case 'output':
      if (port === 'picked') return pickedImage(ctx.workflow, node, ctx.generations)
      break
    default:
      if (port === 'recipe') return recipeOf(ctx, node)
  }
  throw new WorkflowError(node.id, `${titleOf(node)} gives nothing on ${port}.`)
}

/**
 * The note of the run an Output's picked image came from, when it feeds this
 * input: Clone Pose and Clone Expression write "label · seat" there.
 */
function wiredNote(ctx: Context, node: WorkflowNode, port: string): string | undefined {
  const wire = wiresInto(ctx.workflow, node.id, port)[0]
  const from = wire && nodeById(ctx, wire.from.node)
  if (from?.type !== 'output') return undefined
  const slot = pickedSlot(ctx.workflow, from, ctx.generations)
  return slot?.run.slots[slot.index]?.note
}

async function poseValue(ctx: Context, node: WorkflowNode): Promise<PoseValue> {
  const image = await one<PreparedReference>(ctx, node, 'image')
  if (image) {
    const note = wiredNote(ctx, node, 'image')
    return {
      pick: wiredPick(
        node,
        image,
        note ? { label: poseLabelOfNote(note), seat: seatOfNote(note) } : {},
      ),
      image,
    }
  }
  const pick = pickedPose(node)
  if (!pick)
    throw new WorkflowError(node.id, `${titleOf(node)}: pick a pose, or wire an image into it.`)
  return { pick }
}

async function expressionValue(ctx: Context, node: WorkflowNode): Promise<ExpressionValue> {
  const image = await one<PreparedReference>(ctx, node, 'image')
  if (image) {
    const note = wiredNote(ctx, node, 'image')
    const { seat: _seat, ...face } = wiredPick(
      node,
      image,
      note ? { label: expressionLabelOfNote(note) } : {},
    )
    return { face, image, expression: 'neutral' }
  }
  const face = pickedFace(node)
  return face ? { face, expression: 'neutral' } : { expression: expressionOf(node) }
}

/** What is wired into one input: undefined when nothing is; a list for an input that takes many. */
async function inputOf(ctx: Context, node: WorkflowNode, port: string): Promise<unknown> {
  const wires = wiresInto(ctx.workflow, node.id, port)
  const values = await Promise.all(
    wires.map((w) => {
      const from = nodeById(ctx, w.from.node)
      if (!from) throw new WorkflowError(node.id, 'A wire leads nowhere.')
      return portValue(ctx, from, w.from.port)
    }),
  )
  return values
}

async function one<T>(ctx: Context, node: WorkflowNode, port: string): Promise<T | undefined> {
  const values = (await inputOf(ctx, node, port)) as T[]
  return values[0]
}

async function required<T>(ctx: Context, node: WorkflowNode, port: string): Promise<T> {
  const value = await one<T>(ctx, node, port)
  if (value === undefined || value === '')
    throw new WorkflowError(node.id, `${titleOf(node)} needs its ${port} input wired.`)
  return value
}

/** An AI tool node's recipe, from what is wired into it. */
export async function recipeOf(ctx: Context, node: WorkflowNode): Promise<Recipe> {
  const details = (await one<string>(ctx, node, 'details')) ?? ''
  switch (node.type) {
    case 'prompt-to-image': {
      const prompt = await required<string>(ctx, node, 'prompt')
      const refs = ((await inputOf(ctx, node, 'refs')) as PreparedReference[]).map((r, i) => ({
        ...r,
        role: `Reference ${i + 1}`,
      }))
      return {
        tool: node.type,
        title: prompt.slice(0, 80),
        preview: prompt,
        references: refs,
        defaultSize: sizes['2k_portrait'],
        usesCamera: true,
        userText: prompt,
        // The angle first, where the model weighs it most; the details after the prompt.
        build: (render) => ({ prompt: withCamera(prompt, render.cameraSettings) }),
      }
    }
    case 'photo-remix': {
      const template = await required<PreparedReference>(ctx, node, 'template')
      const person = await one<PreparedReference>(ctx, node, 'person')
      const outfit = await one<PreparedReference>(ctx, node, 'outfit')
      const setting = await one<PreparedReference>(ctx, node, 'setting')
      const swaps = new Set<SwapRole>()
      if (person) swaps.add('person')
      if (outfit) swaps.add('outfit')
      if (setting) swaps.add('setting')
      if (!swaps.size && !details.trim())
        throw new WorkflowError(
          node.id,
          `${titleOf(node)} needs a person, an outfit, a setting or details to change.`,
        )
      const references = [
        { ...template, role: 'Template' },
        ...(person ? [{ ...person, role: 'Person' }] : []),
        ...(outfit ? [{ ...outfit, role: 'Outfit' }] : []),
        ...(setting ? [{ ...setting, role: 'Setting' }] : []),
      ]
      return {
        tool: node.type,
        title: details.trim() || 'Photo Remix',
        preview: buildRemixPrompt(swaps, setting ? '' : details, details),
        previewNote: setting
          ? 'A new setting runs in three steps: swap, cut out, blend. This is the first prompt.'
          : undefined,
        references,
        defaultSize: remixSize(template.width, template.height, '2k'),
        build: (render) => {
          const all = details
          return {
            prompt: `Photo Remix: ${details.trim() || [...swaps].join(', ')}`,
            runner: remixRunner({
              template,
              person,
              outfit,
              setting,
              details: all,
              model: render.model,
              format: render.format,
              seed: render.seed,
              width: render.width,
              height: render.height,
            }),
          }
        },
      }
    }
    case 'fashion-extract': {
      const photo = await required<PreparedReference>(ctx, node, 'photo')
      const { mode, gender, cm } = fashionParams(node)
      const title = fashionTitle(mode, gender)
      return {
        tool: node.type,
        title: details.trim() || title,
        preview:
          mode === 'mannequin'
            ? buildMannequinPrompt(gender, details, undefined, cm)
            : buildFlatLayPrompt(details),
        previewNote:
          mode === 'mannequin'
            ? 'A vision model reads the outfit item by item first and fills in the list.'
            : undefined,
        references: [{ ...photo, role: 'Photo' }],
        defaultSize: extractSize(mode, '2:3', '2k'),
        build: (render) => ({
          prompt: `${title}${details.trim() ? `: ${details.trim()}` : ''}`,
          runner: extractRunner({
            mode,
            gender,
            cm,
            photo,
            details,
            model: render.model,
            format: render.format,
            seed: render.seed,
            width: render.width,
            height: render.height,
          }),
        }),
      }
    }
    case 'clone-pose': {
      const photo = await required<PreparedReference>(ctx, node, 'photo')
      const { gender, cm } = clonePoseParams(node)
      return {
        tool: node.type,
        title: details.trim() || 'Clone Pose',
        preview: buildClonePosePrompt(gender, details, undefined, cm),
        previewNote: 'A vision model reads the pose from the photo first and fills in the blanks.',
        references: [{ ...photo, role: 'Photo' }],
        defaultSize: remixSize(photo.width, photo.height, '2k'),
        build: (render) => ({
          prompt: `Clone Pose${details.trim() ? `: ${details.trim()}` : ''}`,
          runner: clonePoseRunner({
            photo,
            gender,
            cm,
            details,
            model: render.model,
            format: render.format,
            seed: render.seed,
            width: render.width,
            height: render.height,
          }),
        }),
      }
    }
    case 'clone-expression': {
      const photo = await required<PreparedReference>(ctx, node, 'photo')
      const gender: ExpressionGender =
        (node.params.gender as ExpressionGender) in expressionGenders
          ? (node.params.gender as ExpressionGender)
          : 'female'
      const intensity: Intensity =
        (node.params.intensity as Intensity) in intensities
          ? (node.params.intensity as Intensity)
          : 'same'
      return {
        tool: node.type,
        title: details.trim() || 'Clone Expression',
        preview: buildCloneExpressionPrompt(gender, intensity, details),
        previewNote: 'A vision model finds and reads the face first and fills in the blanks.',
        references: [{ ...photo, role: 'Photo' }],
        defaultSize: {
          ...remixSize(HEAD_SIZE.width, HEAD_SIZE.height, '1k'),
          label: '1K head',
        },
        build: (render) => ({
          prompt: `Clone Expression${details.trim() ? `: ${details.trim()}` : ''}`,
          runner: cloneExpressionRunner({
            photo,
            gender,
            intensity,
            details,
            model: render.model,
            format: render.format,
            seed: render.seed,
            width: render.width,
            height: render.height,
          }),
        }),
      }
    }
  }
  if (node.type === 'character-create') return characterRecipe(ctx, node, details)
  throw new WorkflowError(node.id, `${titleOf(node)} does not make a recipe.`)
}

/** A Fashion Extract node's mode and mannequin; a node without a mode is an older flat lay. */
export function fashionParams(node: WorkflowNode): {
  mode: FashionMode
  gender: FashionGender
  heights: Record<FashionGender, number>
  cm: number
} {
  const mode: FashionMode = node.params.mode === 'mannequin' ? 'mannequin' : 'flatlay'
  const gender: FashionGender =
    (node.params.gender as FashionGender) in fashionGenders
      ? (node.params.gender as FashionGender)
      : 'female'
  const heights = cleanHeights(node.params.heights)
  return { mode, gender, heights, cm: heights[gender] }
}

/** A Clone Pose node's mannequin and its height; a node saved before heights has the defaults. */
export function clonePoseParams(node: WorkflowNode): {
  gender: PoseGender
  heights: Record<PoseGender, number>
  cm: number
} {
  const gender: PoseGender =
    (node.params.gender as PoseGender) in poseGenders
      ? (node.params.gender as PoseGender)
      : 'female'
  const heights = cleanHeights(node.params.heights)
  return { gender, heights, cm: heights[gender] }
}

/** The recipe wired into a node's recipe input (Generate, Prompt preview). */
export async function recipeInto(
  workflow: Workflow,
  node: WorkflowNode,
  generations: Generation[],
): Promise<Recipe> {
  return required<Recipe>({ workflow, generations }, node, 'recipe')
}

/** A Generate node's settings, every field checked. */
export interface GenerateSettings {
  model: ModelId
  count: PromptOptions['count']
  format: OutputFormat
  seed: string
}

export function generateSettings(node: WorkflowNode): GenerateSettings {
  const p = node.params
  return {
    model:
      typeof p.model === 'string' && p.model in models ? (p.model as ModelId) : RECOMMENDED_MODEL,
    count: [1, 2, 3, 4].includes(p.count as number) ? (p.count as PromptOptions['count']) : 1,
    format: p.format === 'jpeg' ? 'jpeg' : 'png',
    seed: typeof p.seed === 'string' && /^\d{0,10}$/.test(p.seed) ? p.seed : '',
  }
}

/** The Camera node's settings wired into a Generate, read at once. */
export function wiredCamera(workflow: Workflow, node: WorkflowNode): CameraSettings | undefined {
  const wire = wiresInto(workflow, node.id, 'camera')[0]
  const from = wire && workflow.nodes.find((n) => n.id === wire.from.node)
  return from?.type === 'camera' ? sanitizeCamera(from.params.camera) : undefined
}

/** The size and camera wired into a Generate, if any. */
export async function renderInputs(
  workflow: Workflow,
  node: WorkflowNode,
  generations: Generation[],
): Promise<{ size?: SizePreset; camera?: CameraSettings }> {
  const ctx = { workflow, generations }
  return {
    size: await one<SizePreset>(ctx, node, 'size'),
    camera: await one<CameraSettings>(ctx, node, 'camera'),
  }
}

/**
 * Starts one Generate: only this node renders. Free nodes above it are
 * worked out now; a Generate above it must already have a result.
 */
export async function runGenerate(
  workflow: Workflow,
  node: WorkflowNode,
  generations: Generation[],
  /** The service the run goes to, and its key. */
  on: { service: ServiceId; key: string },
): Promise<string> {
  const recipe = await recipeInto(workflow, node, generations)
  const { size: wiredSize, camera } = await renderInputs(workflow, node, generations)
  const settings = generateSettings(node)
  const size = wiredSize ?? recipe.defaultSize
  const { prompt, runner } = recipe.build({
    ...settings,
    width: size.width,
    height: size.height,
    // Only a tool that takes a camera gets one: the others keep their photo's.
    cameraSettings: recipe.usesCamera ? camera : undefined,
  })
  const options: PromptOptions = {
    ...defaultOptions,
    service: on.service,
    size: defaultOptions.size,
    // A model the service does not run gives way to the recommended one.
    model: modelOn(on.service, settings.model),
    count: settings.count,
    format: settings.format,
    seed: settings.seed,
    catalog: MODEL_CATALOG,
  }
  const meta: RunMeta = { nodeId: node.id, signature: signatureOf(workflow, node.id, generations) }
  return generate(prompt, options, on.key, recipe.references, {
    tool: TOOL,
    title: `${titleOf(node)} · ${recipe.title}`,
    size,
    runner,
    meta,
  })
}

/** The price of one image of a Generate, at fal's list price. */
export function listPriceOf(model: ModelId, size: SizePreset): number {
  return models[model].price(size)
}

/** A Character Create node's settings, every field checked. */
export function characterSpecOf(node: WorkflowNode, details = ''): CharacterSpec {
  const p = node.params
  // Left empty in the form: NaN, so the run asks for it.
  const num = (v: unknown, fallback: number) =>
    v === undefined ? fallback : typeof v === 'number' ? Math.round(v) : Number.NaN
  const turnaround = p.turnaround === true
  const description = [String(p.description ?? '').trim(), details.trim()]
    .filter(Boolean)
    .join('\n')
    .slice(0, MAX_DESCRIPTION)
  const gender = p.gender === 'male' ? 'male' : 'female'
  return {
    gender,
    cm: num(p.cm, DEFAULT_HEIGHTS[gender]),
    age: num(p.age, DEFAULT_AGE),
    framing: (p.framing as Framing) in framings ? (p.framing as Framing) : 'full',
    // The view is the Camera node's: facing the camera without one.
    angle: 0,
    turnaround,
    // The pose and expression come from wired Pose and Expression nodes.
    expression: 'neutral',
    description,
  }
}

/** The @tags of object photos, from their file names, each once. */
export function objectTagsOf(images: PreparedReference[]): string[] {
  const tags: string[] = []
  for (const image of images) tags.push(uniqueTag(image.name, tags))
  return tags
}

async function characterRecipe(ctx: Context, node: WorkflowNode, details: string): Promise<Recipe> {
  const pose = await one<PoseValue>(ctx, node, 'pose')
  const look = await one<ExpressionValue>(ctx, node, 'expression')
  const own = characterSpecOf(node, details)
  // The sheets follow the character's gender: a pick moves to the same place on its sheet.
  const posePick = pose && pickFor('pose', pose.pick, own.gender)
  if (pose && !posePick)
    throw new WorkflowError(
      node.id,
      `${titleOf(node)}: the pose “${pose.pick.label}” has no ${own.gender} version. Pick another one.`,
    )
  const facePick = look?.face && pickFor('expression', look.face, own.gender)
  if (look?.face && !facePick)
    throw new WorkflowError(
      node.id,
      `${titleOf(node)}: the expression “${look.face.label}” has no ${own.gender} version. Pick another one.`,
    )
  const base: CharacterSpec = {
    ...own,
    ...(posePick ? { pose: posePick } : {}),
    ...(facePick ? { face: facePick } : {}),
    expression: look?.expression ?? 'neutral',
  }
  // A turnaround sheet stands in the default pose: its pose image is not sent.
  const poseImage = poseOf(base) ? pose?.image : undefined
  const faceImage = look?.image
  const missing = missingInput(base)
  if (missing) throw new WorkflowError(node.id, `${titleOf(node)}: ${missing}`)
  const character = await one<PreparedReference>(ctx, node, 'character')
  const outfit = await one<PreparedReference>(ctx, node, 'outfit')
  const setting = await one<PreparedReference>(ctx, node, 'setting')
  const wired = (await inputOf(ctx, node, 'objects')) as PreparedReference[]
  if (wired.length > MAX_OBJECTS)
    throw new WorkflowError(node.id, `${titleOf(node)} takes at most ${MAX_OBJECTS} object photos.`)
  const tags = objectTagsOf(wired)
  const objects = wired.map((image, i) => ({ ...image, tag: tags[i] }))

  /** The spec as it is sent: a wired Camera turns the person and adds its words. */
  const specFor = (camera?: CameraSettings): CharacterSpec =>
    camera
      ? {
          ...base,
          angle: base.turnaround ? 0 : normalizeAngle(camera.direction),
          camera: describeShot(camera, characterSubject(base)),
        }
      : base
  const promptOf = (spec: CharacterSpec) => {
    const { numbers } = planImages({
      spec,
      character,
      outfit,
      setting,
      objects: objects.map((o) => ({ name: o.tag })),
    })
    return buildCharacterPrompt(spec, numbers)
  }
  const references = [
    ...(character ? [{ ...character, role: 'Character' }] : []),
    ...(outfit ? [{ ...outfit, role: 'Outfit' }] : []),
    ...(setting ? [{ ...setting, role: 'Setting' }] : []),
    ...objects.map((o) => ({ ...o, role: `@${o.tag}` })),
    ...(poseImage ? [{ ...poseImage, role: 'Pose' }] : []),
    ...(faceImage && !faceHidden(base) ? [{ ...faceImage, role: 'Expression' }] : []),
  ]
  return {
    tool: node.type,
    title: characterTitle(base),
    preview: promptOf(base),
    previewNote:
      'Without a Camera node the person faces the camera, shot level as on a reference sheet. A Camera node wired into the Generate sets the view and replaces the CAMERA line, worked out for this person: their eye height, and the distance the lens needs for the framing. A shot from above or below goes without the proportion guide.',
    references,
    objectTags: tags,
    usesCamera: true,
    userText: base.description,
    defaultSize: characterSize(base.framing, base.turnaround, '2k', poseOf(base)?.seat),
    build: (render) => {
      const spec = specFor(render.cameraSettings)
      return {
        prompt: promptOf(spec),
        runner: characterRunner({
          spec,
          character,
          outfit,
          setting,
          objects,
          poseImage,
          faceImage,
          model: render.model,
          format: render.format,
          seed: render.seed,
          width: render.width,
          height: render.height,
        }),
      }
    },
  }
}
