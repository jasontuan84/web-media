import { useId } from 'react'
import { cn } from '@/lib/cn'
import { type SizeId, type SizePreset, sizeGroups, sizes } from './options'

/** A frame drawn at the size's true aspect ratio, so the choice is visible at a glance. */
export function AspectFrame({
  size,
  box = 56,
  active,
  className,
}: {
  size: SizePreset
  /** The longest side, in pixels. */
  box?: number
  active?: boolean
  className?: string
}) {
  const landscape = size.width >= size.height
  const width = landscape ? box : (box * size.width) / size.height
  const height = landscape ? (box * size.height) / size.width : box
  return (
    <span
      aria-hidden="true"
      style={{ width, height }}
      className={cn(
        'relative grid place-items-center overflow-hidden rounded-md border transition-all',
        active
          ? 'border-purple-400/70 bg-gradient-to-br from-violet-500/70 via-fuchsia-500/60 to-indigo-500/70 shadow-lg shadow-purple-500/30'
          : 'border-zinc-300 bg-gradient-to-br from-zinc-200 to-zinc-100 dark:border-white/15 dark:from-white/10 dark:to-white/[0.03]',
        className,
      )}
    >
      {/* A little landscape inside the frame: sun and hills. */}
      <span
        className={cn(
          'absolute top-[18%] right-[18%] size-[18%] min-h-1 min-w-1 rounded-full',
          active ? 'bg-white/80' : 'bg-zinc-400/60 dark:bg-white/25',
        )}
      />
      <span
        className={cn(
          'absolute -bottom-[30%] -left-[10%] h-[60%] w-[75%] rounded-[50%]',
          active ? 'bg-white/35' : 'bg-zinc-400/35 dark:bg-white/10',
        )}
      />
      <span
        className={cn(
          'absolute -right-[15%] -bottom-[35%] h-[65%] w-[80%] rounded-[50%]',
          active ? 'bg-white/25' : 'bg-zinc-400/25 dark:bg-white/[0.07]',
        )}
      />
      {/* Too narrow for "9:16" in small frames: the shape says it already. */}
      {width >= 28 && (
        <span
          className={cn(
            'relative text-[10px] font-semibold tabular-nums',
            active ? 'text-white' : 'text-zinc-500 dark:text-zinc-400',
          )}
        >
          {size.ratio}
        </span>
      )}
    </span>
  )
}

interface Props {
  value: SizeId
  onChange: (size: SizeId) => void
  disabled?: boolean
  /** Price of one image at this size, already formatted ("$0.017"). */
  priceOf?: (size: SizeId) => string
}

/** Image size as cover thumbnails, grouped: Full HD first, then fal's presets. */
export function SizePicker({ value, onChange, disabled, priceOf }: Props) {
  const name = useId()

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-3">
      <legend className="mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
        Image size
      </legend>
      {sizeGroups.map((group) => (
        <div key={group.title}>
          <p className="mb-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            {group.title}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {group.ids.map((id) => {
              const size = sizes[id]
              const checked = id === value
              return (
                <label
                  key={id}
                  title={`${size.label}, ${size.width}×${size.height}: ${size.hint}`}
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-2 pt-3 pb-2.5 text-center transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                    checked
                      ? 'border-glow border-2 shadow-lg shadow-purple-500/20'
                      : 'border-zinc-200/80 bg-white/50 hover:border-purple-300 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-purple-400/40 dark:hover:bg-white/[0.06]',
                    disabled && 'cursor-not-allowed opacity-60',
                  )}
                >
                  <input
                    type="radio"
                    name={name}
                    value={id}
                    checked={checked}
                    onChange={() => onChange(id)}
                    className="sr-only"
                  />
                  <span className="grid h-14 place-items-center">
                    <AspectFrame
                      size={size}
                      box={group.title === 'Full HD' ? 56 : 48}
                      active={checked}
                    />
                  </span>
                  <span className="leading-tight">
                    <span className={cn('block text-sm font-semibold', checked && 'text-gradient')}>
                      {size.label}
                    </span>
                    <span className="block text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                      {size.width}×{size.height}
                    </span>
                    <span className="mt-0.5 block text-[10px] text-zinc-400 dark:text-zinc-500">
                      {size.hint}
                    </span>
                    {priceOf && (
                      <span
                        className={cn(
                          'mt-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                          checked
                            ? 'bg-purple-500/15 text-purple-700 dark:text-purple-200'
                            : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
                        )}
                      >
                        {priceOf(id)}
                      </span>
                    )}
                  </span>
                </label>
              )
            })}
          </div>
        </div>
      ))}
    </fieldset>
  )
}
