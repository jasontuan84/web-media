import { useSyncExternalStore } from 'react'
import { isLoopback } from './local/client'

/** The AI services WebMedia can connect to. */
export type ServiceId = 'fal' | 'openrouter' | 'gemini' | 'local'

export const serviceIds: ServiceId[] = ['fal', 'openrouter', 'gemini', 'local']

/**
 * An API key and when it passed the connection test. Kept in this browser's
 * localStorage only: WebMedia has no server. A key leaves the browser only in
 * requests to its own service (see fal/client.ts, openrouter/client.ts and
 * gemini/client.ts).
 *
 * The local service (a model on this computer, see local/client.ts) has no
 * key: its `key` is the address it listens on, e.g. "http://127.0.0.1:8765".
 */
export interface Connection {
  key: string
  /** When the key last passed the test (ms since epoch). */
  verifiedAt: number
}

export interface Connections {
  fal: Connection | null
  openrouter: Connection | null
  gemini: Connection | null
  local: Connection | null
  /** The service picked as the default in Settings; it counts only while connected. */
  preferred: ServiceId | null
  /** A tool's own pick, by tool: it holds until the default is changed in Settings. */
  picks: Partial<Record<string, ServiceId>>
}

const STORAGE_KEYS: Record<ServiceId, string> = {
  fal: 'webmedia:fal',
  openrouter: 'webmedia:openrouter',
  gemini: 'webmedia:gemini',
  local: 'webmedia:local',
}
const DEFAULT_KEY = 'webmedia:ai-default'
const PICKS_KEY = 'webmedia:ai-picks'
const listeners = new Set<() => void>()

export function isServiceId(value: unknown): value is ServiceId {
  return serviceIds.includes(value as ServiceId)
}

export function parseConnection(raw: string | null): Connection | null {
  if (!raw) return null
  try {
    const value = JSON.parse(raw) as Partial<Connection>
    if (typeof value.key !== 'string' || !value.key) return null
    if (typeof value.verifiedAt !== 'number') return null
    return { key: value.key, verifiedAt: value.verifiedAt }
  } catch {
    return null
  }
}

/** The local service's saved address, when it is this computer's: any other is not a connection. */
export function parseLocal(raw: string | null): Connection | null {
  const connection = parseConnection(raw)
  return connection && isLoopback(connection.key) ? connection : null
}

function parsePicks(raw: string | null): Connections['picks'] {
  try {
    const value = JSON.parse(raw ?? '{}') as Record<string, unknown>
    return Object.fromEntries(
      Object.entries(value).filter(([, v]) => isServiceId(v)),
    ) as Connections['picks']
  } catch {
    return {}
  }
}

function read(): Connections {
  try {
    const preferred = localStorage.getItem(DEFAULT_KEY)
    return {
      fal: parseConnection(localStorage.getItem(STORAGE_KEYS.fal)),
      openrouter: parseConnection(localStorage.getItem(STORAGE_KEYS.openrouter)),
      gemini: parseConnection(localStorage.getItem(STORAGE_KEYS.gemini)),
      local: parseLocal(localStorage.getItem(STORAGE_KEYS.local)),
      preferred: isServiceId(preferred) ? preferred : null,
      picks: parsePicks(localStorage.getItem(PICKS_KEY)),
    }
  } catch {
    return { fal: null, openrouter: null, gemini: null, local: null, preferred: null, picks: {} }
  }
}

let current = read()

function set(next: Connections) {
  current = next
  for (const listener of listeners) listener()
}

/**
 * The service new runs start on: the one picked in Settings while it is
 * connected, else whichever is connected (fal.ai first), else none.
 */
export function defaultServiceOf(state: Connections): ServiceId | null {
  if (state.preferred && state[state.preferred]) return state.preferred
  return serviceIds.find((id) => state[id]) ?? null
}

/** Saves a key that just passed the connection test. */
export function saveConnection(service: ServiceId, key: string) {
  const connection = { key, verifiedAt: Date.now() }
  localStorage.setItem(STORAGE_KEYS[service], JSON.stringify(connection))
  set({ ...current, [service]: connection })
}

/** Forgets a key. With none left, the AI tools are hidden again. */
export function clearConnection(service: ServiceId) {
  localStorage.removeItem(STORAGE_KEYS[service])
  set({ ...current, [service]: null })
}

/** Picks the service new runs start on. Every tool follows: their own picks are dropped. */
export function setDefaultService(service: ServiceId) {
  localStorage.setItem(DEFAULT_KEY, service)
  localStorage.removeItem(PICKS_KEY)
  set({ ...current, preferred: service, picks: {} })
}

/** Switches one tool to a service, whatever the default is. */
export function setToolService(tool: string, service: ServiceId) {
  const picks = { ...current.picks, [tool]: service }
  localStorage.setItem(PICKS_KEY, JSON.stringify(picks))
  set({ ...current, picks })
}

/** The service a tool runs on: its own pick while that is connected, else the default. */
export function toolServiceOf(state: Connections, tool: string): ServiceId | null {
  const pick = state.picks[tool]
  return pick && state[pick] ? pick : defaultServiceOf(state)
}

export function getConnections(): Connections {
  return current
}

export function getConnection(service: ServiceId): Connection | null {
  return current[service]
}

// Another tab connected, removed a key or changed the default: follow it here too.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event) => {
    const watched = [...Object.values(STORAGE_KEYS), DEFAULT_KEY, PICKS_KEY]
    if (event.key !== null && !watched.includes(event.key)) return
    set(read())
  })
}

/** Calls back whenever a key is saved, removed or changed, here or in another tab. */
export function subscribeConnections(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** Every saved connection and the default pick. Re-renders when any changes. */
export function useConnections(): Connections {
  return useSyncExternalStore(subscribeConnections, getConnections)
}

/** One service's saved, tested connection, or null. */
export function useConnection(service: ServiceId): Connection | null {
  return useConnections()[service]
}

/** Whether any AI service is connected: the AI tools show only then. */
export function useAiConnected(): boolean {
  const state = useConnections()
  return serviceIds.some((id) => state[id])
}

/** The service new runs start on, or null with none connected. */
export function useDefaultService(): ServiceId | null {
  return defaultServiceOf(useConnections())
}

export interface ToolService {
  /** The service this tool's runs go to, or null with none connected. */
  service: ServiceId | null
  /** That service's key. */
  key: string | undefined
  /** The connected services: a switch is worth showing with two. */
  choices: ServiceId[]
  setService: (service: ServiceId) => void
}

/** The service one tool runs on, and the switch to change it for that tool. */
export function useToolService(tool: string): ToolService {
  const state = useConnections()
  const service = toolServiceOf(state, tool)
  return {
    service,
    key: service ? state[service]?.key : undefined,
    choices: serviceIds.filter((id) => state[id]),
    setService: (next) => setToolService(tool, next),
  }
}

/** "••••••••3f9a": enough to recognise a key without showing it. */
export function maskKey(key: string): string {
  return `••••••••${key.slice(-4)}`
}
