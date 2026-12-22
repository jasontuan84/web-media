import { ArrowLeft, Check, CircleAlert, LoaderCircle, Trash2, UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { MAX_AGE, MAX_HEIGHT, MIN_HEIGHT } from '@/tools/image/ai/character/spec'
import { type BodyGender, MIN_AGE, typicalHeight } from '@/tools/image/ai/remix/body'
import { ImageSlot, useSlot } from '@/tools/image/ai/remix/ImageSlot'
import { type Character, characterProblem, MAX_NAME, MAX_NOTES } from './characters'

const inputClass =
  'h-11 w-full rounded-xl border border-zinc-200 bg-white/70 px-3.5 text-[15px] outline-none transition focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60'

/** A number field's text as a number; NaN while it is empty. */
const numberOf = (text: string) =>
  text.trim() === '' ? Number.NaN : Number(text.replace(',', '.'))

/**
 * One character, new or saved: the photo on the left, who they are on the
 * right. Nothing is stored until Save.
 */
export function CharacterEditor({
  initial,
  isNew,
  onSave,
  onDelete,
  onClose,
}: {
  initial: Character
  isNew: boolean
  onSave: (character: Character) => Promise<void>
  onDelete?: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(initial.name)
  const [gender, setGender] = useState<BodyGender>(initial.gender)
  const [ageText, setAgeText] = useState(String(initial.age))
  const [cmText, setCmText] = useState(String(initial.cm))
  const [notes, setNotes] = useState(initial.notes)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [tried, setTried] = useState(false)

  // The same slot as the tools' photo slots: prepared the same way, at the same size.
  const slot = useSlot()
  const { restore } = slot
  useEffect(() => {
    const p = initial.photo
    restore(
      p && { name: initial.name, blob: p.blob, dataUrl: '', width: p.width, height: p.height },
    )
  }, [initial, restore])
  const prepared = slot.state.status === 'ready' ? slot.state.prepared : undefined
  const photo = prepared && { blob: prepared.blob, width: prepared.width, height: prepared.height }

  const character: Character = {
    ...initial,
    name: name.trim(),
    gender,
    age: numberOf(ageText),
    cm: numberOf(cmText),
    notes: notes.trim(),
    ...(photo ? { photo } : { photo: undefined }),
  }
  const problem =
    slot.state.status === 'error'
      ? 'The photo could not be read: choose another one.'
      : characterProblem(character)
  const busy = slot.state.status === 'preparing'
  const dirty =
    name !== initial.name ||
    gender !== initial.gender ||
    ageText !== String(initial.age) ||
    cmText !== String(initial.cm) ||
    notes !== initial.notes ||
    photo?.blob !== initial.photo?.blob

  async function save() {
    setTried(true)
    if (problem || busy) return
    setSaving(true)
    setSaveError(null)
    try {
      await onSave(character)
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'The character could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  function close() {
    if (dirty && !window.confirm('Leave without saving the changes to this character?')) return
    onClose()
  }

  const age = numberOf(ageText)
  const typical =
    Number.isFinite(age) && age >= MIN_AGE && age <= MAX_AGE
      ? typicalHeight(age, gender)
      : undefined

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" onClick={close}>
          <ArrowLeft className="size-4" aria-hidden="true" />
          Characters
        </Button>
        <h2 className="min-w-0 flex-1 truncate text-xl font-bold tracking-tight">
          {isNew ? 'New character' : initial.name || 'Character'}
        </h2>
        {onDelete && (
          <Button variant="ghost" onClick={onDelete} className="text-rose-600 dark:text-rose-300">
            <Trash2 className="size-4" aria-hidden="true" />
            Delete
          </Button>
        )}
        <Button variant="primary" onClick={save} disabled={saving || busy}>
          {saving ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="size-4" aria-hidden="true" />
          )}
          {isNew ? 'Create character' : 'Save changes'}
        </Button>
      </div>
      {(tried && problem) || saveError ? (
        <p
          role="alert"
          className="flex items-center gap-2 rounded-xl bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-200"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
          {saveError ?? problem}
        </p>
      ) : null}

      <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <section aria-label="Photo" className="glass rounded-3xl p-4 sm:p-5">
          <ImageSlot
            slot={slot}
            variant="template"
            label="Character photo"
            takes="The face, hair and look"
            empty="One clear photo of the person: the face, hair and look come from it"
            icon={<UserRound className="size-7" aria-hidden="true" />}
            disabled={saving}
          />
          <p className="mt-3 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Works best: one person only, the face sharp and well lit, looking at the camera, no
            sunglasses. A waist-up or full-body photo also gives the hair and build. It is sent as
            the character photo of Character Create, the person of Photo Remix, or the image of an
            Image Workflow node.
          </p>
        </section>

        <section aria-label="Details" className="glass space-y-4 rounded-3xl p-4 sm:p-5">
          <label className="block space-y-1.5">
            <span className="text-sm font-medium">Name</span>
            <input
              value={name}
              maxLength={MAX_NAME}
              onChange={(event) => setName(event.target.value)}
              placeholder="Mai, Captain Reyes, Me…"
              className={inputClass}
              // biome-ignore lint/a11y/noAutofocus: the first thing to fill in a new character.
              autoFocus={isNew}
            />
          </label>
          <Segmented<BodyGender>
            label="Gender"
            value={gender}
            options={[
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
            ]}
            onChange={setGender}
            columns={2}
          />
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Age</span>
              <input
                type="number"
                inputMode="numeric"
                min={MIN_AGE}
                max={MAX_AGE}
                value={ageText}
                onChange={(event) => setAgeText(event.target.value)}
                className={cn(inputClass, 'tabular-nums')}
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-sm font-medium">Height (cm)</span>
              <input
                type="number"
                inputMode="numeric"
                min={MIN_HEIGHT}
                max={MAX_HEIGHT}
                value={cmText}
                onChange={(event) => setCmText(event.target.value)}
                className={cn(inputClass, 'tabular-nums')}
              />
            </label>
          </div>
          {typical && (
            <p className="-mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              Usual at this age: {Math.round(typical.mean - typical.sd)} to{' '}
              {Math.round(typical.mean + typical.sd)} cm. Character Create draws the body to this
              height.
            </p>
          )}
          <label className="block space-y-1.5">
            <span className="flex items-baseline justify-between text-sm font-medium">
              Notes
              <span className="text-xs font-normal text-zinc-500 tabular-nums dark:text-zinc-400">
                {notes.length}/{MAX_NOTES}
              </span>
            </span>
            <textarea
              value={notes}
              maxLength={MAX_NOTES}
              rows={5}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="What the photo does not show: a mole under the left eye, always silver hoop earrings, a calm, warm look…"
              className="block w-full resize-y rounded-xl border border-zinc-200 bg-white/70 px-3.5 py-2.5 text-[15px] leading-relaxed transition outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 dark:border-white/10 dark:bg-black/20 dark:focus:border-purple-400/60"
            />
            <span className="block text-xs text-zinc-500 dark:text-zinc-400">
              Added to the description in Character Create when you pick this character.
            </span>
          </label>
        </section>
      </div>
    </div>
  )
}
