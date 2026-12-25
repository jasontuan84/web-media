import { ChevronDown, Gift, Info, RefreshCw, Sparkles } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import type { ToolService } from '@/ai/connections'
import { providers } from '@/ai/providers'
import { InfoPopover } from '@/components/ui/InfoPopover'
import { cn } from '@/lib/cn'
import { clearRegionBlocks, pickFrom, reasonText, useAvailability } from './availability'
import { refreshCatalog, useCatalog } from './catalog'
import { type ModelFamily, type ModelId, models, RECOMMENDED_MODEL } from './options'
import { dealLabel, formatPrice, refreshPrices, usePrices } from './prices'

interface Props {
  value: ModelId
  onChange: (model: ModelId) => void
  /** USD for one image of the current run with each model; undefined while unknown. */
  priceOf: (model: ModelId) => number | undefined
  /** The service the tool runs on, and the switch between the connected ones. */
  run: ToolService
  disabled?: boolean
  /** About the price shown, e.g. what it assumes: kept in the info panel. */
  note?: string
}

const families: ModelFamily[] = ['Nano Banana', 'GPT Image', 'FLUX.2', 'Seedream']

function timeAgo(ms: number): string {
  const minutes = Math.round((Date.now() - ms) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} h ago` : new Date(ms).toLocaleDateString()
}

const heading =
  'text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400'

/**
 * The service and model of an AI tool, in three lines: the label with the
 * service switch (shown with more than one service connected) and an info button, the
 * list of the models that service runs for this user, each with its price,
 * and one line about the picked model. Offers, models left out and why, and
 * when it was all last read sit behind the info button.
 */
export function ModelSelect({ value, onChange, priceOf, run, disabled, note }: Props) {
  const id = useId()
  const service = run.service ?? 'fal'
  const provider = providers[service]
  const prices = usePrices(run.service, run.key)
  const catalog = useCatalog(run.service, run.key)
  // Only what the service runs for this user right now.
  const { available, hidden } = useAvailability(run.service, run.key)
  const shown = pickFrom(available, value)
  const current = models[shown]
  const [refreshing, setRefreshing] = useState(false)

  // A model the service does not list gives way to the recommended one.
  useEffect(() => {
    if (shown !== value) onChange(shown)
  }, [shown, value, onChange])

  const cost = (model: ModelId) => {
    const p = priceOf(model)
    return p === undefined || !Number.isFinite(p) ? undefined : p
  }
  const price = cost(shown)
  const deal = prices.dealOf(shown)
  const otherDeals = available.filter((model) => model !== shown && prices.dealOf(model))
  const offers = !!deal || otherDeals.length > 0 || prices.freeElsewhere.length > 0
  const optionText = (model: ModelId) => {
    const p = cost(model)
    const d = prices.dealOf(model)
    return [
      models[model].name,
      p === undefined ? undefined : formatPrice(p),
      d ? dealLabel(d) : undefined,
      model === RECOMMENDED_MODEL ? 'Recommended' : undefined,
    ]
      .filter(Boolean)
      .join(' · ')
  }

  async function refresh() {
    setRefreshing(true)
    try {
      await Promise.all([
        refreshCatalog(service, run.key, true),
        service === 'fal' && run.key ? refreshPrices(run.key) : undefined,
      ])
    } finally {
      setRefreshing(false)
    }
  }
  const busy = refreshing || catalog.refreshing

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <label
          htmlFor={id}
          className="mr-auto text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400"
        >
          Model
        </label>
        {run.choices.length > 1 && (
          <fieldset disabled={disabled} className="min-w-0">
            <legend className="sr-only">Run on</legend>
            <div className="flex rounded-lg bg-zinc-900/[0.05] p-0.5 dark:bg-white/[0.06]">
              {run.choices.map((choice) => {
                const { name, short, Logo } = providers[choice]
                const checked = choice === service
                // From three services on only the picked one is named: the others are their logo.
                const named = checked || run.choices.length < 3
                return (
                  <label
                    key={choice}
                    title={`Run on ${name}`}
                    className={cn(
                      'flex h-6 cursor-pointer items-center gap-1.5 rounded-md px-2 text-xs font-medium transition has-focus-visible:ring-2 has-focus-visible:ring-purple-500 has-disabled:cursor-not-allowed has-disabled:opacity-60',
                      checked
                        ? 'bg-white text-zinc-900 shadow-sm dark:bg-white/15 dark:text-white'
                        : 'text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200',
                    )}
                  >
                    <input
                      type="radio"
                      name={`${id}-service`}
                      className="sr-only"
                      checked={checked}
                      onChange={() => run.setService(choice)}
                    />
                    <Logo className="size-3.5 rounded-[4px]" />
                    <span className={cn(!named && 'sr-only')}>{short ?? name}</span>
                  </label>
                )
              })}
            </div>
          </fieldset>
        )}
        <InfoPopover
          label={`Offers and models on ${provider.name}`}
          title={`Models on ${provider.name}`}
          className="relative grid size-6 place-items-center"
          trigger={
            <>
              <Info className="size-4" aria-hidden="true" />
              {(offers || hidden.length > 0) && (
                <span
                  className={cn(
                    'absolute top-0 right-0 size-2 rounded-full ring-2 ring-white dark:ring-[#1b1233]',
                    offers ? 'bg-emerald-500' : 'bg-amber-500',
                  )}
                  aria-hidden="true"
                />
              )}
            </>
          }
        >
          {service === 'local' && (
            <div className="space-y-1">
              <p className={heading}>On this computer</p>
              <p>
                Free: the model runs on your own machine through the local service, and the images
                never leave it. One image is made at a time, a minute or more each; the first one
                after a pause also loads the model into memory.
              </p>
            </div>
          )}

          <div className={cn('space-y-1', service === 'local' && 'hidden')}>
            <p className={heading}>Free runs and offers</p>
            {offers ? (
              <ul className="space-y-1">
                {deal && (
                  <li>
                    <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                      {current.name}: {dealLabel(deal).toLowerCase()}
                    </span>
                  </li>
                )}
                {otherDeals.map((model) => {
                  const d = prices.dealOf(model)
                  return (
                    <li key={model}>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onChange(model)}
                        className="font-semibold text-emerald-700 underline decoration-dotted disabled:no-underline dark:text-emerald-300"
                      >
                        {models[model].name}: {d ? dealLabel(d).toLowerCase() : ''}
                      </button>
                    </li>
                  )
                })}
                {prices.freeElsewhere.length > 0 && (
                  <li>
                    Free on OpenRouter, not in this list yet:{' '}
                    {prices.freeElsewhere
                      .slice(0, 3)
                      .map((model) => model.name)
                      .join(', ')}
                    {prices.freeElsewhere.length > 3
                      ? ` and ${prices.freeElsewhere.length - 3} more`
                      : ''}
                    .{' '}
                    <a
                      href="https://openrouter.ai/models?output_modalities=image"
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-purple-600 underline dark:text-purple-300"
                    >
                      See them
                    </a>
                  </li>
                )}
              </ul>
            ) : (
              <p>None on {provider.name} right now. One that starts shows here and in the list.</p>
            )}
          </div>

          {hidden.length > 0 && (
            <div className="space-y-1">
              <p className={heading}>Not in the list</p>
              <ul className="space-y-0.5">
                {hidden.map(({ model, reason }) => (
                  <li key={model}>
                    {models[model].name}: {reasonText[reason]}
                  </li>
                ))}
              </ul>
              {hidden.some(({ reason }) => reason === 'region') && (
                <button
                  type="button"
                  onClick={clearRegionBlocks}
                  className="font-medium text-purple-600 underline decoration-dotted dark:text-purple-300"
                >
                  List them again to retry
                </button>
              )}
            </div>
          )}

          {service === 'gemini' && (
            <div className="space-y-1">
              <p className={heading}>On Google’s Gemini API</p>
              <p>
                Image models have no free tier: the key’s project needs billing set up. Billed by
                tokens, and each run shows its actual cost. Every image carries an invisible SynthID
                watermark.
              </p>
            </div>
          )}

          {note && (
            <div className="space-y-1">
              <p className={heading}>About the price</p>
              <p>{note}</p>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-zinc-200/70 pt-3 dark:border-white/10">
            <span>
              {catalog.updatedAt
                ? `Checked ${timeAgo(catalog.updatedAt)}`
                : busy
                  ? 'Checking…'
                  : 'Not checked yet'}
            </span>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 font-medium text-purple-600 disabled:opacity-60 dark:text-purple-300"
            >
              <RefreshCw className={cn('size-3.5', busy && 'animate-spin')} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </InfoPopover>
      </div>

      <div className="relative">
        <select
          id={id}
          value={shown}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value as ModelId)}
          className="h-11 w-full appearance-none rounded-xl border border-zinc-200 bg-white/70 pr-9 pl-3 text-sm font-medium outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/10 dark:bg-black/20"
        >
          {families.map((family) => {
            const members = available.filter((model) => models[model].family === family)
            return members.length ? (
              <optgroup key={family} label={family}>
                {members.map((model) => (
                  <option key={model} value={model}>
                    {optionText(model)}
                  </option>
                ))}
              </optgroup>
            ) : null
          })}
        </select>
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-zinc-500"
          aria-hidden="true"
        />
      </div>

      {/* One line: what stands out about the pick, then its hint. */}
      <p
        className="mt-1.5 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400"
        title={current.hint}
      >
        {deal ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-800 dark:text-emerald-200">
            <Gift className="size-3" aria-hidden="true" />
            {dealLabel(deal)}
          </span>
        ) : (
          shown === RECOMMENDED_MODEL && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-fuchsia-500/12 px-2 py-0.5 font-medium text-fuchsia-800 dark:text-fuchsia-200">
              <Sparkles className="size-3" aria-hidden="true" />
              Recommended
            </span>
          )
        )}
        <span className="min-w-0 truncate">{current.hint}</span>
        {price !== undefined && (
          <span className="ml-auto shrink-0 tabular-nums">
            {price === 0 ? 'Free' : `${formatPrice(price)} / image`}
          </span>
        )}
      </p>
    </div>
  )
}
