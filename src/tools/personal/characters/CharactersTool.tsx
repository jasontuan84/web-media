import {
  CircleAlert,
  Pencil,
  PersonStanding,
  Plus,
  Replace,
  Search,
  UserRound,
  WandSparkles,
  Workflow,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useSyncMark } from '@/sync/engine'
import { SyncMark } from '@/sync/SyncMark'
import { CharacterEditor } from './CharacterEditor'
import { CharacterPortrait } from './CharacterPortrait'
import {
  type Character,
  characterLine,
  deleteCharacter,
  newCharacter,
  saveCharacter,
  useCharacters,
} from './characters'

function confirmDelete(character: Character) {
  return window.confirm(
    `Delete ${character.name || 'this character'}? Projects that used them keep their photo.`,
  )
}

/** Where a character is picked: shown on the empty page and under the list. */
const usedIn = [
  { icon: PersonStanding, name: 'Character Create', where: 'the Character photo' },
  { icon: Replace, name: 'Photo Remix', where: 'the Person to swap in' },
  { icon: WandSparkles, name: 'Prompt to Image', where: 'a reference image' },
  { icon: Workflow, name: 'Image Workflow', where: 'an Image node or a Character Create node' },
]

/** The user's characters: a gallery, and the editor of one. */
export default function CharactersTool() {
  const { characters, error, loaded } = useCharacters()
  const [editing, setEditing] = useState<{ character: Character; isNew: boolean } | null>(null)
  const [query, setQuery] = useState('')

  const q = query.trim().toLowerCase()
  const shown = useMemo(
    () =>
      characters.filter(
        (c) => !q || `${c.name} ${c.notes} ${characterLine(c)}`.toLowerCase().includes(q),
      ),
    [characters, q],
  )

  if (editing)
    return (
      <CharacterEditor
        key={editing.character.id}
        initial={editing.character}
        isNew={editing.isNew}
        onSave={async (character) => {
          await saveCharacter(character)
          setEditing(null)
        }}
        onDelete={
          editing.isNew
            ? undefined
            : () => {
                if (!confirmDelete(editing.character)) return
                void deleteCharacter(editing.character.id)
                setEditing(null)
              }
        }
        onClose={() => setEditing(null)}
      />
    )

  const create = () => setEditing({ character: newCharacter(), isNew: true })

  return (
    <div className="space-y-5">
      {error && (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-200"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {loaded && !characters.length ? (
        <section className="glass flex flex-col items-center rounded-3xl px-6 py-12 text-center">
          <span className="grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-pink-500 to-violet-500 text-white shadow-xl shadow-pink-500/30">
            <UserRound className="size-7" aria-hidden="true" />
          </span>
          <h2 className="mt-5 text-xl font-semibold tracking-tight">Create your first character</h2>
          <p className="mt-2 max-w-lg text-zinc-600 dark:text-zinc-300">
            Add a photo of a person with their gender, age, height and a few notes, once. Then pick
            them in the AI image tools instead of filling the same inputs again: every picture keeps
            the same person.
          </p>
          <Button variant="primary" size="lg" onClick={create} className="mt-6">
            <Plus className="size-5" aria-hidden="true" />
            New character
          </Button>
          <ul className="mt-8 grid w-full max-w-3xl gap-3 text-left sm:grid-cols-2 lg:grid-cols-4">
            {usedIn.map(({ icon: Icon, name, where }) => (
              <li key={name} className="rounded-2xl bg-zinc-900/[0.03] p-3 dark:bg-white/[0.04]">
                <Icon className="size-5 text-purple-500" aria-hidden="true" />
                <p className="mt-1.5 text-sm font-semibold">{name}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">As {where}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="flex-1 text-lg font-semibold">
              Your characters{' '}
              <span className="text-sm font-normal text-zinc-500 tabular-nums">
                {characters.length}
              </span>
            </h2>
            {characters.length > 6 && (
              <label className="relative block w-full sm:w-60">
                <span className="sr-only">Search characters</span>
                <Search
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search"
                  className="glass h-10 w-full rounded-xl pr-3 pl-9 text-sm outline-none"
                />
              </label>
            )}
            <Button variant="primary" onClick={create}>
              <Plus className="size-4" aria-hidden="true" />
              New character
            </Button>
          </div>

          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setEditing({ character: c, isNew: false })}
                  className="group glass relative block w-full overflow-hidden rounded-2xl text-left transition hover:-translate-y-0.5 hover:shadow-xl hover:shadow-purple-500/20 focus-visible:ring-4 focus-visible:ring-purple-500/30 focus-visible:outline-none"
                >
                  <CharacterPortrait character={c} className="aspect-[4/5] w-full" />
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 pt-10 text-white">
                    <span className="block truncate font-semibold">{c.name}</span>
                    <span className="block text-xs text-white/80 tabular-nums">
                      {characterLine(c)}
                    </span>
                  </span>
                  <CharacterMark id={c.id} />
                  <span className="absolute top-2 right-2 grid size-8 place-items-center rounded-lg bg-black/55 text-white opacity-0 backdrop-blur transition group-hover:opacity-100 group-focus-visible:opacity-100">
                    <Pencil className="size-4" aria-hidden="true" />
                    <span className="sr-only">Edit {c.name}</span>
                  </span>
                </button>
              </li>
            ))}
            {!q && (
              <li>
                <button
                  type="button"
                  onClick={create}
                  className="flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-purple-300/70 text-sm font-semibold text-purple-700 transition hover:border-purple-400 hover:bg-purple-500/[0.06] dark:border-purple-400/30 dark:text-purple-200"
                >
                  <Plus className="size-6" aria-hidden="true" />
                  New character
                </button>
              </li>
            )}
          </ul>
          {q && !shown.length && (
            <p className="py-6 text-center text-zinc-500">No character matches your search.</p>
          )}

          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Pick a character with <span className="font-medium">From my characters</span> in{' '}
            {usedIn.map((u, i) => (
              <span key={u.name}>
                {i > 0 && (i === usedIn.length - 1 ? ' and ' : ', ')}
                {u.name} ({u.where})
              </span>
            ))}
            . Kept only in this browser.
          </p>
        </>
      )}
    </div>
  )
}

function CharacterMark({ id }: { id: string }) {
  const mark = useSyncMark('characters.characters', id)
  return <SyncMark mark={mark} onImage className="absolute top-2 left-2" />
}
