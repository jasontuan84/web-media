import { useMemo, useSyncExternalStore } from 'react'
import { refreshBalance } from '@/ai/fal/balance'
import { FalError, fetchMedia, type QueueState, runQueued } from '@/ai/fal/client'
import {
  buildInput,
  coverCrop,
  endpointFor,
  fileNameFor,
  type PromptOptions,
  type SizePreset,
  sizes,
} from './options'
import type { PreparedReference } from './references'

/** sending: the request (with any references) is on its way to fal and not yet in its queue. */
export type SlotStatus = 'sending' | 'queued' | 'running' | 'done' | 'error' | 'cancelled'

const PROMPT_TOOL = 'prompt-to-image'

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
  error?: string
}

/** A reference image as a run keeps it: with its own URL and, optionally, its role. */
export type RunReference = PreparedReference & { url: string; role?: string }

export interface Generation {
  id: string
  /** The tool that started the run: each tool lists only its own. */
  tool: string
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

interface FalImage {
  url: string
  width?: number
  height?: number
  content_type?: string
}

interface FalResult {
  images: FalImage[]
  seed?: number
  has_nsfw_concepts?: boolean[]
}

/*
 * Kept at module level, outside React: results survive leaving the page and
 * coming back, and runs go on in the background. Lost on reload.
 */
let generations: Generation[] = []
const controllers = new Map<string, AbortController>()
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function update(id: string, change: (generation: Generation) => Generation) {
  generations = generations.map((g) => (g.id === id ? change(g) : g))
  emit()
}

function updateSlot(id: string, index: number, change: Partial<ImageSlot>) {
  update(id, (g) => {
    const slots = g.slots.map((slot, i) => (i === index ? { ...slot, ...change } : slot))
    const finished = slots.every((s) => !ACTIVE.includes(s.status))
    return { ...g, slots, finishedAt: finished ? (g.finishedAt ?? Date.now()) : undefined }
  })
}

/** Re-encodes to the exact size asked for when the model rounded it. */
async function fitToSize(blob: Blob, size: SizePreset, type: string): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  try {
    if (bitmap.width === size.width && bitmap.height === size.height) return blob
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
}>

async function runSlot(generation: Generation, index: number, key: string, signal: AbortSignal) {
  const { id, prompt, options, size, title } = generation
  const onState = (state: QueueState) =>
    updateSlot(id, index, {
      status: state.status === 'IN_QUEUE' ? 'queued' : 'running',
      position: state.status === 'IN_QUEUE' ? state.position : undefined,
    })
  const type = options.format === 'jpeg' ? 'image/jpeg' : 'image/png'
  try {
    if (generation.runner) {
      const result = await generation.runner({
        index,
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
        blob,
        url: URL.createObjectURL(blob),
        seed: result.seed,
        name: fileNameFor(title ?? prompt, result.seed, options.format),
        flagged: result.flagged,
      })
      return
    }
    const result = await runQueued<FalResult>(
      endpointFor(options.model, generation.references.length),
      {
        ...buildInput(
          prompt,
          options,
          index,
          generation.references.map((r) => r.dataUrl),
        ),
        // The run's size, which a tool may set outside the presets.
        image_size: size.preset ?? { width: size.width, height: size.height },
      },
      { key, signal, onState },
    )
    const image = result.images?.[0]
    if (!image) throw new FalError('server', 'fal.ai returned no image.')
    const blob = await fitToSize(await fetchMedia(image.url, signal), size, type)
    updateSlot(id, index, {
      status: 'done',
      position: undefined,
      blob,
      url: URL.createObjectURL(blob),
      seed: result.seed,
      name: fileNameFor(title ?? prompt, result.seed, options.format),
      flagged: result.has_nsfw_concepts?.[0] === true,
    })
  } catch (error) {
    const cancelled = signal.aborted || (error instanceof FalError && error.kind === 'cancelled')
    updateSlot(id, index, {
      status: cancelled ? 'cancelled' : 'error',
      position: undefined,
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
  const generation: Generation = {
    id,
    tool: extras.tool ?? PROMPT_TOOL,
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

  const controller = new AbortController()
  controllers.set(id, controller)
  Promise.all(
    generation.slots.map((_, i) => runSlot(generation, i, key, controller.signal)),
  ).finally(() => {
    controllers.delete(id)
    // Show what the run cost in the header's balance.
    void refreshBalance()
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

export function remove(id: string) {
  const generation = generations.find((g) => g.id === id)
  if (generation) release(generation)
  generations = generations.filter((g) => g.id !== id)
  emit()
}

/** Removes every run of one tool. */
export function clearAll(tool = PROMPT_TOOL) {
  for (const generation of generations) if (generation.tool === tool) release(generation)
  generations = generations.filter((g) => g.tool !== tool)
  emit()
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

/** The runs of one tool, newest first. */
export function useGenerations(tool = PROMPT_TOOL): Generation[] {
  const all = useSyncExternalStore(subscribe, () => generations)
  return useMemo(() => all.filter((g) => g.tool === tool), [all, tool])
}
