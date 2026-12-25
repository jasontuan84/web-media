import { useEffect, useSyncExternalStore } from 'react'
import type { ServiceId } from '@/ai/connections'
import { estimate } from '@/ai/fal/client'
import { FRESH, type FreeModel, useCatalog } from './catalog'
import {
  buildInput,
  defaultOptions,
  listPriceOn,
  type ModelId,
  modelOrder,
  models,
  runsOn,
  type SizeId,
  sizes,
} from './options'

export type PriceSource = 'account' | 'public' | 'list' | 'tokens' | 'openrouter'

/** Every source has the same words on a service that has one way of pricing. */
const same = (text: string): Record<PriceSource, string> => ({
  account: text,
  public: text,
  list: text,
  tokens: text,
  openrouter: text,
})

/** A model that costs less than its list price right now, or nothing. */
export type Deal = { kind: 'free' } | { kind: 'sale'; percent: number }

interface Table {
  key: string
  at: number
  source: PriceSource
  prices: Partial<Record<`${ModelId}:${SizeId}`, number>>
  deals: Partial<Record<ModelId, Deal>>
}

/** What `now` costs against `list`: a deal from 5% off, so rounding is none. */
export function dealOf(list: number, now: number): Deal | undefined {
  if (!(list > 0) || !Number.isFinite(now)) return undefined
  if (now <= 0) return { kind: 'free' }
  const percent = Math.round((1 - now / list) * 100)
  return percent >= 5 ? { kind: 'sale', percent } : undefined
}

export function dealLabel(deal: Deal): string {
  return deal.kind === 'free' ? 'Free now' : `${deal.percent}% off`
}

let table: Table | null = null
let loadingKey: string | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

// A token-billed model is priced from its token rates: the estimator prices tokens, not images.
const cells = modelOrder
  .filter((model) => runsOn('fal', model) && !models[model].tokens)
  .flatMap((model) => (Object.keys(sizes) as SizeId[]).map((size) => ({ model, size })))

/** fal's list price, known in advance: shown until the account's prices arrive. */
export function listPrice(model: ModelId, size: SizeId): number {
  return models[model].price(sizes[size])
}

/**
 * Prices one image of every model and size at this account's prices, through
 * fal's free estimator: every model and size, in calls of at most 20. The
 * estimator also says what fal takes off the list price: a promotion or free
 * runs show as a deal on the model.
 */
async function load(key: string, force = false) {
  if (loadingKey === key) return
  // Read again once it is older than the catalog allows: a promotion starts and ends.
  if (!force && table?.key === key && Date.now() - table.at < FRESH) return
  loadingKey = key
  try {
    const prices: Table['prices'] = {}
    const deals: Table['deals'] = {}
    let account = true
    for (let start = 0; start < cells.length; start += 20) {
      const chunk = cells.slice(start, start + 20)
      const result = await estimate(
        key,
        chunk.map(({ model, size }) => ({
          endpoint: models[model].endpoint,
          input: buildInput('price check', { ...defaultOptions, model, size }, 0),
        })),
      )
      account &&= result.account
      chunk.forEach(({ model, size }, i) => {
        if (!Number.isFinite(result.items[i])) return
        prices[`${model}:${size}`] = result.items[i]
        const deal = dealOf(result.list[i], result.items[i])
        if (deal) deals[model] ??= deal
      })
    }
    table = { key, at: Date.now(), source: account ? 'account' : 'public', prices, deals }
  } catch {
    // Keep the list prices; try again next time the tool opens.
  } finally {
    loadingKey = null
    emit()
  }
}

