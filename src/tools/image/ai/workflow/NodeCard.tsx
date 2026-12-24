import { Check, ImageIcon, LoaderCircle, Play, Square, Trash2 } from 'lucide-react'
import { memo, useEffect, useState } from 'react'
import { useToolService } from '@/ai/connections'
import { openLightbox } from '@/components/ui/Lightbox'
import { addResultToGallery } from '@/gallery/AddToGallery'
import { cn } from '@/lib/cn'
import { cameraSummary, sanitizeCamera } from '../camera/camera'
import { describeShot } from '../camera/shot'
import { refUrl } from '../character/refs'
import { framings } from '../character/spec'
import { type Generation, isRunning, remove } from '../prompt/generations'
import { listPriceOn, modelOn, models, type SizeId, sizes } from '../prompt/options'
import { formatPrice } from '../prompt/prices'
import type { PreparedReference } from '../prompt/references'
import { AspectFrame } from '../prompt/SizePicker'
import type { PortSpec, PortType, Workflow, WorkflowNode } from './graph'
import { wiresInto } from './graph'
import { cameraIgnored, groups, nodeTypes, titleOf } from './nodes'
import {
  characterGenderFor,
  expressionSummary,
  pickedFace,
  pickedPose,
  pickFor,
  poseSummary,
} from './refNodes'
import {
  characterSpecOf,
  clonePoseParams,
  fashionParams,
  generateSettings,
  metaOf,
  pickedSlot,
  recipeInto,
  runsOf,
  signatureOf,
  sourceOf,
  TOOL,
} from './run'
import { groupColor, HEADER_H, portColor, ROW_H, useObjectUrl } from './ui'

export interface Pending {
  node: string
  port: string
  type: PortType
}

export interface GenerateState {
  run?: Generation
  running: boolean
  /** The newest run has results and nothing above it changed since. */
  fresh: boolean
}

/** Where a Generate stands: running, up to date, or due a run. */
export function generateState(
  workflow: Workflow,
  node: WorkflowNode,
  generations: Generation[],
): GenerateState {
  const run = runsOf(generations, node.id)[0]
  const running = !!run && isRunning(run)
  const done = !!run?.slots.some((s) => s.status === 'done')
  const fresh =
    !!run &&
    done &&
    !running &&
    metaOf(run)?.signature === signatureOf(workflow, node.id, generations)
  return { run, running, fresh }
}

/** The Size node wired into a Generate, as a preset. */
export function wiredSize(workflow: Workflow, node: WorkflowNode) {
  const wire = wiresInto(workflow, node.id, 'size')[0]
  const from = wire && workflow.nodes.find((n) => n.id === wire.from.node)
  if (!from) return undefined
  const id = from.params.size as SizeId
  return sizes[id in sizes ? id : '2k_portrait']
}

interface Props {
  node: WorkflowNode
  /** Place in the stack: higher is drawn on top. */
  z: number
  workflow: Workflow
  generations: Generation[]
  selected: boolean
  /** A problem found on the last try to run, shown on the card. */
  problem?: string
  pending: Pending | null
  onHeaderPointerDown: (event: React.PointerEvent, node: WorkflowNode) => void
  onSelect: (node: WorkflowNode, additive: boolean) => void
  onPortDown: (
    event: React.PointerEvent,
    node: WorkflowNode,
    dir: 'in' | 'out',
    port: PortSpec,
  ) => void
  onRun: (node: WorkflowNode) => void
  onStop: (run: Generation) => void
  onPick: (output: WorkflowNode, run: Generation, index: number) => void
}

