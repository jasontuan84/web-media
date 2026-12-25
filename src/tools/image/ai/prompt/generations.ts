import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { refreshBalance } from '@/ai/balance'
import type { ServiceId } from '@/ai/connections'
import { AiError } from '@/ai/errors'
import type { QueueState } from '@/ai/fal/client'
import * as db from '@/ai/projects/db'
import {
  clearSaveError,
  createProject,
  currentProjectId,
  nameFrom,
  projectById,
  refreshProject,
  reportSaveError,
  startProjects,
  subscribeProjects,
} from '@/ai/projects/store'
import { mustReload } from '@/lib/changes'
import { coverCrop, fileNameFor, type PromptOptions, type SizePreset, sizes } from './options'
import { type PreparedReference, toDataUrl } from './references'
import { runImage } from './run'
import { fillDataUrls, INTERRUPTED, stripDataUrls } from './saved'

/** sending: the request (with any references) is on its way to fal and not yet in its queue. */
export type SlotStatus = 'sending' | 'queued' | 'running' | 'done' | 'error' | 'cancelled'

export const PROMPT_TOOL = 'prompt-to-image'

/**
 * The tools whose runs are saved, in projects: only Image Workflow. The other
 * AI image tools keep their runs for this visit only (they survive moving to
 * another page, not a reload); the user keeps an image by adding it to the
 * Gallery or downloading it.
 */
const SAVED_TOOLS = new Set(['image-workflow'])

export function keepsProjects(tool: string): boolean {
  return SAVED_TOOLS.has(tool)
}

/** The projectId of a run that is not saved. */
const UNSAVED = ''

const ACTIVE: SlotStatus[] = ['sending', 'queued', 'running']

export interface ImageSlot {
  status: SlotStatus
  /** Place in fal's queue while waiting. */
  position?: number
  blob?: Blob
  /** Object URL of blob, for <img> and "open full size". */
  url?: string
  name?: string
  seed?: number
  /** fal's safety filter blanked this image. */
  flagged?: boolean
  /** The step a multi-step run is on, e.g. "Step 2 of 3: cutting out". */
  step?: string
  /** What the service says it is doing right now, e.g. "Step 2 of 4" on a local model. */
  progress?: string
  /** A tool's short note on the finished image, e.g. what it read from the photo. */
  note?: string
  error?: string
}

/** A reference image as a run keeps it: with its own URL and, optionally, its role. */
export type RunReference = PreparedReference & { url: string; role?: string }

export interface Generation {
  id: string
  /** The tool that started the run: each tool lists only its own. */
  tool: string
  /** The saved project the run belongs to; empty for a tool that saves none. */
  projectId: string
  prompt: string
  /** Shown instead of the prompt when the tool wrote the prompt itself. */
  title?: string
  /** What the tool needs to put the run back in its form. */
  meta?: unknown
  /** Makes each image in several requests instead of one (kept in memory only). */
  runner?: SlotRunner
  options: PromptOptions
  size: SizePreset
  startedAt: number
  finishedAt?: number
  slots: ImageSlot[]
  /** Images sent with the prompt, kept to show them and to reuse the run. */
  references: RunReference[]
}

/*
 * Kept at module level, outside React: results survive leaving the page and
 * coming back, and runs go on in the background. A run of a tool that keeps
 * projects is also saved in its project (IndexedDB) when it starts and when
 * it ends, so a reload keeps it; only the open project of each such tool is
 * held here, and running runs stay until they end, whichever project is open.
 */
let generations: Generation[] = []
const controllers = new Map<string, AbortController>()
const listeners = new Set<() => void>()
/** Projects whose saved runs are in `generations` (with their tool), and those being read. */
const loaded = new Map<string, string>()
const loading = new Map<string, Promise<void>>()

function emit() {
  for (const listener of listeners) listener()
}

function update(id: string, change: (generation: Generation) => Generation) {
  generations = generations.map((g) => (g.id === id ? change(g) : g))
  emit()
}

/** What is saved of a run: no object URLs, no runner, no data URLs. */
export type SavedGeneration = Omit<Generation, 'runner' | 'slots' | 'references'> & {
  slots: Omit<ImageSlot, 'url' | 'step' | 'position' | 'progress'>[]
  references: (PreparedReference & { role?: string })[]
}

function toSaved(g: Generation): SavedGeneration {
  return {
    id: g.id,
    tool: g.tool,
    projectId: g.projectId,
    prompt: g.prompt,
    title: g.title,
    meta: stripDataUrls(g.meta),
    options: g.options,
    size: g.size,
    startedAt: g.startedAt,
    finishedAt: g.finishedAt,
    slots: g.slots.map(
      ({ url: _url, step: _step, position: _position, progress: _progress, ...slot }) => slot,
    ),
    references: stripDataUrls(g.references.map(({ url: _url, ...r }) => r)),
  }
}

