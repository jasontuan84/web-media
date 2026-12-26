import {
  CircleAlert,
  ContactRound,
  FolderOpen,
  ImagePlus,
  LoaderCircle,
  RefreshCw,
  X,
} from 'lucide-react'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { useDropZone } from '@/components/tool/FileDropArea'
import { cn } from '@/lib/cn'
import { CharacterPicker } from '@/tools/personal/characters/CharacterPicker'
import { type Character, characterFile } from '@/tools/personal/characters/characters'
import { AssetPicker } from '../assets/AssetPicker'
import type { AssetKind } from '../assets/assets'
import {
  type PreparedReference,
  prepareReference,
  REFERENCE_MAX_BYTES,
  referenceAccept,
} from '../prompt/references'
import { ORIGINAL_SIDE, REMIX_REFERENCE_SIDE } from './recipe'

export interface SlotState {
  status: 'empty' | 'preparing' | 'ready' | 'error'
  name?: string
  thumbUrl?: string
  prepared?: PreparedReference
  /** A lossless copy at up to ORIGINAL_SIDE, kept here: the result is laid over it. */
  original?: PreparedReference
  error?: string
}

function looksLikeImage(file: File) {
  return file.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(file.name)
}

/**
 * One image of a remix, prepared (decoded, scaled, without metadata) as soon
 * as it is set; with `keepOriginal`, a full-size lossless copy too.
 */
export function useSlot(keepOriginal = false) {
  const [state, setState] = useState<SlotState>({ status: 'empty' })
  const stateRef = useRef(state)
  stateRef.current = state
  // Only the latest file counts when a second one is set while the first prepares.
  const turn = useRef(0)

  useEffect(
    () => () => {
      if (stateRef.current.thumbUrl) URL.revokeObjectURL(stateRef.current.thumbUrl)
    },
    [],
  )

  const swap = useCallback((next: SlotState) => {
    const old = stateRef.current.thumbUrl
    if (old && old !== next.thumbUrl) URL.revokeObjectURL(old)
    stateRef.current = next
    setState(next)
  }, [])

  const set = useCallback(
    (file: File) => {
      if (!looksLikeImage(file)) {
        swap({ status: 'error', name: file.name, error: 'Not an image' })
        return
      }
      if (file.size > REFERENCE_MAX_BYTES) {
        swap({ status: 'error', name: file.name, error: 'Over 50 MB' })
        return
      }
      const mine = ++turn.current
      swap({ status: 'preparing', name: file.name, thumbUrl: URL.createObjectURL(file) })
      Promise.all([
        prepareReference(file, REMIX_REFERENCE_SIDE),
        keepOriginal ? prepareReference(file, ORIGINAL_SIDE, true) : undefined,
      ])
        .then(([prepared, original]) => {
          if (mine !== turn.current) return
          // The original may not render (HEIC): show the prepared copy.
          swap({
            status: 'ready',
            name: file.name,
            prepared,
            original,
            thumbUrl: URL.createObjectURL(prepared.blob),
          })
        })
        .catch(() => {
          if (mine === turn.current)
            swap({ status: 'error', name: file.name, error: 'Could not read this image' })
        })
    },
    [swap, keepOriginal],
  )

  const clear = useCallback(() => {
    turn.current++
    swap({ status: 'empty' })
  }, [swap])

  /** Puts back an image of an earlier run. */
  const restore = useCallback(
    (prepared: PreparedReference | undefined, original?: PreparedReference) => {
      turn.current++
      swap(
        prepared
          ? {
              status: 'ready',
              name: prepared.name,
              prepared,
              original,
              thumbUrl: URL.createObjectURL(prepared.blob),
            }
          : { status: 'empty' },
      )
    },
    [swap],
  )

  return { state, set, clear, restore }
}

export type Slot = ReturnType<typeof useSlot>

interface Props {
  slot: Slot
  label: string
  /** What the image gives the result, under the label. */
  takes: string
  /** Shown while empty. */
  empty: string
  icon: ReactNode
  /** Image number as fal receives it, once filled. */
  number?: number
  variant: 'template' | 'swap'
  disabled?: boolean
  /** Opens the image in the viewer, once it is ready. */
  onView?: () => void
  /**
   * Offers the user's characters too: picking one sets their photo here,
   * then calls `onPick` for what else the tool takes from them.
   */
  characters?: { fills: string; onPick?: (character: Character) => void }
  /** The group "Saved images" opens on, for a slot that takes one kind of image. */
  savedKind?: AssetKind
}