function NodeCardImpl({
  node,
  z,
  workflow,
  generations,
  selected,
  problem,
  pending,
  onHeaderPointerDown,
  onSelect,
  onPortDown,
  onRun,
  onStop,
  onPick,
}: Props) {
  const type = nodeTypes[node.type]
  const rows = Math.max(type.inputs.length, type.outputs.length)
  const connectedIn = (key: string) =>
    workflow.edges.some((e) => e.to.node === node.id && e.to.port === key)
  const connectedOut = (key: string) =>
    workflow.edges.some((e) => e.from.node === node.id && e.from.port === key)
  const gen = node.type === 'generate' ? generateState(workflow, node, generations) : undefined

  let chip: { label: string; className: string; spin?: boolean } | undefined
  if (problem)
    chip = {
      label: 'Needs attention',
      className: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
    }
  else if (gen?.running)
    chip = {
      label: 'Running',
      className: 'bg-amber-400/20 text-amber-700 dark:text-amber-200',
      spin: true,
    }
  else if (gen?.fresh)
    chip = { label: 'Done', className: 'bg-emerald-400/15 text-emerald-700 dark:text-emerald-300' }

  return (
    <div
      data-node={node.id}
      className={cn(
        'dark:bg-night-800 absolute rounded-xl border bg-white shadow-lg transition-shadow',
        problem
          ? 'border-rose-400'
          : selected
            ? 'border-purple-400 ring-4 ring-purple-500/25'
            : 'border-zinc-200 dark:border-white/10',
      )}
      style={{ zIndex: z, left: node.x, top: node.y, width: type.width }}
      // A press anywhere on the card selects it; the title bar and the dots handle their own.
      onPointerDown={(event) => {
        if (event.button === 0) onSelect(node, event.shiftKey || event.metaKey || event.ctrlKey)
      }}
    >
      <div
        onPointerDown={(event) => onHeaderPointerDown(event, node)}
        className="flex cursor-grab touch-none items-center gap-2 border-b border-zinc-100 px-2.5 select-none active:cursor-grabbing dark:border-white/5"
        style={{ height: HEADER_H }}
      >
        <span
          className="size-2 shrink-0 rounded-[3px]"
          style={{ background: groupColor[type.group] }}
          aria-hidden="true"
        />
        <button
          type="button"
          // The title bar already selected it on press; a key press selects it here.
          onClick={(event) => {
            if (event.detail === 0) onSelect(node, false)
          }}
          className="min-w-0 flex-1 truncate text-left text-[13px] font-semibold"
          title={`${titleOf(node)} · ${groups[type.group].label}`}
        >
          {titleOf(node)}
        </button>
        {chip && (
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold',
              chip.className,
            )}
          >
            {chip.spin && <LoaderCircle className="size-3 animate-spin" aria-hidden="true" />}
            {chip.label}
          </span>
        )}
      </div>

      {rows > 0 && (
        <div>
          {Array.from({ length: rows }, (_, i) => {
            const input = type.inputs[i]
            const output = type.outputs[i]
            const lit =
              !!input &&
              !!pending &&
              pending.node !== node.id &&
              (pending.type === input.type || (pending.type === 'Image' && input.type === 'Images'))
            const source = !!output && pending?.node === node.id && pending.port === output.key
            return (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: rows are positions.
                key={i}
                className="relative flex items-center justify-between gap-2 px-3 text-[11.5px] text-zinc-600 dark:text-zinc-300"
                style={{ height: ROW_H }}
              >
                <span>{input ? `${input.key}${input.required ? ' *' : ''}` : ''}</span>
                <span>{output?.key ?? ''}</span>
                {input && (
                  <PortDot
                    side="in"
                    port={input}
                    filled={connectedIn(input.key)}
                    ring={lit}
                    label={`Input ${input.key}, ${input.type}${input.required ? ', required' : ''}, on ${titleOf(node)}`}
                    nodeId={node.id}
                    onPointerDown={(event) => onPortDown(event, node, 'in', input)}
                  />
                )}
                {output && (
                  <PortDot
                    side="out"
                    port={output}
                    filled={connectedOut(output.key) || source}
                    ring={source}
                    label={`Output ${output.key}, ${output.type}, on ${titleOf(node)}`}
                    nodeId={node.id}
                    onPointerDown={(event) => onPortDown(event, node, 'out', output)}
                  />
                )}
              </div>
            )
          })}
        </div>
      )}

      <div className="px-2.5 pt-1 pb-2.5">
        <NodeBody
          node={node}
          workflow={workflow}
          generations={generations}
          gen={gen}
          onRun={onRun}
          onStop={onStop}
          onPick={onPick}
        />
        {problem && (
          <p className="mt-1.5 text-[11px] leading-snug text-rose-600 dark:text-rose-300">
            {problem}
          </p>
        )}
      </div>
    </div>
  )
}

export const NodeCard = memo(NodeCardImpl)