function fromSaved(saved: SavedGeneration): Generation {
  return {
    ...saved,
    slots: saved.slots.map((slot) =>
      ACTIVE.includes(slot.status)
        ? { ...slot, status: 'error', error: INTERRUPTED }
        : { ...slot, url: slot.blob ? URL.createObjectURL(slot.blob) : undefined },
    ),
    finishedAt: saved.finishedAt ?? saved.startedAt,
    references: saved.references.map((r) => ({ ...r, url: URL.createObjectURL(r.blob) })),
  }
}

async function save(id: string) {
  const generation = generations.find((g) => g.id === id)
  // Not saved by its tool, removed meanwhile, or its project deleted: nothing to save.
  if (!generation || !keepsProjects(generation.tool) || !projectById(generation.projectId)) return
  try {
    await db.put('generations', toSaved(generation))
    clearSaveError()
    if (generation.finishedAt) await refreshProject(generation.projectId)
  } catch (error) {
    reportSaveError(error)
  }
}

function updateSlot(id: string, index: number, change: Partial<ImageSlot>) {
  let ended = false
  update(id, (g) => {
    const slots = g.slots.map((slot, i) => (i === index ? { ...slot, ...change } : slot))
    const finished = slots.every((s) => !ACTIVE.includes(s.status))
    ended = finished && !g.finishedAt
    return { ...g, slots, finishedAt: finished ? (g.finishedAt ?? Date.now()) : undefined }
  })
  if (ended) void save(id)
}

/** Reads a project's saved runs into the list, once. */
function loadProject(tool: string, projectId: string): Promise<void> {
  if (loaded.has(projectId)) return Promise.resolve()
  const pending = loading.get(projectId)
  if (pending) return pending
  const read = db
    .getByIndex<SavedGeneration>('generations', 'projectId', projectId)
    .then((saved) => {
      loading.delete(projectId)
      // Opened another project meanwhile: keep nothing.
      if (!isOpen(tool, projectId)) return
      loaded.set(projectId, tool)
      // A run still going on here is newer than its saved copy.
      const here = new Set(generations.map((g) => g.id))
      const added = saved.filter((s) => !here.has(s.id)).map(fromSaved)
      generations = [...generations, ...added].sort((a, b) => b.startedAt - a.startedAt)
      emit()
    })
    .catch((error) => {
      loading.delete(projectId)
      reportSaveError(error)
    })
  loading.set(projectId, read)
  return read
}

/** A project's newest run, read from its save if it is not in the list yet. */
export async function latestRun(tool: string, projectId: string): Promise<Generation | undefined> {
  await loadProject(tool, projectId)
  return generations
    .filter((g) => g.tool === tool && g.projectId === projectId)
    .sort((x, y) => y.startedAt - x.startedAt)[0]
}

/**
 * The form of a project as it was left, saved apart from the runs: images,
 * options and text a run has not used yet, or changed since. Images keep
 * their Blob; data URLs are made again when it is read back.
 */
export interface SavedDraft {
  tool: string
  savedAt: number
  form: unknown
}

export async function saveDraft(tool: string, projectId: string, form: unknown): Promise<void> {
  if (!projectById(projectId)) return
  try {
    const draft: SavedDraft = { tool, savedAt: Date.now(), form: stripDataUrls(form) }
    await db.putKeyed('drafts', projectId, draft)
  } catch (error) {
    reportSaveError(error)
  }
}

/** A project's saved form, its images ready for fal again; undefined if it has none. */
export async function loadDraft(tool: string, projectId: string): Promise<unknown> {
  const draft = await db.get<SavedDraft>('drafts', projectId).catch(() => undefined)
  if (!draft || draft.tool !== tool) return undefined
  await fillDataUrls(draft.form, toDataUrl)
  return draft.form
}

/** Known from the tool alone: works before the project list has been read. */
function isOpen(tool: string, projectId: string) {
  return keepsProjects(tool) ? currentProjectId(tool) === projectId : projectId === UNSAVED
}

/** Holds only the open projects and the runs still going on. */
function syncWithProjects() {
  const keep = (g: Generation) => isRunning(g) || isOpen(g.tool, g.projectId)
  const dropped = generations.filter((g) => !keep(g))
  if (dropped.length) {
    for (const generation of dropped) release(generation)
    generations = generations.filter(keep)
    emit()
  }
  for (const [id, tool] of [...loaded]) if (!isOpen(tool, id)) loaded.delete(id)
}

subscribeProjects(syncWithProjects)

/**
 * Another tab or sync changed saved runs: the open projects' runs are read
 * again. Runs still going on here stay as they are.
 */
