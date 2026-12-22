import { LoaderCircle, Plus } from 'lucide-react'
import { Link } from 'react-router'
import { Modal } from '@/components/ui/Modal'
import { CharacterPortrait } from './CharacterPortrait'
import { type Character, characterLine, useCharacters } from './characters'

/** Picks one of the user's characters; shown only while open. */
export function CharacterPicker({
  onClose,
  onPick,
  /** What picking fills in this tool, under the title. */
  fills,
}: {
  onClose: () => void
  onPick: (character: Character) => void
  fills?: string
}) {
  const { characters, loaded } = useCharacters()
  const usable = characters.filter((c) => c.photo)

  return (
    <Modal
      title="My characters"
      subtitle={fills}
      onClose={onClose}
      className="w-[min(760px,94vw)]"
      footer={
        <Link
          to="/tools/characters"
          className="inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-medium text-purple-700 hover:bg-purple-500/10 dark:text-purple-200"
        >
          <Plus className="size-4" aria-hidden="true" />
          New or edit characters
        </Link>
      }
    >
      {!loaded ? (
        <p className="flex items-center gap-2 text-sm text-zinc-500">
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          Reading your characters…
        </p>
      ) : !usable.length ? (
        <p className="py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
          No characters yet. Create one in Personalization: a photo with their gender, age, height
          and notes, kept once and picked here.
        </p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
          {usable.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(c)
                  onClose()
                }}
                className="group block w-full overflow-hidden rounded-2xl border border-zinc-200 text-left transition hover:border-purple-400 focus-visible:ring-2 focus-visible:ring-purple-500 focus-visible:outline-none dark:border-white/10"
              >
                <CharacterPortrait character={c} className="aspect-[4/5] w-full" />
                <span className="block px-2.5 py-2">
                  <span className="block truncate text-sm font-semibold">{c.name}</span>
                  <span className="block truncate text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
                    {characterLine(c)}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}
