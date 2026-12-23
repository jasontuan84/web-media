import { useId } from 'react'
import { cn } from '@/lib/cn'
import {
  type SizeId,
  type SizePreset,
  shapeNames,
  shapeOrder,
  sizeCell,
  sizeGrid,
  sizeResolutionOrder,
  sizeResolutions,
  sizes,
} from './options'

/** A frame drawn at the size's true aspect ratio, so the choice is visible at a glance. */
export function AspectFrame({
  size,
  box = 56,
  active,
  className,
  bare,
}: {
  size: SizePreset
  /** The longest side, in pixels. */
  box?: number
  active?: boolean
  className?: string
  /** No ratio written inside: the caller says it beside the frame. */
  bare?: boolean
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
      {!bare && width >= 28 && (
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

const choice = (checked: boolean, disabled?: boolean) =>
  cn(
    'flex cursor-pointer flex-col items-center rounded-xl border text-center transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
    checked
      ? 'border-glow border-2 shadow-lg shadow-purple-500/20'
      : 'border-zinc-200/80 bg-white/50 hover:border-purple-300 hover:bg-white dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-purple-400/40 dark:hover:bg-white/[0.06]',
    disabled && 'cursor-not-allowed opacity-60',
  )

const legend = 'mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400'

/**
 * Image size in two small choices: the shape, drawn at its real aspect
 * ratio, then the resolution, the same 1K, HD and 2K as the other AI image
 * tools, each with its pixels and price for the picked shape.
 */
export function SizePicker({ value, onChange, disabled, priceOf }: Props) {
  const name = useId()
  const { shape, resolution } = sizeCell(value)

  return (
    <div className="min-w-0 space-y-5">
      <fieldset disabled={disabled} className="min-w-0">
        <legend className={legend}>Shape</legend>
        <div className="grid grid-cols-5 gap-2">
          {shapeOrder.map((id) => {
            const checked = id === shape
            return (
              <label
                key={id}
                title={shapeNames[id]}
                className={cn(choice(checked, disabled), 'gap-1 px-1 pt-2 pb-1.5')}
              >
                <input
                  type="radio"
                  name={`${name}-shape`}
                  value={id}
                  checked={checked}
                  // The resolution stays: only the shape changes.
                  onChange={() => onChange(sizeGrid[id][resolution])}
                  className="sr-only"
                />
                <span className="grid h-8 place-items-center">
                  <AspectFrame
                    size={sizes[sizeGrid[id][resolution]]}
                    box={30}
                    active={checked}
                    bare
                  />
                </span>
                <span
                  className={cn('text-xs font-semibold tabular-nums', checked && 'text-gradient')}
                >
                  {id}
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <fieldset disabled={disabled} className="min-w-0">
        <legend className={legend}>Resolution</legend>
        <div className="grid grid-cols-3 gap-2">
          {sizeResolutionOrder.map((id) => {
            const size = sizes[sizeGrid[shape][id]]
            const checked = id === resolution
            return (
              <label
                key={id}
                title={`${size.label}, ${size.width}×${size.height}: ${sizeResolutions[id].hint}`}
                className={cn(choice(checked, disabled), 'justify-center gap-0.5 px-2 py-3')}
              >
                <input
                  type="radio"
                  name={`${name}-resolution`}
                  value={id}
                  checked={checked}
                  onChange={() => onChange(size.id)}
                  className="sr-only"
                />
                <span className={cn('text-base font-semibold', checked && 'text-gradient')}>
                  {sizeResolutions[id].label}
                </span>
                <span className="text-[11px] leading-tight text-zinc-500 tabular-nums dark:text-zinc-400">
                  {size.width}×{size.height}
                </span>
                {priceOf && (
                  <span
                    className={cn(
                      'mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                      checked
                        ? 'bg-purple-500/15 text-purple-700 dark:text-purple-200'
                        : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
                    )}
                  >
                    {priceOf(size.id)}
                  </span>
                )}
              </label>
            )
          })}
        </div>
      </fieldset>
    </div>
  )
}