function PortDot({
  side,
  port,
  filled,
  ring,
  label,
  nodeId,
  onPointerDown,
}: {
  side: 'in' | 'out'
  port: PortSpec
  filled: boolean
  ring: boolean
  label: string
  nodeId: string
  onPointerDown: (event: React.PointerEvent) => void
}) {
  const color = portColor[port.type]
  return (
    <button
      type="button"
      aria-label={label}
      title={`${port.key}: ${port.type}`}
      data-port={port.key}
      data-port-node={nodeId}
      data-port-dir={side}
      onPointerDown={onPointerDown}
      className={cn(
        'absolute top-1/2 grid size-6 -translate-y-1/2 touch-none place-items-center',
        side === 'in' ? '-left-3' : '-right-3',
      )}
    >
      <span
        className="pointer-events-none block size-3 rounded-full border-2 transition-shadow"
        style={{
          borderColor: color,
          background: filled ? color : 'var(--wf-port-empty, #fff)',
          boxShadow: ring ? `0 0 0 4px ${color}55` : undefined,
        }}
      />
    </button>
  )
}

function NodeBody({
  node,
  workflow,
  generations,
  gen,
  onRun,
  onStop,
  onPick,
}: {
  node: WorkflowNode
  workflow: Workflow
  generations: Generation[]
  gen?: GenerateState
  onRun: (node: WorkflowNode) => void
  onStop: (run: Generation) => void
  onPick: (output: WorkflowNode, run: Generation, index: number) => void
}) {
  switch (node.type) {
    case 'image':
      return <ImageBody image={node.params.image as PreparedReference | undefined} />
    case 'text':
    case 'note': {
      const text = String(node.params.text ?? '').trim()
      return (
        <p
          className={cn(
            'line-clamp-3 rounded-lg px-2 py-1.5 text-[11.5px] leading-snug',
            node.type === 'note'
              ? 'bg-amber-100/70 text-zinc-700 dark:bg-amber-300/10 dark:text-zinc-200'
              : 'bg-zinc-100 text-zinc-700 dark:bg-white/5 dark:text-zinc-200',
          )}
        >
          {text || (
            <span className="text-zinc-400">
              {node.type === 'note' ? 'Empty note' : 'Type in the panel'}
            </span>
          )}
        </p>
      )
    }
    case 'pose':
    case 'expression': {
      const wired = wiresInto(workflow, node.id, 'image').length > 0
      const kind = node.type === 'pose' ? 'pose' : 'expression'
      const own = wired ? undefined : kind === 'pose' ? pickedPose(node) : pickedFace(node)
      const pick = own && pickFor(kind, own, characterGenderFor(workflow, node) ?? 'female')
      return (
        <div className="flex items-center gap-2">
          {pick && !pick.custom && (
            <img
              src={refUrl(kind, pick, true)}
              alt=""
              className="size-12 shrink-0 rounded-lg bg-zinc-100 object-cover dark:bg-white/5"
            />
          )}
          <p className="line-clamp-2 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
            {node.type === 'pose' ? poseSummary(node, wired) : expressionSummary(node, wired)}
          </p>
        </div>
      )
    }
    case 'character-create': {
      const spec = characterSpecOf(node)
      return (
        <p className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
          {spec.gender} · {Number.isFinite(spec.cm) ? spec.cm : '?'} cm ·{' '}
          {Number.isFinite(spec.age) ? spec.age : '?'} y ·{' '}
          {spec.turnaround ? 'turnaround' : framings[spec.framing].label.toLowerCase()}
        </p>
      )
    }
    case 'fashion-extract': {
      const { mode, gender, cm } = fashionParams(node)
      return (
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {mode === 'mannequin' ? `${gender} mannequin · ${cm} cm` : 'flat lay'} · Writes the
          prompt, free
        </p>
      )
    }
    case 'clone-pose': {
      const { gender, cm } = clonePoseParams(node)
      return (
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {gender} mannequin · {cm} cm · Writes the prompt, free
        </p>
      )
    }
    case 'clone-expression':
    case 'photo-remix':
    case 'prompt-to-image': {
      const bits = [node.params.gender, node.params.intensity].filter(Boolean).map(String)
      return (
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {bits.length ? `${bits.join(' · ')} · ` : ''}Writes the prompt, free
        </p>
      )
    }
    case 'generate': {
      // A camera wired to a tool that keeps its own: said on the card.
      const tool = workflow.nodes.find(
        (n) => n.id === wiresInto(workflow, node.id, 'recipe')[0]?.from.node,
      )?.type
      const ignored =
        tool && wiresInto(workflow, node.id, 'camera').length ? cameraIgnored[tool] : undefined
      return (
        <>
          <GenerateBody node={node} workflow={workflow} gen={gen} onRun={onRun} onStop={onStop} />
          {ignored && (
            <p className="mt-1.5 text-[10.5px] leading-snug text-amber-700 dark:text-amber-300">
              Camera not used: {ignored}
            </p>
          )}
        </>
      )
    }
    case 'size': {
      const id = node.params.size as SizeId
      const size = sizes[id in sizes ? id : '2k_portrait']
      return (
        <div className="flex items-center gap-2.5 rounded-lg bg-zinc-100 px-2 py-1.5 dark:bg-white/5">
          <span className="grid size-10 place-items-center">
            <AspectFrame size={size} box={36} active />
          </span>
          <span className="leading-tight">
            <span className="block text-xs font-semibold">{size.label}</span>
            <span className="block text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
              {size.width}×{size.height}
            </span>
          </span>
        </div>
      )
    }
    case 'camera': {
      const camera = sanitizeCamera(node.params.camera)
      const [a, b] = cameraSummary(camera)
      return (
        <div className="text-[11px] leading-snug">
          <p className="truncate font-semibold text-rose-500 dark:text-rose-300">
            {describeShot(camera).name}
          </p>
          <p className="truncate font-semibold">{a}</p>
          <p className="truncate text-zinc-500 dark:text-zinc-400">{b}</p>
        </div>
      )
    }
    case 'output':
      return (
        <OutputBody node={node} workflow={workflow} generations={generations} onPick={onPick} />
      )
    case 'preview':
      return <PreviewBody node={node} workflow={workflow} generations={generations} />
  }
  return null
}

