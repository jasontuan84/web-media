import { Check, Copy, Info, LoaderCircle, Pencil, Plus, X } from 'lucide-react'
import { type CSSProperties, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { MAX_DETAIL } from './refWords'

/*
 * The words of a pose or an expression, as they go to the model with its
 * image: an "i" button on a card opens them. A native popover, so it sits in
 * the top layer above the picker's dialog, is not clipped by the card or the
 * scrolling grid, and closes on Escape or a click outside without closing
 * the dialog; focus goes back to the button. Beside the card on a wide
 * screen (right, else left, else below), a sheet at the bottom on a phone.
 * The user's own images can have their words written or changed by hand.
 */

const WIDTH = 320
const GAP = 8
const EDGE = 8
/** Below this width the words open as a bottom sheet. */
const SHEET_BELOW = 640

type Place = { style: CSSProperties; sheet: boolean; placed: boolean }

/** Hidden until measured: the popover opens before its place is known. */
const UNPLACED: Place = { style: { width: WIDTH }, sheet: false, placed: false }

function placeBeside(anchor: DOMRect, height: number): Place {
  const vw = window.innerWidth
  const vh = window.innerHeight
  if (vw < SHEET_BELOW)
    return { style: { left: 0, right: 0, bottom: 0 }, sheet: true, placed: true }
  const top = Math.min(Math.max(anchor.top, EDGE), Math.max(EDGE, vh - height - EDGE))
  if (anchor.right + GAP + WIDTH <= vw - EDGE)
    return { style: { left: anchor.right + GAP, top, width: WIDTH }, sheet: false, placed: true }
  if (anchor.left - GAP - WIDTH >= EDGE)
    return {
      style: { left: anchor.left - GAP - WIDTH, top, width: WIDTH },
      sheet: false,
      placed: true,
    }
  const left = Math.min(Math.max(anchor.left, EDGE), vw - WIDTH - EDGE)
  const below = anchor.bottom + GAP
  return {
    style: {
      left,
      top: below + height <= vh - EDGE ? below : Math.max(EDGE, anchor.top - GAP - height),
      width: WIDTH,
    },
    sheet: false,
    placed: true,
  }
}

export function RefInfo({
  title,
  subtitle,
  detail,
  empty,
  image,
  use,
  onSave,
  placeholder,
  plain,
  className,
}: {
  /** The pose's or expression's name. */
  title: string
  /** "Standing · #2", "Your own · on a chair". */
  subtitle: string
  /** The words sent to the model; none for a custom image saved without them. */
  detail?: string
  /** What to say when there are no words. */
  empty: string
  /** The picture, shown in the sheet, where the card is hidden behind it. */
  image?: string
  /** Picks it from the words; inUse when it is already picked. */
  use?: { label: string; inUse: boolean; onUse: () => void }
  /** Keeps words written by hand (empty removes them); only the user's own images have it. */
  onSave?: (detail: string) => Promise<unknown>
  /** An example of the words, in the empty field. */
  placeholder?: string
  /** A plain, always visible button, for a field rather than over a picture. */
  plain?: boolean
  /** Where the button sits on its card. */
  className?: string
}) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const close = useRef<HTMLButtonElement>(null)
  const [place, setPlace] = useState<Place>(UNPLACED)
  const [copied, setCopied] = useState(false)
  const [draft, setDraft] = useState<string>()
  const [saving, setSaving] = useState(false)
  const [problem, setProblem] = useState<string>()
  const field = useRef<HTMLTextAreaElement>(null)
  const editing = draft !== undefined

  // Placed beside the card it belongs to, once its height is known, and again
  // when the grid scrolls or the window changes size.
  useLayoutEffect(() => {
    if (!open) return
    const measure = () => {
      const anchor = button.current?.closest('[data-ref-card]') ?? button.current
      if (!anchor || !panel.current) return undefined
      return placeBeside(anchor.getBoundingClientRect(), panel.current.offsetHeight)
    }
    const update = () => {
      const next = measure()
      if (next) setPlace(next)
    }
    // Put in place still hidden, then shown on the next frame, so it eases in.
    const first = measure()
    if (first) setPlace({ ...first, placed: false })
    const frame = requestAnimationFrame(() => setPlace((p) => ({ ...p, placed: true })))
    close.current?.focus()
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [open])

  // Writing changes the height: placed again, and the field takes the focus.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when writing starts or ends.
  useLayoutEffect(() => {
    if (!open) return
    const anchor = button.current?.closest('[data-ref-card]') ?? button.current
    if (anchor && panel.current)
      setPlace(placeBeside(anchor.getBoundingClientRect(), panel.current.offsetHeight))
    if (editing) {
      const el = field.current
      el?.focus()
      el?.setSelectionRange(el.value.length, el.value.length)
    }
  }, [editing])

  function startEdit() {
    setProblem(undefined)
    setDraft(detail ?? '')
  }

  async function save() {
    if (!onSave || draft === undefined) return
    const words = draft.replace(/\s+/g, ' ').trim()
    setSaving(true)
    setProblem(undefined)
    try {
      await onSave(words)
      setDraft(undefined)
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'The description could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  async function copy() {
    if (!detail) return
    try {
      await navigator.clipboard.writeText(detail)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      // No clipboard access: the words can still be selected by hand.
    }
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={`Description of ${title}`}
        title="Description"
        className={cn(
          plain
            ? 'grid size-8 place-items-center rounded-lg text-zinc-500 transition hover:bg-zinc-900/5 hover:text-purple-700 focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-purple-200'
            : [
                'grid size-7 place-items-center rounded-full bg-black/60 text-white backdrop-blur-sm transition hover:bg-purple-600 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none',
                // Shown on hover or keyboard focus of the card, always on a touch screen and while open.
                'opacity-0 group-hover:opacity-100 group-has-[:focus-visible]:opacity-100 [@media(hover:none)]:opacity-100',
                open && 'bg-purple-600 opacity-100',
                !detail && 'text-white/60 outline-1 outline-white/50 outline-dashed',
              ],
          plain && open && 'bg-purple-500/10 text-purple-700 dark:text-purple-200',
          className,
        )}
      >
        <Info className="size-3.5" aria-hidden="true" />
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="dialog"
        aria-labelledby={`${id}-title`}
        onToggle={(event) => {
          const shown = event.newState === 'open'
          setOpen(shown)
          if (!shown) {
            setCopied(false)
            setPlace(UNPLACED)
            // Closing without saving drops what was being written.
            setDraft(undefined)
            setProblem(undefined)
          }
        }}
        style={place.style}
        className={cn(
          'fixed m-0 overflow-hidden border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl shadow-purple-950/20 dark:border-white/10 dark:bg-[#1b1233] dark:text-zinc-100',
          'transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none',
          !place.placed && 'opacity-0',
          place.sheet
            ? 'inset-x-0 top-auto bottom-0 max-h-[80vh] w-full max-w-none rounded-t-3xl'
            : 'inset-auto max-h-[70vh] rounded-2xl',
          !place.placed && (place.sheet ? 'translate-y-6' : 'scale-[0.96]'),
        )}
      >
        {open && (
          <div className="flex max-h-[inherit] flex-col">
            {place.sheet && (
              <span
                className="mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-zinc-300 dark:bg-white/20"
                aria-hidden="true"
              />
            )}
            <header className="flex items-start gap-3 border-b border-zinc-200/70 px-4 pt-3 pb-2.5 dark:border-white/10">
              {place.sheet && image && (
                <img
                  src={image}
                  alt=""
                  className="h-16 w-14 shrink-0 rounded-lg bg-zinc-800 object-cover"
                />
              )}
              <div className="min-w-0 flex-1">
                <h3 id={`${id}-title`} className="text-sm leading-snug font-semibold">
                  {title}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">{subtitle}</p>
              </div>
              {detail && onSave && !editing && (
                <button
                  type="button"
                  onClick={startEdit}
                  aria-label="Edit the description"
                  title="Edit"
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  <Pencil className="size-4" aria-hidden="true" />
                </button>
              )}
              {detail && !editing && (
                <button
                  type="button"
                  onClick={copy}
                  aria-label={copied ? 'Copied' : 'Copy the description'}
                  title={copied ? 'Copied' : 'Copy'}
                  className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
                >
                  {copied ? (
                    <Check className="size-4 text-emerald-500" aria-hidden="true" />
                  ) : (
                    <Copy className="size-4" aria-hidden="true" />
                  )}
                </button>
              )}
              <button
                type="button"
                popoverTarget={id}
                popoverTargetAction="hide"
                ref={close}
                aria-label="Close"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-900/5 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
              {editing ? (
                <div>
                  <textarea
                    ref={field}
                    value={draft}
                    maxLength={MAX_DETAIL}
                    rows={6}
                    aria-label="Description"
                    placeholder={placeholder}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                        event.preventDefault()
                        void save()
                      } else if (event.key === 'Escape') {
                        // Escape leaves the writing, not the popover.
                        event.preventDefault()
                        event.stopPropagation()
                        setDraft(undefined)
                        close.current?.focus()
                      }
                    }}
                    disabled={saving}
                    className="block w-full resize-y rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm leading-relaxed outline-none placeholder:text-zinc-400 focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:opacity-60 dark:border-white/10 dark:bg-black/30 dark:focus:border-purple-400/60"
                  />
                  <p className="mt-1 flex justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                    <span>Left and right as seen in the picture. ⌘/Ctrl+Enter saves.</span>
                    <span className="tabular-nums">
                      {draft.length}/{MAX_DETAIL}
                    </span>
                  </p>
                  {problem && (
                    <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">
                      {problem}
                    </p>
                  )}
                </div>
              ) : detail ? (
                <p className="text-sm leading-relaxed text-pretty select-text">{detail}</p>
              ) : (
                <div className="rounded-xl border border-dashed border-zinc-300 px-3 py-2.5 dark:border-white/15">
                  <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    {empty}
                  </p>
                  {onSave && (
                    <Button size="sm" variant="ghost" onClick={startEdit} className="mt-1.5 -ml-2">
                      <Plus className="size-3.5" aria-hidden="true" />
                      Write a description
                    </Button>
                  )}
                </div>
              )}
            </div>
            <footer className="flex items-center gap-3 border-t border-zinc-200/70 px-4 py-2.5 dark:border-white/10">
              {editing ? (
                <div className="ml-auto flex gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setDraft(undefined)
                      setProblem(undefined)
                    }}
                    disabled={saving}
                  >
                    Cancel
                  </Button>
                  <Button size="sm" variant="primary" onClick={() => void save()} disabled={saving}>
                    {saving && (
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                    )}
                    Save
                  </Button>
                </div>
              ) : (
                <>
                  <p className="flex min-w-0 flex-1 items-start gap-1.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                    <Info className="mt-px size-3 shrink-0" aria-hidden="true" />
                    {detail
                      ? 'Left and right as seen in the picture. Sent to the model with the image.'
                      : 'Only the image is sent to the model.'}
                  </p>
                  {use &&
                    (use.inUse ? (
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-fuchsia-600 dark:text-fuchsia-400">
                        <Check className="size-3.5" aria-hidden="true" />
                        In use
                      </span>
                    ) : (
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          panel.current?.hidePopover()
                          use.onUse()
                        }}
                        className="shrink-0"
                      >
                        {use.label}
                      </Button>
                    ))}
                </>
              )}
            </footer>
          </div>
        )}
      </div>
    </>
  )
}