db.projectsChannel.listen((message) => {
  if (!mustReload(message)) return
  if (message.kind === 'sync' && !message.changes.generations?.length) return
  for (const [projectId, tool] of [...loaded]) {
    db.getByIndex<SavedGeneration>('generations', 'projectId', projectId)
      .then((saved) => {
        if (!isOpen(tool, projectId)) return
        const running = generations.filter((g) => g.projectId === projectId && isRunning(g))
        const runningIds = new Set(running.map((g) => g.id))
        const old = generations.filter((g) => g.projectId === projectId && !isRunning(g))
        for (const g of old) release(g)
        const fresh = saved.filter((s) => !runningIds.has(s.id)).map(fromSaved)
        generations = [
          ...generations.filter((g) => g.projectId !== projectId),
          ...running,
          ...fresh,
        ].sort((a, b) => b.startedAt - a.startedAt)
        emit()
      })
      .catch(() => {})
  }
})

/**
 * Makes a saved run ready to reuse: images read back from the project have
 * no data URL until then. Fills them in place and returns the run.
 */
export async function hydrate(generation: Generation): Promise<Generation> {
  await fillDataUrls([generation.references, generation.meta], toDataUrl)
  return generation
}

/** Re-encodes to the exact size and type asked for when the model gave another. */
async function fitToSize(blob: Blob, size: SizePreset, type: string): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  try {
    if (bitmap.width === size.width && bitmap.height === size.height && blob.type === type)
      return blob
    const crop = coverCrop(bitmap.width, bitmap.height, size.width, size.height)
    const canvas = new OffscreenCanvas(size.width, size.height)
    const context = canvas.getContext('2d')
    if (!context) return blob
    context.imageSmoothingQuality = 'high'
    context.drawImage(
      bitmap,
      crop.x,
      crop.y,
      crop.width,
      crop.height,
      0,
      0,
      size.width,
      size.height,
    )
    return await canvas.convertToBlob({ type, quality: 0.95 })
  } finally {
    bitmap.close()
  }
}

export interface SlotContext {
  /** Which image of the run: seeds count up from it. */
  index: number
  /** The service the run goes to, and its key. */
  service: ServiceId
  key: string
  signal: AbortSignal
  /** Pass to runQueued: shows the queue position and progress. */
  onState: (state: QueueState) => void
  /** Shows what the image is waiting for. */
  step: (label: string) => void
}

export type SlotRunner = (context: SlotContext) => Promise<{
  blob: Blob
  seed?: number
  flagged?: boolean
  /** Kept on the image and shown on it. */
  note?: string
}>

async function runSlot(generation: Generation, index: number, key: string, signal: AbortSignal) {
  const { id, prompt, options, size, title } = generation
  const service = options.service ?? 'fal'
  const onState = (state: QueueState) =>
    updateSlot(id, index, {
      status: state.status === 'IN_QUEUE' ? 'queued' : 'running',
      position: state.status === 'IN_QUEUE' ? state.position : undefined,
      progress: state.status === 'IN_PROGRESS' ? state.note : undefined,
    })
  const type = options.format === 'jpeg' ? 'image/jpeg' : 'image/png'
  try {
    if (generation.runner) {
      const result = await generation.runner({
        index,
        service,
        key,
        signal,
        onState,
        step: (step) => updateSlot(id, index, { step }),
      })
      const blob = await fitToSize(result.blob, size, type)
      updateSlot(id, index, {
        status: 'done',
        position: undefined,
        step: undefined,
        progress: undefined,
        blob,
        url: URL.createObjectURL(blob),
        seed: result.seed,
        name: fileNameFor(title ?? prompt, result.seed, options.format),
        flagged: result.flagged,
        note: result.note,
      })
      return
    }
    const seed = options.seed === '' ? undefined : Number(options.seed) + index
    const result = await runImage(
      options.model,
      {
        prompt: prompt.trim(),
        // The run's size, which a tool may set outside the presets.
        width: size.width,
        height: size.height,
        preset: size.preset,
        format: options.format,
        seed,
        imageUrls: generation.references.map((r) => r.dataUrl),
      },
      { service, key, signal, onState },
    )
    const blob = await fitToSize(result.blob, size, type)
    updateSlot(id, index, {
      status: 'done',
      position: undefined,
      progress: undefined,
      blob,
      url: URL.createObjectURL(blob),
      seed: result.seed,
      name: fileNameFor(title ?? prompt, result.seed, options.format),
      flagged: result.flagged,
    })
  } catch (error) {
    const cancelled = signal.aborted || (error instanceof AiError && error.kind === 'cancelled')
    updateSlot(id, index, {
      status: cancelled ? 'cancelled' : 'error',
      position: undefined,
      progress: undefined,
      error: cancelled ? undefined : error instanceof Error ? error.message : String(error),
    })
  }
}