function ImageBody({ image }: { image?: PreparedReference }) {
  const url = useObjectUrl(image?.blob)
  return (
    <div className="dark:bg-night-900 relative aspect-[16/10] overflow-hidden rounded-lg bg-zinc-100">
      {url ? (
        <img src={url} alt="" className="size-full object-cover" draggable={false} />
      ) : (
        <div className="absolute inset-1.5 grid place-items-center rounded-md border-2 border-dashed border-purple-300/60 text-center text-[11px] text-zinc-500 dark:border-purple-300/30 dark:text-zinc-400">
          <span>
            <ImageIcon className="mx-auto mb-1 size-5 text-purple-400" aria-hidden="true" />
            No image yet
          </span>
        </div>
      )}
      {image && (
        <span className="absolute inset-x-0 bottom-0 truncate bg-black/60 px-2 py-0.5 text-[10.5px] text-white">
          {image.name}
        </span>
      )}
    </div>
  )
}

function GenerateBody({
  node,
  workflow,
  gen,
  onRun,
  onStop,
}: {
  node: WorkflowNode
  workflow: Workflow
  gen?: GenerateState
  onRun: (node: WorkflowNode) => void
  onStop: (run: Generation) => void
}) {
  const settings = generateSettings(node)
  const size = wiredSize(workflow, node)
  const on = useToolService(TOOL).service ?? 'fal'
  const each = listPriceOn(on, modelOn(on, settings.model), size ?? sizes['2k_portrait'])
  const step = gen?.running ? gen.run?.slots.find((s) => s.step)?.step : undefined
  return (
    <div className="flex items-center gap-2 rounded-lg bg-purple-500/10 py-1.5 pr-1.5 pl-2.5">
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-xs font-semibold">{models[settings.model].name}</p>
        <p className="truncate text-[11px] text-zinc-600 dark:text-zinc-300">
          {step ??
            `${settings.count} × ${size ? size.label : 'size from the input'} · ${
              gen?.fresh ? 'up to date' : `~${formatPrice(each * settings.count)}`
            }`}
        </p>
      </div>
      {gen?.running && gen.run ? (
        <button
          type="button"
          onClick={() => gen.run && onStop(gen.run)}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-zinc-300 px-2.5 text-xs font-semibold dark:border-white/15"
        >
          <Square className="size-3" aria-hidden="true" />
          Stop
        </button>
      ) : (
        <button
          type="button"
          onClick={() => onRun(node)}
          aria-label={`Run ${titleOf(node)}`}
          className={cn(
            'inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-3 text-xs font-bold text-white',
            gen?.fresh ? 'bg-purple-900/70 dark:bg-white/15' : 'bg-purple-600 hover:bg-purple-700',
          )}
        >
          <Play className="size-3 fill-current" aria-hidden="true" />
          {gen?.fresh ? 'Again' : 'Run'}
        </button>
      )}
    </div>
  )
}