/** A drop target for one image: click, drop, or paste while focused. */
export function ImageSlot({
  slot,
  label,
  takes,
  empty,
  icon,
  number,
  variant,
  disabled,
  onView,
  characters,
  savedKind,
}: Props) {
  const { state, set, clear } = slot
  const input = useRef<HTMLInputElement>(null)
  const drop = useDropZone((files) => files[0] && set(files[0]), { disabled })
  const filled = state.status !== 'empty'
  const big = variant === 'template'
  const pick = () => input.current?.click()
  // A ready image opens in the viewer; Replace and Remove sit beside it.
  const viewable = state.status === 'ready' && !!onView
  const open = () => (viewable ? onView?.() : pick())
  const [saved, setSaved] = useState(false)
  const [picking, setPicking] = useState(false)

  const preview = state.thumbUrl && (
    <img
      src={state.thumbUrl}
      alt={`${label}: ${state.name ?? ''}`}
      className={cn(
        'size-full',
        big ? 'object-contain' : 'object-cover',
        state.status === 'preparing' && 'opacity-60',
      )}
    />
  )

  return (
    <div>
      <div
        {...drop.props}
        // Paste an image while the slot has focus.
        onPaste={(event) => {
          if (disabled) return
          const file = [...event.clipboardData.files].find(looksLikeImage)
          if (!file) return
          event.preventDefault()
          set(file)
        }}
        className={cn(
          'group relative rounded-2xl transition',
          drop.over && 'outline-2 outline-offset-2 outline-purple-500',
          !drop.over &&
            drop.armed &&
            'outline-2 outline-offset-2 outline-purple-400/70 outline-dashed',
        )}
      >
        <input
          ref={input}
          type="file"
          accept={referenceAccept}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0]
            if (file) set(file)
            event.target.value = ''
          }}
        />

        {big ? (
          <button
            type="button"
            onClick={open}
            style={
              state.prepared
                ? { aspectRatio: `${state.prepared.width} / ${state.prepared.height}` }
                : undefined
            }
            disabled={disabled}
            aria-label={
              viewable ? `View the ${label.toLowerCase()}` : `Add the ${label.toLowerCase()}`
            }
            className={cn(
              'relative flex w-full flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl text-center transition',
              viewable && 'cursor-zoom-in',
              // Empty: fills the column. Filled: takes the photo's own shape.
              filled ? 'max-h-[28rem]' : 'h-72 sm:h-full sm:min-h-80',
              filled
                ? 'bg-zinc-900/5 ring-1 ring-zinc-200 dark:bg-black/30 dark:ring-white/10'
                : 'border-2 border-dashed border-purple-300/80 bg-purple-500/[0.04] hover:border-purple-400 hover:bg-purple-500/[0.08] dark:border-purple-400/30',
              'focus-visible:ring-4 focus-visible:ring-purple-500/30 focus-visible:outline-none disabled:cursor-not-allowed',
            )}
          >
            {filled ? (
              preview
            ) : (
              <>
                <span className="grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-purple-500/25">
                  {icon}
                </span>
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="mt-1 block px-6 text-sm text-zinc-500 dark:text-zinc-400">
                    {empty}
                  </span>
                  <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-white/70 px-3 py-1 text-xs font-medium text-purple-700 ring-1 ring-purple-200 dark:bg-white/5 dark:text-purple-200 dark:ring-purple-400/20">
                    <ImagePlus className="size-3.5" aria-hidden="true" />
                    Choose, drop or paste
                  </span>
                </span>
              </>
            )}
          </button>
        ) : (
          <button
            type="button"
            onClick={open}
            disabled={disabled}
            aria-label={
              viewable ? `View the ${label.toLowerCase()}` : `Add the ${label.toLowerCase()}`
            }
            className={cn(
              'flex w-full items-center gap-3 rounded-2xl p-2 pr-10 text-left transition',
              viewable && 'cursor-zoom-in',
              filled
                ? 'bg-purple-500/[0.06] ring-1 ring-purple-300/70 dark:ring-purple-400/30'
                : 'border border-dashed border-zinc-300 hover:border-purple-300 hover:bg-purple-500/[0.04] dark:border-white/15 dark:hover:border-purple-400/40',
              'focus-visible:ring-4 focus-visible:ring-purple-500/30 focus-visible:outline-none disabled:cursor-not-allowed',
            )}
          >
            <span
              className={cn(
                'relative grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl',
                filled
                  ? 'bg-zinc-900/5 dark:bg-black/30'
                  : 'bg-zinc-100 text-zinc-400 dark:bg-white/5 dark:text-zinc-500',
              )}
            >
              {filled ? preview : icon}
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-2 text-sm font-semibold">
                {label}
                {!filled && (
                  <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                    Optional
                  </span>
                )}
              </span>
              <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                {filled && state.status !== 'error' ? `Swaps in: ${takes.toLowerCase()}` : empty}
              </span>
            </span>
          </button>
        )}

        {/* Overlays shared by both variants. */}
        {number !== undefined && state.status === 'ready' && (
          <span
            title={`Sent as image ${number}`}
            className={cn(
              'pointer-events-none absolute rounded-md bg-black/60 px-1.5 text-[10px] leading-4 font-bold text-white',
              big ? 'top-3 left-3' : 'top-3 left-3',
            )}
          >
            {number}
          </span>
        )}
        {state.status === 'preparing' && (
          <span
            className={cn(
              'pointer-events-none absolute grid place-items-center',
              big ? 'inset-0' : 'top-2 left-2 size-16',
            )}
          >
            <LoaderCircle
              className="size-6 animate-spin text-white drop-shadow"
              aria-label="Preparing"
            />
          </span>
        )}
        {state.status === 'error' && (
          <p
            role="alert"
            className={cn(
              'flex items-center gap-1 text-xs text-red-600 dark:text-red-300',
              big
                ? 'absolute right-3 bottom-3 left-3 rounded-lg bg-white/90 px-2 py-1 dark:bg-black/70'
                : 'mt-1 px-2',
            )}
          >
            <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" />
            {state.name}: {state.error}
          </p>
        )}
        {filled && !disabled && (
          <div
            className={cn(
              'absolute flex gap-1',
              big ? 'top-3 right-3' : 'top-1/2 right-2 -translate-y-1/2 flex-col',
            )}
          >
            <button
              type="button"
              onClick={pick}
              title="Replace"
              className={cn(
                'grid place-items-center rounded-lg transition',
                big
                  ? 'size-8 bg-black/55 text-white backdrop-blur hover:bg-black/75'
                  : 'size-7 text-zinc-500 hover:bg-zinc-900/10 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white',
              )}
            >
              <RefreshCw className="size-4" aria-hidden="true" />
              <span className="sr-only">Replace the {label.toLowerCase()}</span>
            </button>
            <button
              type="button"
              onClick={clear}
              title="Remove"
              className={cn(
                'grid place-items-center rounded-lg transition',
                big
                  ? 'size-8 bg-black/55 text-white backdrop-blur hover:bg-black/75'
                  : 'size-7 text-zinc-500 hover:bg-zinc-900/10 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white',
              )}
            >
              <X className="size-4" aria-hidden="true" />
              <span className="sr-only">Remove the {label.toLowerCase()}</span>
            </button>
          </div>
        )}
        {drop.over && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-2xl bg-purple-500/20 backdrop-blur-[1px]">
            <span className="rounded-full bg-white/90 px-3 py-1 text-xs font-semibold text-purple-700 dark:bg-black/70 dark:text-purple-200">
              Drop as {label.toLowerCase()}
            </span>
          </div>
        )}
      </div>
      {!disabled && (
        <div className="mt-1.5 flex flex-wrap gap-x-3">
          {characters && (
            <button
              type="button"
              onClick={() => setPicking(true)}
              className="inline-flex items-center gap-1 rounded-md px-1 text-xs font-medium text-pink-700 hover:underline dark:text-pink-300"
            >
              <ContactRound className="size-3.5" aria-hidden="true" />
              From my characters
            </button>
          )}
          <button
            type="button"
            onClick={() => setSaved(true)}
            className="inline-flex items-center gap-1 rounded-md px-1 text-xs font-medium text-purple-700 hover:underline dark:text-purple-300"
          >
            <FolderOpen className="size-3.5" aria-hidden="true" />
            From saved images
          </button>
        </div>
      )}
      {picking && characters && (
        <CharacterPicker
          fills={characters.fills}
          onClose={() => setPicking(false)}
          onPick={(character) => {
            const file = characterFile(character)
            if (file) set(file)
            characters.onPick?.(character)
          }}
        />
      )}
      <AssetPicker
        open={saved}
        onClose={() => setSaved(false)}
        onPick={(file) => set(file)}
        title={`Saved images: ${label.toLowerCase()}`}
        kind={savedKind}
      />
    </div>
  )
}
