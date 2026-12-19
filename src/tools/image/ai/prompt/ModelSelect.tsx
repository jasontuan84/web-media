import { ChevronDown, Sparkles } from 'lucide-react'
import { useId } from 'react'
import { type ModelFamily, type ModelId, modelOrder, models, RECOMMENDED_MODEL } from './options'
import { formatPrice } from './prices'

interface Props {
  value: ModelId
  onChange: (model: ModelId) => void
  /** USD for one image of the current run with each model; undefined while unknown. */
  priceOf: (model: ModelId) => number | undefined
  disabled?: boolean
  /** Shown under the list, e.g. where the price comes from. */
  note?: string
}

const families: ModelFamily[] = ['Nano Banana', 'FLUX.2', 'Seedream']

/** The fal.ai model of an AI tool, with each model's price for this run. */
export function ModelSelect({ value, onChange, priceOf, disabled, note }: Props) {
  const id = useId()
  const current = models[value]
  const price = priceOf(value)
  const optionText = (model: ModelId) => {
    const p = priceOf(model)
    return [
      models[model].name,
      p === undefined ? undefined : formatPrice(p),
      model === RECOMMENDED_MODEL ? 'Recommended' : undefined,
    ]
      .filter(Boolean)
      .join(' · ')
  }

  return (
    <div>
      <label
        htmlFor={id}
        className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
      >
        Model
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value as ModelId)}
          className="h-11 w-full appearance-none rounded-xl border border-zinc-200 bg-white/70 pr-9 pl-3 text-sm font-medium outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/20"
        >
          {families.map((family) => (
            <optgroup key={family} label={family}>
              {modelOrder
                .filter((model) => models[model].family === family)
                .map((model) => (
                  <option key={model} value={model}>
                    {optionText(model)}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-zinc-500"
          aria-hidden="true"
        />
      </div>
      <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500 dark:text-zinc-400">
        {value === RECOMMENDED_MODEL && (
          <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/12 px-2 py-0.5 font-medium text-fuchsia-800 dark:text-fuchsia-200">
            <Sparkles className="size-3" aria-hidden="true" />
            Recommended
          </span>
        )}
        <span>{current.hint}</span>
        {price !== undefined && (
          <span className="tabular-nums">· {formatPrice(price)} / image</span>
        )}
      </p>
      {note && <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{note}</p>}
    </div>
  )
}
