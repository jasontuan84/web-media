import { Link } from 'react-router'
import { type BalanceState, formatMoney, useBalance } from '@/ai/balance'
import { defaultServiceOf, type ServiceId, serviceIds, useConnections } from '@/ai/connections'
import { providers } from '@/ai/providers'
import { cn } from '@/lib/cn'

/** Below this many dollars the amount turns amber. */
const LOW = 1

function shown(state: BalanceState) {
  return state.status === 'ok'
    ? state.balance
    : state.status === 'loading' || state.status === 'error'
      ? state.last
      : undefined
}

/** What one service's part of the pill says, for the tooltip and screen readers. */
function describe(service: ServiceId, state: BalanceState, isDefault: boolean): string {
  const { name, billingLabel } = providers[service]
  const balance = shown(state)
  const tail = isDefault ? ' (default)' : ''
  if (providers[service].local) return `${name}${tail}: connected. Runs on this computer, free`
  if (providers[service].noBalance)
    return `${name}${tail}: connected. Google shows the balance only at ${billingLabel}`
  if (state.status === 'forbidden') return `${name}${tail}: this key cannot read the balance`
  if (state.status === 'error') return `${name}${tail}: ${state.message}`
  if (!balance) return `${name}${tail}`
  return balance.amount < LOW
    ? `${name}${tail}: ${formatMoney(balance)}, low. Top up at ${billingLabel}`
    : `${name}${tail}: ${formatMoney(balance)}`
}

function Part({
  service,
  state,
  isDefault,
  only,
}: {
  service: ServiceId
  state: BalanceState
  isDefault: boolean
  only: boolean
}) {
  const { name, Logo } = providers[service]
  const balance = shown(state)
  const low = !!balance && balance.amount < LOW
  return (
    <span className="inline-flex items-center gap-1.5">
      <Logo
        className={cn(
          'size-6 rounded-full',
          // With several services, a ring marks the default one.
          !only && isDefault && 'ring-2 ring-purple-500 ring-offset-1 ring-offset-transparent',
        )}
      />
      {balance ? (
        <span
          className={cn(
            low ? 'text-amber-700 dark:text-amber-300' : 'text-zinc-700 dark:text-zinc-200',
            state.status === 'loading' && 'animate-pulse',
          )}
        >
          {formatMoney(balance)}
        </span>
      ) : state.status === 'forbidden' || state.status === 'error' ? (
        <span className="flex items-center gap-1.5 text-zinc-700 dark:text-zinc-200">
          <span
            className={cn(
              'size-1.5 rounded-full',
              state.status === 'error' ? 'bg-amber-500' : 'bg-emerald-500',
            )}
            aria-hidden="true"
          />
          {/* The name only when alone: two names do not fit the header. */}
          {only && name}
        </span>
      ) : (
        <span className="h-3 w-10 animate-pulse rounded bg-zinc-400/30" aria-hidden="true" />
      )}
    </span>
  )
}

/** The logo and credit of every connected AI service, in one pill in the header. */
export function AiBalance() {
  const connections = useConnections()
  const states: Record<ServiceId, BalanceState> = {
    fal: useBalance('fal'),
    openrouter: useBalance('openrouter'),
    gemini: useBalance('gemini'),
    local: useBalance('local'),
  }
  const connected = serviceIds.filter((id) => connections[id])
  if (!connected.length) return null
  const defaultService = defaultServiceOf(connections)
  const title = connected.map((id) => describe(id, states[id], id === defaultService)).join('\n')

  return (
    <Link
      to="/settings#ai"
      title={title}
      className="glass inline-flex h-8 items-center gap-2 rounded-full pr-3 pl-1 text-xs font-semibold tabular-nums transition hover:bg-purple-500/10"
    >
      {connected.map((id, i) => (
        <span
          key={id}
          // On phones only the default service shows: two do not fit beside the other buttons.
          className={cn('inline-flex items-center gap-2', id !== defaultService && 'max-sm:hidden')}
        >
          {i > 0 && <span className="h-3.5 w-px bg-zinc-400/40 max-sm:hidden" aria-hidden="true" />}
          <Part
            service={id}
            state={states[id]}
            isDefault={id === defaultService}
            only={connected.length === 1}
          />
        </span>
      ))}
      <span className="sr-only">. {title}. Open AI settings</span>
    </Link>
  )
}
