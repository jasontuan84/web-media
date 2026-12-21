import { PersonStanding, Smile } from 'lucide-react'
import { Segmented } from '@/components/ui/Segmented'
import { RefPicker, type WordChoice } from '../character/RefPicker'
import { customPick, pickExpression, pickPose, type Seat } from '../character/refs'
import { type Expression, expressionOrder, expressions } from '../character/spec'
import type { BodyGender } from '../remix/body'
import type { WorkflowNode } from './graph'
import { expressionOf, pickedFace, pickedPose, pickFor, SEATS, seatLabels } from './refNodes'

/** The expressions in words, for the picker's words tab. */
const WORDS: WordChoice[] = expressionOrder
  .filter((e) => e !== 'neutral')
  .map((e) => ({ id: e, label: expressions[e].label, hint: expressions[e].prompt }))

const inputClass =
  'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/20 dark:border-white/10 dark:bg-night-950'

/** Which sheets are shown, and why. */
function GenderNote({ gender }: { gender?: BodyGender }) {
  return (
    <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
      {gender
        ? `The ${gender} sheets, as the Character Create this node feeds. Change the gender there.`
        : 'Not wired into a Character Create yet: the female sheets are shown. Once wired, the sheets follow its gender.'}
    </p>
  )
}

function Words({
  node,
  set,
  what,
}: {
  node: WorkflowNode
  set: (change: Record<string, unknown>) => void
  what: 'pose' | 'expression'
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
        The {what} in words (optional)
      </span>
      <textarea
        value={String(node.params.words ?? '')}
        onChange={(event) => set({ words: event.target.value })}
        rows={4}
        maxLength={1200}
        placeholder={
          what === 'pose'
            ? 'Seated on a low stool, left knee raised, right hand on the knee…'
            : 'Eyebrows raised, a wide open-mouth smile showing the upper teeth…'
        }
        className={inputClass}
      />
      <span className="block text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        Sent with the image, as the sheets' {what}s have it: it helps the model copy the {what}{' '}
        exactly.
      </span>
    </label>
  )
}

/** A Pose node: a pick from the sheets or your own poses, or the image wired in. */
export function PoseSettings({
  node,
  set,
  wired,
  character,
}: {
  node: WorkflowNode
  set: (change: Record<string, unknown>) => void
  wired: boolean
  /** The gender of the Character Create it feeds. */
  character?: BodyGender
}) {
  const gender = character ?? 'female'
  if (wired) {
    const seat = node.params.seat as string
    return (
      <div className="space-y-5">
        <p className="rounded-xl bg-orange-500/10 px-3 py-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-200">
          The pose comes from the wired image. From a Clone Pose, its name and what it rests on come
          along with the picked image.
        </p>
        <Segmented
          label="Rests on"
          value={SEATS.includes(seat as Seat) ? seat : 'auto'}
          options={[
            { value: 'auto', label: 'Auto', hint: 'As Clone Pose read it, else standing' },
            ...SEATS.map((s) => ({ value: s, label: seatLabels[s] })),
          ]}
          onChange={(next) => set({ seat: next })}
          size="pill"
          columns={3}
        />
        <Words node={node} set={set} what="pose" />
      </div>
    )
  }
  return (
    <div className="space-y-5">
      <GenderNote gender={character} />
      <RefPicker
        kind="pose"
        gender={gender}
        value={(() => {
          const pick = pickedPose(node)
          return pick && pickFor('pose', pick, gender)
        })()}
        onPick={(s, n) => set({ pick: pickPose(gender, s, n) })}
        onCustom={(item) => set({ pick: customPick(item) })}
        onClear={() => set({ pick: undefined })}
        empty="No pose"
        emptyHint="Pick a pose from the sheets or your own"
        icon={<PersonStanding className="size-6" aria-hidden="true" />}
      />
      <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        Or wire an image into this node, such as the picked result of a Clone Pose.
      </p>
    </div>
  )
}

/** An Expression node: a face from the sheets or your own, words, or the image wired in. */
export function ExpressionSettings({
  node,
  set,
  wired,
  character,
}: {
  node: WorkflowNode
  set: (change: Record<string, unknown>) => void
  wired: boolean
  /** The gender of the Character Create it feeds. */
  character?: BodyGender
}) {
  const gender = character ?? 'female'
  if (wired)
    return (
      <div className="space-y-5">
        <p className="rounded-xl bg-teal-500/10 px-3 py-2 text-xs leading-relaxed text-zinc-700 dark:text-zinc-200">
          The expression comes from the wired image, such as the picked result of a Clone
          Expression. Seen from behind, it is not sent.
        </p>
        <Words node={node} set={set} what="expression" />
      </div>
    )
  const expression = expressionOf(node)
  return (
    <div className="space-y-5">
      <GenderNote gender={character} />
      <RefPicker
        kind="expression"
        gender={gender}
        value={(() => {
          const face = pickedFace(node)
          return face && pickFor('expression', face, gender)
        })()}
        onPick={(s, n) => set({ face: pickExpression(gender, s, n), expression: 'neutral' })}
        onCustom={(item) => {
          const { seat: _seat, ...pick } = customPick(item)
          set({ face: pick, expression: 'neutral' })
        }}
        onClear={() => set({ face: undefined, expression: 'neutral' })}
        words={WORDS}
        wordValue={expression === 'neutral' ? undefined : WORDS.find((w) => w.id === expression)}
        onWord={(id) => set({ face: undefined, expression: id as Expression })}
        empty="Neutral"
        emptyHint="Pick a face from the sheets, or one in words"
        icon={<Smile className="size-6" aria-hidden="true" />}
      />
      <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        Or wire an image into this node, such as the picked result of a Clone Expression.
      </p>
    </div>
  )
}