/** Reads fal.ai's prices for this account again, now. */
export function refreshPrices(key: string): Promise<void> {
  return load(key, true)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export interface Prices {
  /** USD for one image. */
  price: (model: ModelId, size: SizeId) => number
  /** USD for one image of a size outside the presets. */
  priceAt: (model: ModelId, size: { width: number; height: number }) => number
  /** Where a given price comes from. */
  sourceOf: (model: ModelId, size: SizeId) => PriceSource
  /** A promotion on the model right now. */
  dealOf: (model: ModelId) => Deal | undefined
  /** Image models OpenRouter runs for free right now that this app does not list. */
  freeElsewhere: FreeModel[]
}

let version = 0
const snapshot = () => version

/** The prices of one service's models, for the account behind `key`. */
export function usePrices(service: ServiceId | null, key: string | undefined): Prices {
  useSyncExternalStore(
    (listener) =>
      subscribe(() => {
        version++
        listener()
      }),
    snapshot,
  )
  const catalog = useCatalog(service, key)
  useEffect(() => {
    if (service === 'fal' && key) void load(key)
  }, [service, key])

  if (service === 'openrouter') {
    const listed = catalog.openrouter
    // Today's price: the known one, moved by as much as OpenRouter's list has moved.
    const rateOf = (model: ModelId) => {
      const info = models[model].openrouter
      const now = info ? listed?.rates[info.id] : undefined
      return info && now !== undefined ? (info.rate * now) / info.listed : undefined
    }
    const ours = modelOrder.flatMap((model) => models[model].openrouter?.id ?? [])
    const priceAt: Prices['priceAt'] = (model, size) =>
      listPriceOn('openrouter', model, size, rateOf(model))
    return {
      price: (model, size) => priceAt(model, sizes[size]),
      priceAt,
      sourceOf: (model) => (models[model].openrouter?.unit === 'token' ? 'tokens' : 'openrouter'),
      dealOf: (model) => {
        const info = models[model].openrouter
        const rate = rateOf(model)
        return info && rate !== undefined ? dealOf(info.rate, rate) : undefined
      },
      // The ones the app lists show as a deal on the model itself.
      freeElsewhere: (listed?.free ?? []).filter(
        (model) => !ours.includes(model.id.replace(/:free$/, '')),
      ),
    }
  }
  if (service === 'local') {
    // Nothing is billed for a model on this computer.
    return {
      price: () => 0,
      priceAt: () => 0,
      sourceOf: () => 'list',
      dealOf: () => undefined,
      freeElsewhere: [],
    }
  }
  if (service === 'gemini') {
    // Google has no estimator and no promotions to read: its list prices, by tokens.
    const priceAt: Prices['priceAt'] = (model, size) => listPriceOn('gemini', model, size)
    return {
      price: (model, size) => priceAt(model, sizes[size]),
      priceAt,
      sourceOf: () => 'tokens',
      dealOf: () => undefined,
      freeElsewhere: [],
    }
  }
  const prices = table && table.key === key ? table : null
  return {
    price: (model, size) => prices?.prices[`${model}:${size}`] ?? listPrice(model, size),
    priceAt: (model, size) => models[model].price(size),
    sourceOf: (model, size) =>
      models[model].tokens
        ? 'tokens'
        : prices && prices.prices[`${model}:${size}`] !== undefined
          ? prices.source
          : 'list',
    dealOf: (model) => prices?.deals[model],
    freeElsewhere: [],
  }
}

export function formatPrice(usd: number): string {
  if (usd === 0) return 'Free'
  if (usd >= 0.1) return `$${usd.toFixed(2)}`
  // Three significant decimals for cents: $0.017, $0.0084.
  return `$${usd.toFixed(usd >= 0.01 ? 3 : 4)}`
}

/** A run's estimated price as the run block shows it: nothing to estimate when it is free. */
export function approxPrice(usd: number): string {
  return usd === 0 ? 'Free' : `≈ ${formatPrice(usd)}`
}

/** The price tooltip of a run on the local service, the same in every tool. */
export const LOCAL_PRICE_NOTE =
  'Free: the model runs on this computer. A step that reads a photo into words goes to a connected cloud service and is billed there, a fraction of a cent.'

export const sourceLabel: Record<ServiceId, Record<PriceSource, string>> = {
  fal: {
    account: 'Your fal price, from fal.ai’s estimator',
    public: 'fal.ai list price, from fal.ai’s estimator',
    list: 'fal.ai list price, may have changed',
    tokens: 'Estimate from fal.ai’s token prices: the actual cost depends on the thinking',
    openrouter: 'fal.ai list price',
  },
  openrouter: {
    account: 'OpenRouter’s price',
    public: 'OpenRouter’s price',
    list: 'OpenRouter’s list price',
    tokens:
      'Estimate from OpenRouter’s token prices: the actual cost depends on the image and is reported after the run',
    openrouter: 'OpenRouter’s list price, read from openrouter.ai',
  },
  gemini: same(
    'Estimate from Google’s token prices (image, thinking and prompt): the actual cost is worked out from the tokens Google counts and shown after the run. Billed to your Gemini API project',
  ),
  local: same('Free: the model runs on this computer'),
}
