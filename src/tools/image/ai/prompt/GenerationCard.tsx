import {
  ArrowRightLeft,
  CircleAlert,
  Download,
  Expand,
  ImagePlus,
  RotateCcw,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'
import { formatBytes } from '@/lib/format'
import { setPendingFiles } from '@/lib/pendingFile'
import { cancel, type Generation, type ImageSlot, isRunning, remove } from './generations'
import { models } from './options'

/** Seconds since start, ticking while the run goes on. */
function useElapsed(start: number, end?: number) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (end) return
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [end])
  return ((end ?? now) - start) / 1000
}

function SlotTile({
  slot,
  generation,
  onUseAsReference,
}: {
  slot: ImageSlot
  generation: Generation
  onUseAsReference?: (blob: Blob, name: string) => void
}) {
  const navigate = useNavigate()
  const { size } = generation
  // Tall images would fill the whole card width: cap them at 70% of the
  // screen height, keeping the shape, and centre them.
  const aspect = {
    aspectRatio: `${size.width} / ${size.height}`,
    maxWidth: `calc(70vh * ${size.width / size.height})`,
  }

  if (slot.status === 'done' && slot.url && slot.blob) {
    const blob = slot.blob
    const name = slot.name ?? 'image.png'
    return (
      <figure
        style={{ maxWidth: aspect.maxWidth }}
        className="group relative mx-auto w-full overflow-hidden rounded-2xl bg-zinc-900/5 dark:bg-black/30"
      >
        <img
          src={slot.url}
          alt={generation.prompt}
          style={aspect}
          className="block w-full object-cover"
        />
        {slot.flagged && (
          <p className="absolute inset-x-3 top-3 flex items-center gap-2 rounded-xl bg-black/70 px-3 py-2 text-xs text-amber-200 backdrop-blur">
            <ShieldAlert className="size-4 shrink-0" aria-hidden="true" />
            fal.ai’s safety filter blanked this image. Try rewording the prompt.
          </p>
        )}
        <figcaption className="absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 bg-gradient-to-t from-black/75 via-black/40 to-transparent p-3 pt-10 text-white opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
          <span className="text-xs text-white/80 tabular-nums">
            {size.width}×{size.height} · {formatBytes(blob.size)}
            {slot.seed !== undefined && ` · seed ${slot.seed}`}
          </span>
          <span className="flex gap-1.5">
            <a
              href={slot.url}
              target="_blank"
              rel="noreferrer"
              title="Open full size"
              className="grid size-8 place-items-center rounded-lg bg-white/15 backdrop-blur transition hover:bg-white/30"
            >
              <Expand className="size-4" aria-hidden="true" />
              <span className="sr-only">Open full size</span>
            </a>
            {onUseAsReference && (
              <button
                type="button"
                title="Attach to the prompt, to edit this image further"
                onClick={() => onUseAsReference(blob, name)}
                className="grid size-8 place-items-center rounded-lg bg-white/15 backdrop-blur transition hover:bg-white/30"
              >
                <ImagePlus className="size-4" aria-hidden="true" />
                <span className="sr-only">Use as reference image</span>
              </button>
            )}
            <button
              type="button"
              title="Convert to JPEG, WebP, AVIF or HEIC, or resize"
              onClick={() => {
                setPendingFiles([new File([blob], name, { type: blob.type })])
                navigate('/tools/image-convert')
              }}
              className="grid size-8 place-items-center rounded-lg bg-white/15 backdrop-blur transition hover:bg-white/30"
            >
              <ArrowRightLeft className="size-4" aria-hidden="true" />
              <span className="sr-only">Open in Image Converter</span>
            </button>
            <button
              type="button"
              onClick={() => downloadBlob(blob, name)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-white px-3 text-sm font-semibold text-zinc-900 transition hover:bg-white/90"
            >
              <Download className="size-4" aria-hidden="true" />
              Download
            </button>
          </span>
        </figcaption>
      </figure>
    )
  }

  if (slot.status === 'error' || slot.status === 'cancelled') {
    return (
      <div
        style={aspect}
        className={cn(
          'mx-auto flex w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed p-4 text-center text-sm',
          slot.status === 'error'
            ? 'border-red-500/40 bg-red-500/5 text-red-700 dark:text-red-300'
            : 'border-zinc-300 text-zinc-500 dark:border-white/10',
        )}
      >
        {slot.status === 'error' && <CircleAlert className="size-5" aria-hidden="true" />}
        <p className="max-w-sm">{slot.status === 'error' ? slot.error : 'Cancelled'}</p>
      </div>
    )
  }

  return (
    <div
      style={aspect}
      className="relative mx-auto grid w-full place-items-center overflow-hidden rounded-2xl border border-purple-500/20 bg-purple-500/5"
    >
      <span
        aria-hidden="true"
        className="animate-shimmer absolute inset-0 bg-[size:200%_100%] bg-[linear-gradient(100deg,transparent_20%,rgb(168_85_247/0.18)_50%,transparent_80%)]"
      />
      <p className="relative flex items-center gap-2 text-sm font-medium text-purple-700 dark:text-purple-200">
        <span className="size-2 animate-pulse rounded-full bg-purple-500" aria-hidden="true" />
        {slot.status === 'sending'
          ? 'Sending to fal.ai…'
          : slot.status === 'queued'
            ? slot.position
              ? `In fal.ai’s queue, #${slot.position + 1}`
              : 'Waiting for fal.ai…'
            : 'Generating…'}
      </p>
    </div>
  )
}

interface Props {
  generation: Generation
  /** Put this run's prompt, settings and references back in the form. */
  onReuse: (generation: Generation) => void
  /** Attach a result to the prompt; missing when no more can be attached. */
  onUseAsReference?: (blob: Blob, name: string) => void
  /** The form is locked by a run: nothing may change it. */
  locked?: boolean
}

export function GenerationCard({ generation, onReuse, onUseAsReference, locked }: Props) {
  const running = isRunning(generation)
  const elapsed = useElapsed(generation.startedAt, generation.finishedAt)
  const { options, size, slots } = generation
  const failed = slots.filter((s) => s.status === 'error').length

  return (
    <article className="glass space-y-4 rounded-3xl p-4 sm:p-5" aria-busy={running}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 font-medium" title={generation.prompt}>
            {generation.prompt}
          </p>
          {generation.references.length > 0 && (
            <ul className="mt-2 flex gap-1.5" aria-label="Reference images">
              {generation.references.map((reference, i) => (
                <li
                  key={reference.url}
                  title={`Image ${i + 1}: ${reference.name}`}
                  className="relative size-9 overflow-hidden rounded-md ring-1 ring-zinc-200 dark:ring-white/10"
                >
                  <img
                    src={reference.url}
                    alt={reference.name}
                    className="size-full object-cover"
                  />
                  <span className="absolute bottom-0 left-0 rounded-tr bg-black/60 px-1 text-[9px] font-bold text-white">
                    {i + 1}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 flex flex-wrap gap-x-2 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
            <span>
              {size.label} · {size.width}×{size.height}
            </span>
            <span>·</span>
            <span>
              FLUX.2 {models[options.model].label}
              {generation.references.length ? ' Edit' : ''}
            </span>
            <span>·</span>
            <span aria-live="off">
              {running ? 'Running ' : failed === slots.length ? 'Failed after ' : 'Done in '}
              {elapsed.toFixed(1)} s
            </span>
          </p>
        </div>
        <div className="flex shrink-0 gap-1">
          {running ? (
            <Button size="sm" variant="ghost" onClick={() => cancel(generation.id)}>
              <Square className="size-3.5 fill-current" aria-hidden="true" />
              Stop
            </Button>
          ) : (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onReuse(generation)}
                disabled={locked}
                title={
                  locked
                    ? 'Available when the current run finishes'
                    : 'Put this prompt and these settings back in the form'
                }
              >
                <RotateCcw className="size-3.5" aria-hidden="true" />
                <span className="max-sm:sr-only">Reuse</span>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => remove(generation.id)}
                title="Remove from this list"
              >
                <Trash2 className="size-3.5" aria-hidden="true" />
                <span className="sr-only">Remove</span>
              </Button>
            </>
          )}
        </div>
      </header>
      <div className={cn('grid gap-3', slots.length > 1 && 'sm:grid-cols-2')}>
        {slots.map((slot, i) => (
          <SlotTile
            // biome-ignore lint/suspicious/noArrayIndexKey: slots never reorder
            key={i}
            slot={slot}
            generation={generation}
            onUseAsReference={locked ? undefined : onUseAsReference}
          />
        ))}
      </div>
    </article>
  )
}
