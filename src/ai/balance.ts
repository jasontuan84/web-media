import { useEffect, useSyncExternalStore } from 'react'
import {
  getConnection,
  getConnections,
  type ServiceId,
  serviceIds,
  subscribeConnections,
} from './connections'
import { AiError } from './errors'
import { type Balance, getBalance as falBalance } from './fal/client'
import { getBalance as geminiBalance } from './gemini/client'
import { getBalance as localBalance } from './local/client'
import { getBalance as openrouterBalance } from './openrouter/client'

export type BalanceState =
  | { status: 'none' }
  | { status: 'loading'; last?: Balance }
  | { status: 'ok'; balance: Balance; at: number }
  /** The key works for models but may not read billing. */
  | { status: 'forbidden' }
  | { status: 'error'; message: string; last?: Balance }

type Balances = Record<ServiceId, BalanceState>

const readers: Record<ServiceId, (key: string, signal?: AbortSignal) => Promise<Balance>> = {
  fal: falBalance,
  openrouter: openrouterBalance,
  // Google reports none: the reader refuses, and the service shows without an amount.
  gemini: geminiBalance,
  // Nothing to bill on this computer: the reader refuses the same way.
  local: localBalance,
}

let state: Balances = {
  fal: { status: 'none' },
  openrouter: { status: 'none' },
  gemini: { status: 'none' },
  local: { status: 'none' },
}
const inflight: Partial<Record<ServiceId, AbortController>> = {}
const lastFetch: Record<ServiceId, number> = { fal: 0, openrouter: 0, gemini: 0, local: 0 }
/** The key each balance was read with: a changed key starts over. */
const keys: Partial<Record<ServiceId, string>> = {}
const listeners = new Set<() => void>()

function set(service: ServiceId, next: BalanceState) {
  state = { ...state, [service]: next }
  for (const listener of listeners) listener()
}

function lastKnown(service: ServiceId): Balance | undefined {
  const current = state[service]
  if (current.status === 'ok') return current.balance
  if (current.status === 'loading' || current.status === 'error') return current.last
  return undefined
}

/** Reads a service's balance again. Cheap and free; called after each run and on focus. */
export async function refreshBalance(service: ServiceId) {
  const connection = getConnection(service)
  inflight[service]?.abort()
  if (!connection) {
    keys[service] = undefined
    set(service, { status: 'none' })
    return
  }
  const controller = new AbortController()
  inflight[service] = controller
  lastFetch[service] = Date.now()
  keys[service] = connection.key
  set(service, { status: 'loading', last: lastKnown(service) })
  try {
    const balance = await readers[service](connection.key, controller.signal)
    set(service, { status: 'ok', balance, at: Date.now() })
  } catch (error) {
    if (controller.signal.aborted) return
    if (error instanceof AiError && error.status === 403) set(service, { status: 'forbidden' })
    else
      set(service, {
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
        last: lastKnown(service),
      })
  }
}

if (typeof window !== 'undefined') {
  // A new key, or none: start that service over.
  subscribeConnections(() => {
    const connections = getConnections()
    for (const service of serviceIds) {
      if (connections[service]?.key === keys[service]) continue
      set(service, { status: 'none' })
      void refreshBalance(service)
    }
  })
  // Coming back to the tab after topping up shows the new amount.
  window.addEventListener('focus', () => {
    for (const service of serviceIds)
      if (
        getConnection(service) &&
        state[service].status !== 'forbidden' &&
        Date.now() - lastFetch[service] > 30_000
      )
        void refreshBalance(service)
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** A service's balance, fetched the first time something shows it. */
export function useBalance(service: ServiceId): BalanceState {
  const current = useSyncExternalStore(subscribe, () => state)[service]
  useEffect(() => {
    if (state[service].status === 'none' && getConnection(service)) void refreshBalance(service)
  }, [service])
  return current
}

export function formatMoney({ amount, currency }: Balance): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}
