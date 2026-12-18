import { useEffect, useSyncExternalStore } from 'react'
import { type Balance, FalError, getBalance } from './client'
import { getConnection, subscribeConnection } from './connection'

export type BalanceState =
  | { status: 'none' }
  | { status: 'loading'; last?: Balance }
  | { status: 'ok'; balance: Balance; at: number }
  /** The key works for models but may not read billing. */
  | { status: 'forbidden' }
  | { status: 'error'; message: string; last?: Balance }

let state: BalanceState = { status: 'none' }
let inflight: AbortController | null = null
let lastFetch = 0
const listeners = new Set<() => void>()

function set(next: BalanceState) {
  state = next
  for (const listener of listeners) listener()
}

function lastKnown(): Balance | undefined {
  if (state.status === 'ok') return state.balance
  if (state.status === 'loading' || state.status === 'error') return state.last
  return undefined
}

/** Reads the balance again. Cheap and free; called after each run and on focus. */
export async function refreshBalance() {
  const connection = getConnection()
  inflight?.abort()
  if (!connection) {
    set({ status: 'none' })
    return
  }
  const controller = new AbortController()
  inflight = controller
  lastFetch = Date.now()
  set({ status: 'loading', last: lastKnown() })
  try {
    const balance = await getBalance(connection.key, controller.signal)
    set({ status: 'ok', balance, at: Date.now() })
  } catch (error) {
    if (controller.signal.aborted) return
    if (error instanceof FalError && error.status === 403) set({ status: 'forbidden' })
    else
      set({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
        last: lastKnown(),
      })
  }
}

if (typeof window !== 'undefined') {
  // A new key, or none: start over.
  subscribeConnection(() => {
    set({ status: 'none' })
    void refreshBalance()
  })
  // Coming back to the tab after topping up shows the new amount.
  window.addEventListener('focus', () => {
    if (getConnection() && state.status !== 'forbidden' && Date.now() - lastFetch > 30_000)
      void refreshBalance()
  })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The fal balance, fetched the first time something shows it. */
export function useFalBalance(): BalanceState {
  const current = useSyncExternalStore(subscribe, () => state)
  useEffect(() => {
    if (state.status === 'none' && getConnection()) void refreshBalance()
  }, [])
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
