import { TriangleAlert } from 'lucide-react'
import { Segmented } from '@/components/ui/Segmented'
import { ViewDial } from '../character/ViewDial'
import {
  type CameraSettings,
  LENS_ORDER,
  LENSES,
  LEVEL_ORDER,
  LEVELS,
  PLACEMENT_ORDER,
  PLACEMENTS,
  SHOT_SIZES,
  type ShotSize,
} from './camera'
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

/** A row of named steps, with what the picked one means under it. */
function Steps<T extends string>({
  label,
  value,
  order,
  names,
  onChange,
  disabled,
}: {
  label: string
  value: T
  order: T[]
  names: Record<T, { label: string; hint: string }>
  onChange: (value: T) => void
  disabled?: boolean
}) {
  return (
    <div>
      <Segmented
        label={label}
        value={value}
        options={order.map((id) => ({ value: id, label: names[id].label }))}
        onChange={onChange}
        size="pill"
        columns={order.length as 3 | 4 | 5}
        disabled={disabled}
      />
      <p className="mt-1.5 text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
        {names[value].hint}
      </p>
    </div>
  )
}

/**
 * The camera's settings, as the Image Workflow Camera node and the tools
 * that take a camera (Character Create, Prompt to Image) show them: a
 * direction dial and a few named steps each for the height, the lens, the
 * subject's place in the frame and the shot size.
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
  /** The tool frames on its own: no shot size and no place in the frame here. */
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
    <fieldset disabled={disabled} className="min-w-0">
      {/*
       * One column in a narrow place, like the workflow's side panel. With
       * room (34rem), two: the direction dial on the left, the steps beside it.
       */}
      <div className="@container">
        <div className="grid gap-5 @[34rem]:grid-cols-[300px_minmax(0,1fr)] @[34rem]:gap-x-6">
          <div className="min-w-0">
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
          </div>
          <div className="min-w-0 space-y-4">
            <Steps
              label="Camera height"
              value={camera.level}
              order={LEVEL_ORDER}
              names={LEVELS}
              onChange={(level) => onChange({ level })}
              disabled={disabled}
            />
            <Steps
              label="Lens"
              value={camera.lens}
              order={LENS_ORDER}
              names={LENSES}
              onChange={(lens) => onChange({ lens })}
              disabled={disabled}
            />
            {ownFraming ? (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{ownFraming}</p>
            ) : (
              <>
                <Steps
                  label="Subject in the frame"
                  value={camera.place}
                  order={PLACEMENT_ORDER}
                  names={PLACEMENTS}
                  onChange={(place) => onChange({ place })}
                  disabled={disabled}
                />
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
              </>
            )}
            <div className="space-y-1.5 rounded-xl bg-purple-500/5 p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">{name ?? shot.name}</p>
                {action}
              </div>
              {note && (
                <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {note}
                </p>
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
          </div>
        </div>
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
