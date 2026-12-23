import { AtSign, CircleAlert } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { cn } from '@/lib/cn'
import { tagsIn } from './spec'

interface Props {
  id: string
  value: string
  onChange: (value: string) => void
  /** Ctrl/⌘ Enter, when no suggestion is open. */
  onSubmit: () => void
  /** The objects' tags, offered after @. */
  tags: string[]
  maxLength: number
  placeholder: string
  disabled?: boolean
}

/** The @word being typed just before the caret, or null. */
function typedTag(value: string, caret: number): { query: string; start: number } | null {
  const match = value.slice(0, caret).match(/(^|[^\p{L}\p{N}_-])@([\p{L}\p{N}_-]*)$/u)
  if (!match) return null
  return { query: match[2], start: caret - match[2].length - 1 }
}

/**
 * The description field: typing @ offers the objects' tags (arrows, Enter or
 * Tab to pick), and the chips under it insert one at the caret.
 */
export function TaggedDescription({
  id,
  value,
  onChange,
  onSubmit,
  tags,
  maxLength,
  placeholder,
  disabled,
}: Props) {
  const field = useRef<HTMLTextAreaElement>(null)
  const listId = useId()
  const [typed, setTyped] = useState<{ query: string; start: number } | null>(null)
  const [active, setActive] = useState(0)

  const suggestions = typed
    ? tags.filter((t) => t.toLowerCase().startsWith(typed.query.toLowerCase()))
    : []
  const open = suggestions.length > 0
  const known = new Set(tags.map((t) => t.toLowerCase()))
  const unknown = [...new Set(tagsIn(value).filter((t) => !known.has(t.toLowerCase())))]

  const track = (el: HTMLTextAreaElement) => {
    const next = typedTag(el.value, el.selectionStart)
    setTyped(next)
    if (!next) setActive(0)
  }

  /** Writes @tag at [from, to) with a space after, and puts the caret after it. */
  const write = (tag: string, from: number, to: number) => {
    const before = value.slice(0, from)
    const after = value.slice(to)
    const lead = before && !/\s$/.test(before) ? ' ' : ''
    const text = `${lead}@${tag}${after.startsWith(' ') ? '' : ' '}`
    const next = (before + text + after).slice(0, maxLength)
    onChange(next)
    setTyped(null)
    setActive(0)
    const caret = Math.min(next.length, before.length + text.length)
    requestAnimationFrame(() => {
      field.current?.focus()
      field.current?.setSelectionRange(caret, caret)
    })
  }

  const pick = (tag: string) => {
    if (!typed) return
    write(tag, typed.start, typed.start + 1 + typed.query.length)
  }

  const insert = (tag: string) => {
    const el = field.current
    const at = el ? el.selectionStart : value.length
    const end = el ? el.selectionEnd : value.length
    write(tag, at, end)
  }

  return (
    <div>
      <div className="relative">
        <textarea
          ref={field}
          id={id}
          value={value}
          maxLength={maxLength}
          rows={6}
          disabled={disabled}
          aria-autocomplete="list"
          aria-controls={open ? listId : undefined}
          aria-expanded={open}
          aria-activedescendant={open ? `${listId}-${active}` : undefined}
          onChange={(event) => {
            onChange(event.target.value)
            track(event.target)
          }}
          onSelect={(event) => track(event.currentTarget)}
          onBlur={() => setTimeout(() => setTyped(null), 150)}
          onKeyDown={(event) => {
            if (open) {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const step = event.key === 'ArrowDown' ? 1 : -1
                setActive((i) => (i + step + suggestions.length) % suggestions.length)
                return
              }
              if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault()
                pick(suggestions[Math.min(active, suggestions.length - 1)])
                return
              }
              if (event.key === 'Escape') {
                event.preventDefault()
                setTyped(null)
                return
              }
            }
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              onSubmit()
            }
          }}
          placeholder={placeholder}
          className="block min-h-48 w-full resize-y rounded-2xl border border-zinc-200 bg-white/70 px-4 py-3 text-[15px] leading-relaxed transition outline-none placeholder:text-zinc-400 focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60"
        />
        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-label="Objects"
            className="absolute inset-x-3 top-full z-20 mt-1 max-h-48 overflow-auto rounded-xl border border-zinc-200 bg-white p-1 shadow-xl dark:border-white/10 dark:bg-zinc-900"
          >
            {suggestions.map((tag, i) => (
              <li
                key={tag}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                // Before the textarea's blur: keep the caret where it was.
                onMouseDown={(event) => {
                  event.preventDefault()
                  pick(tag)
                }}
                onMouseEnter={() => setActive(i)}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm',
                  i === active && 'bg-purple-500/10 text-purple-700 dark:text-purple-200',
                )}
              >
                <AtSign className="size-3.5 text-purple-500" aria-hidden="true" />
                {tag}
              </li>
            ))}
          </ul>
        )}
      </div>
      {tags.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-zinc-500 dark:text-zinc-400">Tag an object:</span>
          {tags.map((tag) => (
            <button
              key={tag}
              type="button"
              disabled={disabled}
              onClick={() => insert(tag)}
              className="inline-flex items-center rounded-full bg-purple-500/10 px-2.5 py-0.5 text-xs font-medium text-purple-700 transition hover:bg-purple-500/20 dark:text-purple-200"
            >
              @{tag}
            </button>
          ))}
          <span className="text-xs text-zinc-500 dark:text-zinc-400">or type @</span>
        </div>
      )}
      {unknown.length > 0 && (
        <p className="mt-2 flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-300">
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          No object is tagged {unknown.map((t) => `@${t}`).join(', ')}: sent as written.
        </p>
      )}
    </div>
  )
}
