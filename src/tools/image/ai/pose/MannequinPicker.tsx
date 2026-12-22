import { cn } from '@/lib/cn'
import { mannequinUrl } from './pipeline'
import { type Gender, genders } from './recipe'

/** Female or male: the two mannequins, side by side. */
export function MannequinPicker({
  value,
  onChange,
  captions,
}: {
  value: Gender
  onChange: (gender: Gender) => void
  /** Added after the label, e.g. the height: "Female · 175 cm". */
  captions?: Partial<Record<Gender, string>>
}) {
  return (
    <div role="radiogroup" aria-label="Mannequin" className="grid grid-cols-2 gap-2.5">
      {(Object.keys(genders) as Gender[]).map((gender) => {
        const on = gender === value
        return (
          // biome-ignore lint/a11y/useSemanticElements: a picture card, not a radio input.
          <button
            key={gender}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(gender)}
            className={cn(
              'overflow-hidden rounded-2xl border-2 text-left transition',
              on
                ? 'border-purple-500 ring-4 ring-purple-500/15'
                : 'border-transparent opacity-70 hover:opacity-100',
            )}
          >
            <img
              src={mannequinUrl[gender]}
              alt=""
              className="aspect-[4/5] w-full bg-zinc-400 object-cover object-top"
            />
            <span className="block bg-zinc-900/[0.03] px-3 py-1.5 text-sm font-medium dark:bg-white/[0.04]">
              {genders[gender].label}
              {captions?.[gender] && (
                <span className="font-normal text-zinc-500 tabular-nums dark:text-zinc-400">
                  {' '}
                  · {captions[gender]}
                </span>
              )}
            </span>
          </button>
        )
      })}
    </div>
  )
}