function OutputBody({
  node,
  workflow,
  generations,
  onPick,
}: {
  node: WorkflowNode
  workflow: Workflow
  generations: Generation[]
  onPick: (output: WorkflowNode, run: Generation, index: number) => void
}) {
  const source = sourceOf(workflow, node)
  const runs = source ? runsOf(generations, source.id) : []
  const picked = pickedSlot(workflow, node, generations)
  const feeds = workflow.edges.some((e) => e.from.node === node.id)
  if (!source || !runs.length)
    return (
      <p className="rounded-lg border border-dashed border-zinc-300 px-2 py-3 text-center text-[11px] text-zinc-500 dark:border-white/15 dark:text-zinc-400">
        {source ? 'Results show here after Run' : 'Wire a Generate into it'}
      </p>
    )
  const current = signatureOf(workflow, source.id, generations)
  const newestDone = runs[0].slots.filter((s) => s.status === 'done').length
  return (
    <div>
      <div
        data-wheel-scroll="true"
        className="-mr-1 max-h-[340px] space-y-2.5 overflow-y-auto overscroll-contain pr-1"
      >
        {runs.map((run, r) => {
          const older = metaOf(run)?.signature !== current
          const running = isRunning(run)
          const several = run.slots.filter((s) => s.status === 'done').length > 1 || runs.length > 1
          return (
            <section key={run.id} aria-label={`Run ${runs.length - r}`}>
              <div className="mb-1 flex items-center gap-1.5 text-[10.5px] text-zinc-500 dark:text-zinc-400">
                <span className="font-semibold text-zinc-700 dark:text-zinc-200">
                  Run {runs.length - r}
                </span>
                <span>{timeAgo(run.startedAt)}</span>
                {older && !running && (
                  <span
                    className="rounded bg-zinc-200/70 px-1 dark:bg-white/10"
                    title="Made before the settings above the Generate last changed"
                  >
                    older settings
                  </span>
                )}
                {!running && (
                  <button
                    type="button"
                    onClick={() => {
                      const n = run.slots.filter((s) => s.status === 'done').length
                      if (
                        window.confirm(
                          `Delete run ${runs.length - r} and its ${n === 1 ? 'image' : `${n} images`} from this project? This can’t be undone.`,
                        )
                      )
                        remove(run.id)
                    }}
                    aria-label={`Delete run ${runs.length - r}`}
                    title="Delete this run"
                    className="ml-auto grid size-5 place-items-center rounded text-zinc-400 hover:bg-rose-500/10 hover:text-rose-500"
                  >
                    <Trash2 className="size-3" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {run.slots.map((slot, i) => {
                  const isPicked = picked?.run.id === run.id && picked.index === i
                  const done = slot.status === 'done' && !!slot.url
                  return (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: slots are positions.
                      key={i}
                      className={cn(
                        'group dark:bg-night-900 relative aspect-[3/4] overflow-hidden rounded-md bg-zinc-100',
                        isPicked
                          ? 'ring-2 ring-cyan-400'
                          : 'ring-1 ring-zinc-200 dark:ring-white/10',
                        older && !isPicked && 'opacity-80',
                      )}
                    >
                      {done ? (
                        <button
                          type="button"
                          onClick={() => openResults(runs, run, i)}
                          aria-label={`View image ${i + 1} of run ${runs.length - r} full size`}
                          title="View full size"
                          className="block size-full cursor-zoom-in"
                        >
                          <img
                            src={slot.url}
                            alt=""
                            className="size-full object-cover"
                            draggable={false}
                          />
                        </button>
                      ) : (
                        <span className="absolute inset-0 grid place-items-center">
                          {slot.status === 'error' ? (
                            <span className="px-1 text-[10px] text-rose-500" title={slot.error}>
                              Failed
                            </span>
                          ) : slot.status === 'cancelled' ? (
                            <span className="text-[10px] text-zinc-400">Stopped</span>
                          ) : (
                            <LoaderCircle
                              className="size-4 animate-spin text-purple-400"
                              aria-hidden="true"
                            />
                          )}
                        </span>
                      )}
                      {done && (several || isPicked) && (
                        <button
                          type="button"
                          onClick={() => onPick(node, run, i)}
                          aria-label={isPicked ? `Image ${i + 1} is picked` : `Pick image ${i + 1}`}
                          aria-pressed={isPicked}
                          title={isPicked ? 'Picked: this image goes on' : 'Pick this image'}
                          className={cn(
                            'absolute top-1 right-1 grid size-5 place-items-center rounded-full border transition-opacity',
                            isPicked
                              ? 'text-night-950 border-cyan-300 bg-cyan-400'
                              : 'border-white/80 bg-black/45 text-white opacity-70 group-hover:opacity-100 focus-visible:opacity-100',
                          )}
                        >
                          <Check
                            className={cn('size-3', !isPicked && 'opacity-60')}
                            aria-hidden="true"
                          />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          )
        })}
      </div>
      <p className="mt-1.5 text-[10.5px] text-zinc-500 dark:text-zinc-400">
        {feeds && !picked && newestDone > 1
          ? 'Tick one image to send on'
          : feeds && picked
            ? `Run ${runs.length - runs.indexOf(picked.run)}, image ${picked.index + 1} goes on`
            : `${runs.length} ${runs.length === 1 ? 'run' : 'runs'} kept`}
      </p>
    </div>
  )
}

/** "just now", "5 min ago", "3 h ago", or the date. */
function timeAgo(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`
  return new Date(at).toLocaleDateString()
}

/** Every finished image of an Output's runs in the app's viewer, newest first, opened at one. */
function openResults(runs: Generation[], run: Generation, index: number) {
  const done = runs.flatMap((g, r) =>
    g.slots
      .map((slot, i) => ({ g, slot, i, r }))
      .filter(({ slot }) => slot.status === 'done' && slot.url),
  )
  openLightbox(
    done.map(({ g, slot, i, r }) => ({
      src: slot.url as string,
      name: slot.name ?? `result-${i + 1}.png`,
      blob: slot.blob,
      onAddToGallery: slot.blob
        ? () => addResultToGallery(slot.blob as Blob, slot.name ?? `result-${i + 1}.png`, g.tool)
        : undefined,
      caption: [
        `Run ${runs.length - r}, image ${i + 1}`,
        `${g.size.width}×${g.size.height}`,
        slot.seed !== undefined ? `seed ${slot.seed}` : '',
        slot.note ?? '',
      ]
        .filter(Boolean)
        .join(' · '),
    })),
    Math.max(
      0,
      done.findIndex(({ g, i }) => g.id === run.id && i === index),
    ),
  )
}

/** The prompt a recipe would send, worked out again when anything above changes. */
export function useRecipePreview(
  node: WorkflowNode,
  workflow: Workflow,
  generations: Generation[],
) {
  const [state, setState] = useState<{
    text: string
    note?: string
    objectTags?: string[]
    tool?: string
    userText?: string
    error?: boolean
  }>({ text: '…' })
  useEffect(() => {
    let stale = false
    recipeInto(workflow, node, generations).then(
      (recipe) =>
        !stale &&
        setState({
          text: recipe.preview,
          note: recipe.previewNote,
          objectTags: recipe.objectTags,
          tool: recipe.tool,
          userText: recipe.userText,
        }),
      (error: Error) => !stale && setState({ text: error.message, error: true }),
    )
    return () => {
      stale = true
    }
  }, [node, workflow, generations])
  return state
}

function PreviewBody({
  node,
  workflow,
  generations,
}: {
  node: WorkflowNode
  workflow: Workflow
  generations: Generation[]
}) {
  const preview = useRecipePreview(node, workflow, generations)
  return (
    <p
      className={cn(
        'dark:bg-night-950 max-h-24 overflow-hidden rounded-lg bg-zinc-100 px-2 py-1.5 font-mono text-[10px] leading-snug whitespace-pre-line',
        preview.error ? 'text-rose-600 dark:text-rose-300' : 'text-zinc-700 dark:text-zinc-300',
      )}
    >
      {preview.text}
    </p>
  )
}