export interface RunExtras {
  /** Defaults to Prompt to Image. */
  tool?: string
  title?: string
  /** Overrides options.size, e.g. the shape of a template photo. */
  size?: SizePreset
  runner?: SlotRunner
  meta?: unknown
}

/** Starts one run: one request per image, all at once. */
export function generate(
  prompt: string,
  options: PromptOptions,
  key: string,
  references: (PreparedReference & { role?: string })[] = [],
  extras: RunExtras = {},
): string {
  const id = crypto.randomUUID()
  const tool = extras.tool ?? PROMPT_TOOL
  // The first run of a new project names it; it can be renamed later.
  let projectId = keepsProjects(tool) ? currentProjectId(tool) : UNSAVED
  if (projectId === null) {
    projectId = createProject(tool, nameFrom(extras.title ?? prompt)).id
    // Nothing saved in it yet: no need to read it.
    loaded.set(projectId, tool)
  }
  const generation: Generation = {
    id,
    tool,
    projectId,
    prompt: prompt.trim(),
    title: extras.title,
    meta: extras.meta,
    runner: extras.runner,
    options,
    size: extras.size ?? sizes[options.size],
    startedAt: Date.now(),
    slots: Array.from({ length: options.count }, () => ({ status: 'sending' as const })),
    // Own URLs: the form's thumbnails may be removed while this run is listed.
    references: references.map((r) => ({ ...r, url: URL.createObjectURL(r.blob) })),
  }
  generations = [generation, ...generations]
  emit()
  // Saved now too, with its references: a reload before it ends keeps the run.
  void save(id)

  const controller = new AbortController()
  controllers.set(id, controller)
  Promise.all(
    generation.slots.map((_, i) => runSlot(generation, i, key, controller.signal)),
  ).finally(() => {
    controllers.delete(id)
    // Show what the run cost in the header's balance.
    void refreshBalance(options.service ?? 'fal')
  })
  return id
}

/** Stops a run; fal is told to drop the requests not started yet. */
export function cancel(id: string) {
  controllers.get(id)?.abort()
}

function release(generation: Generation) {
  controllers.get(generation.id)?.abort()
  for (const slot of generation.slots) if (slot.url) URL.revokeObjectURL(slot.url)
  for (const reference of generation.references) URL.revokeObjectURL(reference.url)
}

async function unsave(list: Generation[]) {
  const saved = list.filter((g) => keepsProjects(g.tool))
  if (!saved.length) return
  const projects = new Set(saved.map((g) => g.projectId))
  try {
    for (const g of saved) await db.remove('generations', g.id)
    for (const projectId of projects) await refreshProject(projectId)
  } catch (error) {
    reportSaveError(error)
  }
}

/** Deletes a run, from the list and from its project if it has one. */
export function remove(id: string) {
  const generation = generations.find((g) => g.id === id)
  if (!generation) return
  release(generation)
  generations = generations.filter((g) => g.id !== id)
  emit()
  void unsave([generation])
}

/** Asks before Clear all deletes the runs for good. */
export function confirmClearAll(runs: number): boolean {
  return window.confirm(
    `Clear all ${runs} ${runs === 1 ? 'run' : 'runs'} and their images? Images not added to the Gallery or downloaded are lost.`,
  )
}

/** Deletes every finished run of the tool (of its open project, for a tool that keeps them). */
export function clearAll(tool = PROMPT_TOOL) {
  const projectId = keepsProjects(tool) ? currentProjectId(tool) : UNSAVED
  const gone = generations.filter(
    (g) => g.tool === tool && g.projectId === projectId && !isRunning(g),
  )
  for (const generation of gone) release(generation)
  generations = generations.filter((g) => !gone.includes(g))
  emit()
  void unsave(gone)
}

export function isRunning(generation: Generation) {
  return generation.slots.some((s) => ACTIVE.includes(s.status))
}

/** Still sending a request: fal has not put it in its queue yet. */
export function isSending(generation: Generation) {
  return generation.slots.some((s) => s.status === 'sending')
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * The tool's runs, newest first: those of its open project for a tool that
 * keeps projects (read when first asked), else those of this visit.
 */
export function useGenerations(tool = PROMPT_TOOL): Generation[] {
  const saves = keepsProjects(tool)
  useEffect(() => {
    if (saves) startProjects()
  }, [saves])
  const all = useSyncExternalStore(subscribe, () => generations)
  const current = useSyncExternalStore(subscribeProjects, () =>
    saves ? currentProjectId(tool) : UNSAVED,
  )
  useEffect(() => {
    if (saves && current) void loadProject(tool, current)
  }, [saves, tool, current])
  return useMemo(
    () => all.filter((g) => g.tool === tool && g.projectId === current),
    [all, tool, current],
  )
}
