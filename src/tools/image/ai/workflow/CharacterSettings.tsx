import { ContactRound } from 'lucide-react'
import { useState } from 'react'
import { Segmented } from '@/components/ui/Segmented'
import { CharacterPicker } from '@/tools/personal/characters/CharacterPicker'
import { withNotes } from '@/tools/personal/characters/characters'
import {
  type Framing,
  framingOrder,
  framings,
  MAX_AGE,
  MAX_DESCRIPTION,
  MAX_HEIGHT,
  MIN_HEIGHT,
} from '../character/spec'
import { heightForGender, MIN_AGE } from '../remix/body'
import type { WorkflowNode } from './graph'
import { characterSpecOf } from './run'

const inputClass =
  'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/20 dark:border-white/10 dark:bg-night-950'

/** A Character Create node's settings, as Character Create has them. */
export function CharacterSettings({
  node,
  set,
}: {
  node: WorkflowNode
  set: (change: Record<string, unknown>) => void
}) {
  const spec = characterSpecOf(node)
  const { gender, turnaround } = spec
  const [picking, setPicking] = useState(false)

  const number = (key: 'cm' | 'age', min: number, max: number, label: string) => (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">{label}</span>
      <input
        type="number"
        min={min}
        max={max}
        value={Number.isFinite(node.params[key]) ? (node.params[key] as number) : ''}
        onChange={(event) =>
          set({ [key]: event.target.value === '' ? Number.NaN : Number(event.target.value) })
        }
        className={inputClass}
      />
    </label>
  )

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 px-3 text-sm font-medium hover:bg-purple-500/10 dark:border-white/10"
      >
        <ContactRound className="size-3.5" aria-hidden="true" />
        Fill from a character
      </button>
      {picking && (
        <CharacterPicker
          fills="Sets the gender, age and height, and adds the notes to the description. Wire an Image node with the same character for the face."
          onClose={() => setPicking(false)}
          onPick={(c) =>
            set({
              gender: c.gender,
              cm: c.cm,
              age: c.age,
              description: withNotes(
                String(node.params.description ?? ''),
                c.notes,
                MAX_DESCRIPTION,
              ),
            })
          }
        />
      )}
      <Segmented
        label="Gender"
        value={gender}
        options={[
          { value: 'female', label: 'Female' },
          { value: 'male', label: 'Male' },
        ]}
        onChange={(next) =>
          // A height still at the old gender's default moves to the new one's.
          set({
            gender: next,
            ...(Number.isFinite(spec.cm) ? { cm: heightForGender(spec.cm, gender, next) } : {}),
          })
        }
        size="pill"
        columns={2}
      />
      <div className="grid grid-cols-2 gap-3">
        {number('cm', MIN_HEIGHT, MAX_HEIGHT, 'Height (cm)')}
        {number('age', MIN_AGE, MAX_AGE, 'Age')}
      </div>
      <Segmented
        label="Framing"
        value={spec.framing}
        options={framingOrder.map((f: Framing) => ({ value: f, label: framings[f].label }))}
        onChange={(framing) => set({ framing })}
        size="pill"
        columns={3}
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={turnaround}
          onChange={(event) => set({ turnaround: event.target.checked })}
          className="size-4 accent-purple-600"
        />
        Turnaround sheet: front, side and back side by side
      </label>
      <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        The shot direction, height and lens come from a Camera node wired into the Generate. Without
        one, the person faces the camera, shot as on a reference sheet. The pose and expression come
        from Pose and Expression nodes wired into this one: a pick from the sheets, or the result of
        a Clone Pose or Clone Expression. Without them the person stands relaxed, with a neutral
        face.
      </p>
      <label className="block space-y-1.5">
        <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Description</span>
        <textarea
          value={String(node.params.description ?? '')}
          onChange={(event) => set({ description: event.target.value })}
          rows={5}
          maxLength={MAX_DESCRIPTION}
          placeholder="Hair, look, clothes, setting… A wired details Text is added after this."
          className={inputClass}
        />
      </label>
    </div>
  )
}
