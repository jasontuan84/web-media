import { TriangleAlert } from 'lucide-react'
import { Segmented } from '@/components/ui/Segmented'
import { ViewDial } from '../character/ViewDial'
import { CameraRig } from './CameraRig'
import { type CameraSettings, LENSES, type Lens, SHOT_SIZES, type ShotSize } from './camera'
import { type Conflict, cameraConflicts } from './conflicts'
import { describeShot, type Subject } from './shot'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">{label}</p>
      {children}
    </div>
  )
}

/**
 * The camera's settings, as the Image Workflow Camera node and the tools
 * that take a camera (Character Create, Prompt to Image) show them.
 */
export function CameraPanel({
  camera,
  onChange,
  disabled,
  subject,
  ownFraming,
  words,
  note,
  name,
  action,
  children,
}: {
  camera: CameraSettings
  onChange: (change: Partial<CameraSettings>) => void
  disabled?: boolean
  /** Who is pictured, when the tool knows; the shot is named for them. */
  subject?: Subject
  /** The tool frames on its own: no shot size here. */
  ownFraming?: string
  /** The words the prompt gets, shown on request. */
  words?: string
  /** Under the shot's name. */
  note?: string
  /** In place of the shot's own name. */
  name?: string
  /** Beside the name, such as a reset button. */
  action?: React.ReactNode
  /** Under the direction dial, such as a turnaround option. */
  children?: React.ReactNode
}) {
  const shot = describeShot(camera, subject)
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-5">
      <Field label="Shot direction">
        <div className="flex justify-center">
          <ViewDial
            angle={camera.direction}
            onChange={(direction) => onChange({ direction })}
            disabled={disabled}
          />
        </div>
        {children}
      </Field>
      <Field label="Height and aim">
        <CameraRig camera={camera} onChange={onChange} disabled={disabled} />
      </Field>
      <Segmented
        label="Lens"
        value={camera.lens}
        options={(Object.keys(LENSES) as Lens[]).map((lens) => ({
          value: lens,
          label: lens,
          hint: LENSES[lens],
        }))}
        onChange={(lens) => onChange({ lens })}
        size="pill"
        columns={4}
        disabled={disabled}
      />
      {ownFraming ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{ownFraming}</p>
      ) : (
        <Segmented
          label="Shot size"
          value={camera.shot}
          options={(Object.keys(SHOT_SIZES) as ShotSize[]).map((size) => ({
            value: size,
            label: SHOT_SIZES[size].label,
            hint: SHOT_SIZES[size].hint,
          }))}
          onChange={(size) => onChange({ shot: size })}
          size="pill"
          columns={4}
          disabled={disabled}
        />
      )}
      <div className="space-y-1.5 rounded-xl bg-purple-500/5 p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold">{name ?? shot.name}</p>
          {action}
        </div>
        {note && (
          <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">{note}</p>
        )}
        {words && (
          <details>
            <summary className="cursor-pointer text-xs font-medium text-zinc-600 dark:text-zinc-300">
              Words added to the prompt
            </summary>
            <p className="mt-1.5 font-mono text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300">
              {words}
            </p>
          </details>
        )}
      </div>
    </fieldset>
  )
}

/** Phrases of the user's text that pull against the camera, if any. */
export function CameraConflicts({
  text,
  camera,
  ownFraming,
  className,
}: {
  text: string
  camera: CameraSettings
  ownFraming?: boolean
  className?: string
}) {
  const conflicts: Conflict[] = cameraConflicts(text, camera, ownFraming)
  if (!conflicts.length) return null
  return (
    <div
      role="status"
      className={`rounded-xl border border-amber-300/60 bg-amber-100/40 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:bg-amber-300/10 dark:text-amber-200 ${className ?? ''}`}
    >
      <p className="flex items-center gap-1.5 font-semibold">
        <TriangleAlert className="size-3.5" aria-hidden="true" />
        The text pulls against the camera
      </p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5">
        {conflicts.map((c) => (
          <li key={c.phrase + c.reason}>
            “{c.phrase}”: {c.reason}. Take it out, or change the camera.
          </li>
        ))}
      </ul>
    </div>
  )
}
