import { useEffect, useSyncExternalStore } from 'react'
import { estimate } from '@/ai/fal/client'
import {
  buildInput,
  defaultOptions,
  type ModelId,
  modelOrder,
  models,
  type SizeId,
  sizes,
} from './options'

export type PriceSource = 'account' | 'public' | 'list' | 'tokens'

interface Table {
  key: string
  source: PriceSource
  prices: Partial<Record<`${ModelId}:${SizeId}`, number>>
}

let table: Table | null = null
let loadingKey: string | null = null
const listeners = new Set<() => void>()

// A token-billed model is priced from its token rates: the estimator prices tokens, not images.
const cells = modelOrder
  .filter((model) => !models[model].tokens)
  .flatMap((model) => (Object.keys(sizes) as SizeId[]).map((size) => ({ model, size })))

/** fal's list price, known in advance: shown until the account's prices arrive. */
export function listPrice(model: ModelId, size: SizeId): number {
  return models[model].price(sizes[size])
}

/**
 * Prices one image of every model and size at this account's prices, through
 * fal's free estimator: every model and size, in calls of at most 20.
 */
async function load(key: string) {
  if (loadingKey === key || table?.key === key) return
  loadingKey = key
  try {
    const prices: Table['prices'] = {}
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
        if (Number.isFinite(result.items[i])) prices[`${model}:${size}`] = result.items[i]
      })
    }
    table = { key, source: account ? 'account' : 'public', prices }
  } catch {
    // Keep the list prices; try again next time the tool opens.
  } finally {
    loadingKey = null
    for (const listener of listeners) listener()
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export interface Prices {
  /** USD for one image. */
  price: (model: ModelId, size: SizeId) => number
  /** Where a given price comes from. */
  sourceOf: (model: ModelId, size: SizeId) => PriceSource
}

export function usePrices(key: string | undefined): Prices {
  const current = useSyncExternalStore(subscribe, () => table)
  useEffect(() => {
    if (key) void load(key)
  }, [key])
  const prices = current && current.key === key ? current : null
  return {
    price: (model, size) => prices?.prices[`${model}:${size}`] ?? listPrice(model, size),
    sourceOf: (model, size) =>
      models[model].tokens
        ? 'tokens'
        : prices && prices.prices[`${model}:${size}`] !== undefined
          ? prices.source
          : 'list',
  }
}

export function formatPrice(usd: number): string {
  if (usd >= 0.1) return `$${usd.toFixed(2)}`
  // Three significant decimals for cents: $0.017, $0.0084.
  return `$${usd.toFixed(usd >= 0.01 ? 3 : 4)}`
}

export const sourceLabel: Record<PriceSource, string> = {
  account: 'Your fal price, from fal.ai’s estimator',
  public: 'fal.ai list price, from fal.ai’s estimator',
  list: 'fal.ai list price, may have changed',
  tokens: 'Estimate from fal.ai’s token prices: the actual cost depends on the thinking',
}
