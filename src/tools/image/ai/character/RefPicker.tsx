import { Check, ChevronRight, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { cn } from '@/lib/cn'
import type { BodyGender } from '../remix/body'
import { CustomRefTab } from './CustomRefTab'
import { type LoadedRef, updateCustomRef, useCustomRefs } from './customRefs'
import { RefInfo } from './RefInfo'
import { CUSTOM_SET, type RefKind, type RefPick, refSets, refUrl } from './refs'
import { DETAIL_EXAMPLE } from './refWords'

/** A choice in words, without a reference image (the tearful expressions). */
export interface WordChoice {
  id: string
  label: string
  hint: string
}

const same = (a: RefPick | undefined, set: string, n: number) => a?.set === set && a?.n === n

/**
 * A pose or an expression from the reference sheets: the field shows the pick
 * with a button to clear it; clicking it opens a grid of the sheets for the
 * chosen gender, one tab per set from A to Z, then the user's own images
 * (Custom), last and in its own colour.
 */
export function RefPicker({
  kind,
  gender,
  value,
  onPick,
  onCustom,
  onClear,
  words,
  wordValue,
  onWord,
  empty,
  emptyHint,
  icon,
  number,
  disabled,
}: {
  kind: RefKind
  gender: BodyGender
  value: RefPick | undefined
  onPick: (set: string, n: number) => void
  /** One of the user's own images was picked (or renamed while picked). */
  onCustom: (item: LoadedRef) => void
  onClear: () => void
  /** Choices in words, in their own tab after the sheets. */
  words?: WordChoice[]
  /** The word choice in use, shown when no image is picked. */
  wordValue?: WordChoice
  onWord?: (id: string) => void
  empty: string
  emptyHint: string
  icon: ReactNode
  /** The image number the prompt gives the pick. */
  number?: number
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const name = kind === 'pose' ? 'pose' : 'expression'
  const picked = value ?? wordValue
  const custom = useCustomRefs(kind, gender).items
  // A custom image deleted since it was picked has no picture to show.
  const thumb = value?.custom
    ? custom.find((i) => i.id === value.custom?.id)?.url
    : value
      ? refUrl(kind, value, true)
      : undefined
  const hint = value?.custom
    ? thumb
      ? `Your own ${name}, copied by the model`
      : 'Deleted from Custom: pick another'
    : value
      ? `From the ${name} sheet, copied by the model`
      : wordValue
        ? 'Described in words'
        : emptyHint
  return (
    <>
      <div
        data-ref-card
        className={cn(
          'relative flex min-h-24 items-stretch overflow-hidden rounded-2xl border transition',
          picked
            ? 'border-purple-400/70 bg-purple-500/[0.06]'
            : 'border-dashed border-zinc-300 bg-white/40 hover:border-purple-300 dark:border-white/15 dark:bg-white/[0.03]',
          disabled && 'opacity-60',
        )}
      >
        <button
          type="button"
          onClick={() => setOpen(true)}
          disabled={disabled}
          aria-haspopup="dialog"
          className="flex min-w-0 flex-1 items-center gap-3 p-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:ring-inset disabled:cursor-not-allowed"
        >
          {thumb ? (
            <img
              src={thumb}
              alt=""
              className="h-20 w-[72px] shrink-0 rounded-xl bg-zinc-800 object-cover"
            />
          ) : (
            <span className="grid h-20 w-[72px] shrink-0 place-items-center rounded-xl bg-zinc-900/5 text-zinc-400 dark:bg-white/5">
              {icon}
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">
              {picked ? picked.label : empty}
            </span>
            <span className="block text-xs leading-snug text-zinc-500 dark:text-zinc-400">
              {hint}
            </span>
          </span>
          <ChevronRight className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
        </button>
        {number !== undefined && value && (
          <span className="pointer-events-none absolute top-1.5 left-1.5 grid size-5 place-items-center rounded-full bg-black/70 text-[11px] font-bold text-white">
            {number}
          </span>
        )}
        {value && thumb && (
          <div className="grid shrink-0 place-items-center pr-1">
            <RefInfo
              plain
              title={value.label}
              subtitle={
                value.custom
                  ? `Your own ${name}`
                  : `${refSets(gender, kind).find((s) => s.id === value.set)?.label ?? 'Sheet'} · #${value.n}`
              }
              detail={value.detail}
              empty={`No description: only the image is sent. ${kind === 'pose' ? 'Poses saved from Clone Pose' : 'Expressions saved from Clone Expression'} get one, or write one.`}
              image={thumb}
              {...(value.custom
                ? {
                    onSave: (detail: string) => updateCustomRef(value.custom?.id ?? '', { detail }),
                    placeholder: DETAIL_EXAMPLE[kind],
                  }
                : {})}
            />
          </div>
        )}
        {picked && (
          <button
            type="button"
            onClick={onClear}
            disabled={disabled}
            aria-label={`Clear the ${name}`}
            title={`Clear the ${name}`}
            className="grid w-10 shrink-0 place-items-center border-l border-purple-400/30 text-zinc-500 hover:bg-zinc-900/5 hover:text-zinc-900 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {open && (
        <RefDialog
          kind={kind}
          gender={gender}
          value={value}
          words={words}
          wordValue={value ? undefined : wordValue}
          onClose={() => setOpen(false)}
          onPick={(set, n) => {
            onPick(set, n)
            setOpen(false)
          }}
          onCustom={(item, close) => {
            onCustom(item)
            if (close) setOpen(false)
          }}
          onCustomRemoved={onClear}
          onWord={(id) => {
            onWord?.(id)
            setOpen(false)
          }}
          onClear={
            picked
              ? () => {
                  onClear()
                  setOpen(false)
                }
              : undefined
          }
        />
      )}
    </>
  )
}

const WORDS_TAB = 'words'

function RefDialog({
  kind,
  gender,
  value,
  words,
  wordValue,
  onClose,
  onPick,
  onCustom,
  onCustomRemoved,
  onWord,
  onClear,
}: {
  kind: RefKind
  gender: BodyGender
  value: RefPick | undefined
  words?: WordChoice[]
  wordValue?: WordChoice
  onClose: () => void
  onPick: (set: string, n: number) => void
  /** close is false for a rename or a seat change of the picked image. */
  onCustom: (item: LoadedRef, close: boolean) => void
  onCustomRemoved: () => void
  onWord: (id: string) => void
  onClear?: () => void
}) {
  // From A to Z by name, whatever order the sheets were cut in.
  const sets = [...refSets(gender, kind)].sort((a, b) =>
    a.label.localeCompare(b.label, 'en', { numeric: true }),
  )
  const [tab, setTab] = useState(() =>
    value?.custom
      ? CUSTOM_SET
      : value && sets.some((s) => s.id === value.set)
        ? value.set
        : wordValue
          ? WORDS_TAB
          : sets[0]?.id,
  )
  const set = sets.find((s) => s.id === tab)
  const name = kind === 'pose' ? 'pose' : 'expression'
  const who = gender === 'female' ? 'Women' : 'Men'
  const title = kind === 'pose' ? 'Choose a pose' : 'Choose an expression'
  const tabs = [
    ...sets.map((s) => ({ id: s.id, label: s.label })),
    ...(words?.length ? [{ id: WORDS_TAB, label: 'In words' }] : []),
    // The user's own images: always last, and amber where the sheets are purple.
    { id: CUSTOM_SET, label: 'Custom' },
  ]

  return (
    <Modal
      title={title}
      subtitle={`${who}’s ${kind === 'pose' ? 'poses' : 'expressions'}, or your own under Custom. The model copies only the ${kind === 'pose' ? 'pose' : 'expression'}, not the look of the figure.`}
      onClose={onClose}
      className="w-[min(1100px,96vw)]"
      footer={
        <>
          {onClear && (
            <Button variant="ghost" onClick={onClear} className="mr-auto">
              <X className="size-4" aria-hidden="true" />
              Clear the {kind === 'pose' ? 'pose' : 'expression'}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </>
      }
    >
      <div role="tablist" aria-label="Sheets" className="mb-4 flex flex-wrap gap-2">
        {tabs.map((t) => {
          const current = t.id === tab
          const holdsPick = value?.set === t.id || (t.id === WORDS_TAB && !!wordValue)
          const own = t.id === CUSTOM_SET
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={current}
              onClick={() => setTab(t.id)}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full border px-4 text-sm font-medium transition',
                own
                  ? current
                    ? 'border-amber-500 bg-amber-500 text-white'
                    : 'border-amber-400/70 bg-amber-400/10 text-amber-700 hover:border-amber-500 dark:border-amber-400/40 dark:text-amber-300'
                  : current
                    ? 'border-purple-500 bg-purple-600 text-white'
                    : 'border-zinc-200/80 bg-white/50 hover:border-purple-300 dark:border-white/10 dark:bg-white/[0.03]',
              )}
            >
              {t.label}
              {holdsPick && !current && (
                <span className="size-1.5 rounded-full bg-fuchsia-500" aria-label="(selected)" />
              )}
            </button>
          )
        })}
      </div>

      {set && (
        <ul
          role="tabpanel"
          aria-label={set.label}
          className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5"
        >
          {set.items.map((label, i) => {
            const n = i + 1
            const checked = same(value, set.id, n)
            const thumbUrl = refUrl(kind, { gender, set: set.id, n }, true)
            return (
              <li key={n}>
                <div
                  data-ref-card
                  className={cn(
                    'group relative overflow-hidden rounded-2xl border-2 transition',
                    checked
                      ? 'border-fuchsia-500 shadow-lg shadow-fuchsia-500/25'
                      : 'border-transparent hover:border-purple-300 dark:hover:border-purple-400/50',
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onPick(set.id, n)}
                    aria-pressed={checked}
                    className="relative block w-full text-left focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none focus-visible:ring-inset"
                  >
                    <img
                      src={thumbUrl}
                      alt=""
                      loading="lazy"
                      width={set.size[0]}
                      height={set.size[1]}
                      className="aspect-[480/538] w-full bg-zinc-800 object-cover transition group-hover:scale-[1.03]"
                    />
                    <span className="absolute top-1.5 left-1.5 grid size-5 place-items-center rounded-full bg-black/60 text-[10px] font-bold text-white tabular-nums">
                      {n}
                    </span>
                    {checked && (
                      <span className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-fuchsia-500 text-white">
                        <Check className="size-3.5" aria-hidden="true" />
                      </span>
                    )}
                    <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent pt-5 pr-10 pb-1.5 pl-2 text-xs leading-tight font-medium text-white">
                      {label}
                    </span>
                  </button>
                  <RefInfo
                    title={label}
                    subtitle={`${set.label} · #${n}`}
                    detail={set.details[i]}
                    empty={`This ${name} has no description.`}
                    image={thumbUrl}
                    use={{
                      label: `Use this ${name}`,
                      inUse: checked,
                      onUse: () => onPick(set.id, n),
                    }}
                    className="absolute right-1.5 bottom-1.5"
                  />
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {tab === CUSTOM_SET && (
        <CustomRefTab
          kind={kind}
          gender={gender}
          value={value}
          onPick={(item) => onCustom(item, true)}
          onChanged={(item) => onCustom(item, false)}
          onRemoved={onCustomRemoved}
        />
      )}

      {tab === WORDS_TAB && words && (
        <ul role="tabpanel" aria-label="In words" className="grid gap-2.5 sm:grid-cols-2">
          {words.map((w) => {
            const checked = wordValue?.id === w.id
            return (
              <li key={w.id}>
                <button
                  type="button"
                  onClick={() => onWord(w.id)}
                  aria-pressed={checked}
                  className={cn(
                    'block w-full rounded-2xl border-2 p-3 text-left transition focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none',
                    checked
                      ? 'border-fuchsia-500 bg-fuchsia-500/10'
                      : 'border-zinc-200/80 hover:border-purple-300 dark:border-white/10',
                  )}
                >
                  <span className="block text-sm font-semibold">{w.label}</span>
                  <span className="block text-xs leading-snug text-zinc-500 dark:text-zinc-400">
                    {w.hint}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </Modal>
  )
}
