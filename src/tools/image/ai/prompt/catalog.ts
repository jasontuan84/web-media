import { useEffect, useSyncExternalStore } from 'react'
import type { ServiceId } from '@/ai/connections'
import { listModels } from '@/ai/gemini/client'
import { listModels as listLocal } from '@/ai/local/client'
import { type ModelId, models, modelsOn } from './options'

/**
 * What the services say about their models right now: which are still
 * offered, what they cost, and which are free. One place reads it for the
 * whole app, so every tool shows the same and no tool waits for it.
 *
 * How it stays current without slowing anything down:
 * - Shown from localStorage at once; the network is never waited for.
 * - Read again in the background, when the browser is idle, once it is older
 *   than an hour: when a tool opens, and when the tab is looked at again.
 * - One request per service (OpenRouter's image model list; fal.ai's records
 *   of the endpoints the app uses; Google's list of the models a key can call),
 *   plus one for the key's own OpenRouter list.
 *   Requests in flight are shared, and there is no timer polling.
 * - A read that fails keeps what was known and is tried again next time.
 * - "Refresh" in the model list's info reads it all again on demand.
 */

/** Older than this, the catalog is read again in the background. */
export const FRESH = 60 * 60 * 1000
const STORAGE_KEY = 'webmedia:ai-catalog'
const OPENROUTER = 'https://openrouter.ai/api/v1'
const FAL = 'https://api.fal.ai/v1'

export interface FreeModel {
  id: string
  name: string
}

export interface OpenRouterCatalog {
  at: number
  /** The image models offered today. */
  ids: string[]
  /** The list's price of an output image, by model id, in the list's own unit. */
  rates: Record<string, number>
  /** Image models that cost nothing right now. */
  free: FreeModel[]
}

export interface FalCatalog {
  at: number
  /** The app's models fal.ai no longer runs. */
  retired: ModelId[]
}

interface Catalog {
  openrouter?: OpenRouterCatalog
  fal?: FalCatalog
}

function readStored(): Catalog {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Catalog | null) ?? {}
  } catch {
    return {}
  }
}

let catalog: Catalog = readStored()
/** The models a key's own OpenRouter list holds, for this visit. */
const accounts = new Map<string, { at: number; ids: string[] }>()
const inflight = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()
let version = 0

function emit() {
  version++
  for (const listener of listeners) listener()
}

function save(change: Catalog) {
  catalog = { ...catalog, ...change }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(catalog))
  } catch {
    // Kept for this visit only.
  }
  emit()
}

interface ListedModel {
  id?: string
  name?: string
  expiration_date?: string | null
  pricing?: Record<string, unknown>
}

/** OpenRouter's model list, read into what the app needs. Null when it holds nothing. */
export function parseOpenRouter(body: unknown, now = Date.now()): OpenRouterCatalog | null {
  const list = (body as { data?: ListedModel[] })?.data
  if (!Array.isArray(list) || !list.length) return null
  const result: OpenRouterCatalog = { at: now, ids: [], rates: {}, free: [] }
  for (const item of list) {
    if (typeof item.id !== 'string') continue
    // Past its end date: no longer run.
    if (item.expiration_date && Date.parse(item.expiration_date) <= now) continue
    result.ids.push(item.id)
    const rate = Number(item.pricing?.image_output)
    if (Number.isFinite(rate)) result.rates[item.id] = rate
    const prices = Object.values(item.pricing ?? {}).map(Number)
    if (item.id.endsWith(':free') || (prices.length > 0 && prices.every((p) => p === 0)))
      result.free.push({ id: item.id, name: item.name ?? item.id })
  }
  return result
}

interface FalModel {
  endpoint_id?: string
  metadata?: { status?: string }
  retires_at?: string | null
}

/** Whether fal.ai's record of an endpoint says it can be run today. */
export function falRuns(model: FalModel | undefined, now = Date.now()): boolean {
  if (!model) return false
  if (model.metadata?.status && model.metadata.status !== 'active') return false
  return !model.retires_at || Date.parse(model.retires_at) > now
}

async function falRecords(ids: string[]): Promise<FalModel[] | null> {
  const query = ids.map((id) => `endpoint_id=${encodeURIComponent(id)}`).join('&')
  const response = await fetch(`${FAL}/models?${query}`)
  // fal answers 404 when any endpoint asked for does not exist.
  if (response.status === 404) return null
  if (!response.ok) throw new Error(String(response.status))
  return ((await response.json()) as { models?: FalModel[] }).models ?? []
}

async function readFal() {
  const all = modelsOn('fal')
  const endpointsOf = (model: ModelId) => [models[model].endpoint, models[model].editEndpoint]
  const runs = (model: ModelId, records: FalModel[] | null) =>
    !!records &&
    endpointsOf(model).every((id) => falRuns(records.find((r) => r.endpoint_id === id)))
  // One request for every endpoint; only when one is gone, a request a model to find which.
  const together = await falRecords(all.flatMap(endpointsOf))
  const retired = together
    ? all.filter((model) => !runs(model, together))
    : (
        await Promise.all(
          all.map(async (model) =>
            runs(model, await falRecords(endpointsOf(model))) ? [] : [model],
          ),
        )
      ).flat()
  save({ fal: { at: Date.now(), retired } })
}

