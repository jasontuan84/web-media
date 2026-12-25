import type { ServiceId } from '@/ai/connections'
import { type CatalogView, touchCatalog, useCatalog } from './catalog'
import { type ModelId, modelOrder, models, modelsOn, RECOMMENDED_MODEL } from './options'

/**
 * Which models a service really runs for this user right now, so the picker
 * lists only those. Neither service says it in one place, so it is put
 * together from what each does tell:
 *
 * - fal.ai's public model list: an endpoint that is gone, retired or not active.
 * - OpenRouter's public image model list: a model that is gone or past its end date.
 * - OpenRouter's list for this key: a model the account's privacy settings or
 *   guardrails leave out.
 * - Google's list of the models a Gemini API key can call: a model that is not on it.
 * - The local service's own list: a model it was not started with.
 * - OpenRouter's refusals: providers do not serve every country, and
 *   OpenRouter only says so when a run is refused ("not available in your
 *   region"). The provider is remembered and its models leave the list.
 *
 * Any read that fails hides nothing.
 */

export type Reason = 'retired' | 'account' | 'region' | 'missing'

export const reasonText: Record<Reason, string> = {
  retired: 'no longer offered',
  account: 'left out by your OpenRouter privacy settings',
  region: 'not available in your region',
  missing: 'not served by your local service (see its --model option)',
}

const REGION_KEY = 'webmedia:openrouter-region'

type Hidden = Partial<Record<ModelId, Reason>>

function readBlocked(): string[] {
  try {
    const value = JSON.parse(localStorage.getItem(REGION_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []
  } catch {
    return []
  }
}

/** Saves when there is a storage to save to: there is none in a worker or a test. */
function writeBlocked() {
  try {
    if (blocked.length) localStorage.setItem(REGION_KEY, JSON.stringify(blocked))
    else localStorage.removeItem(REGION_KEY)
  } catch {
    // Kept for this visit only.
  }
}

/** Model makers OpenRouter refused for the region, e.g. "google". */
let blocked: string[] = readBlocked()

const authorOf = (id: string) => id.split('/')[0]

/** Whether an error is OpenRouter saying a provider does not serve this region. */
export function isRegionError(error: unknown): boolean {
  return error instanceof Error && /not available in your (region|country)/i.test(error.message)
}

/** Remembers that the maker of a model does not serve this region: its models leave the list. */
export function markRegionBlocked(model: ModelId) {
  const id = models[model].openrouter?.id
  if (!id || blocked.includes(authorOf(id))) return
  blocked = [...blocked, authorOf(id)]
  writeBlocked()
  touchCatalog()
}

/** Forgets the region refusals, to try again (another network, a VPN). */
export function clearRegionBlocks() {
  blocked = []
  writeBlocked()
  touchCatalog()
}

/** The models to leave out of a service's list, each with why. */
export function hiddenOn(service: ServiceId, view: Partial<CatalogView> = {}): Hidden {
  const hidden: Hidden = {}
  if (service === 'fal') {
    for (const model of view.fal?.retired ?? []) hidden[model] = 'retired'
    return hidden
  }
  if (service === 'local') {
    for (const model of modelsOn('local')) {
      const id = models[model].local?.id
      if (id && view.localIds && !view.localIds.includes(id)) hidden[model] = 'missing'
    }
    return hidden
  }
  if (service === 'gemini') {
    for (const model of modelsOn('gemini')) {
      const id = models[model].gemini?.id
      if (id && view.geminiIds && !view.geminiIds.includes(id)) hidden[model] = 'retired'
    }
    return hidden
  }
  for (const model of modelsOn('openrouter')) {
    const id = models[model].openrouter?.id
    if (!id) continue
    if (view.openrouter && !view.openrouter.ids.includes(id)) hidden[model] = 'retired'
    else if (view.accountIds && !view.accountIds.includes(id)) hidden[model] = 'account'
    if (blocked.includes(authorOf(id))) hidden[model] = 'region'
  }
  return hidden
}

/**
 * The models to list for a service, in the picker's order. With every model
 * hidden the whole list is given: an empty picker helps nobody.
 */
export function availableOn(service: ServiceId, hidden: Hidden): ModelId[] {
  const all = modelsOn(service)
  const left = all.filter((model) => !hidden[model])
  return left.length ? left : all
}

/** A model choice kept when the service lists it, else the recommended model, else the first listed. */
export function pickFrom(available: ModelId[], model: ModelId): ModelId {
  if (available.includes(model)) return model
  return available.includes(RECOMMENDED_MODEL) ? RECOMMENDED_MODEL : (available[0] ?? model)
}

export interface Availability {
  /** The models to list. */
  available: ModelId[]
  /** The ones left out, with why, in the picker's order. */
  hidden: { model: ModelId; reason: Reason }[]
}

/** What a service runs for this user, read when a tool opens and kept up to date. */
export function useAvailability(service: ServiceId | null, key: string | undefined): Availability {
  const view = useCatalog(service, key)
  const on = service ?? 'fal'
  const hiddenMap = hiddenOn(on, view)
  const available = availableOn(on, hiddenMap)
  return {
    available,
    hidden: modelOrder.flatMap((model) => {
      const reason = hiddenMap[model]
      return reason && !available.includes(model) ? [{ model, reason }] : []
    }),
  }
}