async function readOpenRouter() {
  const response = await fetch(`${OPENROUTER}/models?output_modalities=image`)
  if (!response.ok) throw new Error(String(response.status))
  const parsed = parseOpenRouter(await response.json())
  if (parsed) save({ openrouter: parsed })
}

async function readAccount(key: string) {
  const response = await fetch(`${OPENROUTER}/models/user?output_modalities=image`, {
    headers: { Authorization: `Bearer ${key}` },
  })
  if (!response.ok) throw new Error(String(response.status))
  const parsed = parseOpenRouter(await response.json())
  if (parsed) accounts.set(key, { at: parsed.at, ids: parsed.ids })
  emit()
}

/** The models a Gemini API key can call: the list is the key's own, so it is kept by key. */
async function readGemini(key: string) {
  const ids = await listModels(key)
  if (ids.length) accounts.set(`gemini:${key}`, { at: Date.now(), ids })
  emit()
}

/** What the local service at an address serves: kept by address, like a key's own list. */
async function readLocal(url: string) {
  const ids = await listLocal(url)
  accounts.set(`local:${url}`, { at: Date.now(), ids })
  emit()
}

/** One read at a time per source; a failure keeps what was known. */
function once(name: string, read: () => Promise<void>): Promise<void> {
  let running = inflight.get(name)
  if (!running) {
    emit()
    running = read()
      .catch(() => undefined)
      .finally(() => {
        inflight.delete(name)
        emit()
      })
    inflight.set(name, running)
  }
  return running
}

const stale = (at: number | undefined) => !at || Date.now() - at > FRESH

/** Reads a service's catalog again when it is old, or now with `force`. */
export function refreshCatalog(service: ServiceId, key?: string, force = false): Promise<unknown> {
  if (service === 'fal')
    return force || stale(catalog.fal?.at) ? once('fal', readFal) : Promise.resolve()
  if (service === 'gemini')
    return key && (force || stale(accounts.get(`gemini:${key}`)?.at))
      ? once(`gemini:${key}`, () => readGemini(key))
      : Promise.resolve()
  if (service === 'local')
    return key && (force || stale(accounts.get(`local:${key}`)?.at))
      ? once(`local:${key}`, () => readLocal(key))
      : Promise.resolve()
  return Promise.all([
    force || stale(catalog.openrouter?.at) ? once('openrouter', readOpenRouter) : undefined,
    key && (force || stale(accounts.get(key)?.at))
      ? once(`account:${key}`, () => readAccount(key))
      : undefined,
  ])
}

/** After the page has settled: the catalog never competes with a tool opening. */
function whenIdle(run: () => void) {
  if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout: 4000 })
  else setTimeout(run, 800)
}

/** The services on screen, with their keys: these are kept current. */
const watched = new Map<ServiceId, { key?: string; count: number }>()

if (typeof document !== 'undefined') {
  // Looked at again after a while: bring what is on screen up to date.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    for (const [service, { key }] of watched) whenIdle(() => void refreshCatalog(service, key))
  })
}

export interface CatalogView {
  openrouter?: OpenRouterCatalog
  fal?: FalCatalog
  /** The ids of the key's own OpenRouter list, when it has been read. */
  accountIds?: string[]
  /** The ids of the models the Gemini API key can call, when they have been read. */
  geminiIds?: string[]
  /** The ids of the models the local service serves, when it has answered. */
  localIds?: string[]
  /** When this service's catalog was last read (ms since epoch). */
  updatedAt?: number
  refreshing: boolean
}

export function catalogView(service: ServiceId, key?: string): CatalogView {
  const gemini = key ? accounts.get(`gemini:${key}`) : undefined
  const local = key ? accounts.get(`local:${key}`) : undefined
  // The key of each service's own list, for the two lines below.
  const own = service === 'gemini' ? gemini : service === 'local' ? local : undefined
  const ownName = `${service}:${key}`
  return {
    openrouter: catalog.openrouter,
    fal: catalog.fal,
    accountIds: key ? accounts.get(key)?.ids : undefined,
    geminiIds: gemini?.ids,
    localIds: local?.ids,
    updatedAt:
      service === 'fal'
        ? catalog.fal?.at
        : service === 'gemini' || service === 'local'
          ? own?.at
          : catalog.openrouter?.at,
    refreshing:
      service === 'fal'
        ? inflight.has('fal')
        : service === 'gemini' || service === 'local'
          ? !!key && inflight.has(ownName)
          : inflight.has('openrouter') || (!!key && inflight.has(`account:${key}`)),
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Lets other stores (region refusals) re-render what shows the catalog. */
export function touchCatalog() {
  emit()
}

/** The catalog of a service, kept current while something shows it. */
export function useCatalog(service: ServiceId | null, key: string | undefined): CatalogView {
  useSyncExternalStore(subscribe, () => version)
  useEffect(() => {
    if (!service) return
    const entry = watched.get(service)
    watched.set(service, { key, count: (entry?.count ?? 0) + 1 })
    whenIdle(() => void refreshCatalog(service, key))
    return () => {
      const current = watched.get(service)
      if (!current) return
      if (current.count <= 1) watched.delete(service)
      else watched.set(service, { ...current, count: current.count - 1 })
    }
  }, [service, key])
  return catalogView(service ?? 'fal', key)
}
