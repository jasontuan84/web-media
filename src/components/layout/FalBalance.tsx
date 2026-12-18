import { Link } from 'react-router'
import { formatMoney, useFalBalance } from '@/ai/fal/balance'
import { useFalConnection } from '@/ai/fal/connection'
import { providers } from '@/ai/providers'
import { cn } from '@/lib/cn'

/** Below this many dollars the amount turns amber. */
const LOW = 1

/** fal.ai's logo and credit in the header, once fal is connected. */
export function FalBalance() {
  const connection = useFalConnection()
  const state = useFalBalance()
  if (!connection) return null

  const { name, Logo } = providers.fal
  const balance =
    state.status === 'ok'
      ? state.balance
      : state.status === 'loading' || state.status === 'error'
        ? state.last
        : undefined
  const low = !!balance && balance.amount < LOW
  const title =
    state.status === 'forbidden'
      ? `Connected to ${name}. This key cannot read the balance: see Settings.`
      : state.status === 'error'
        ? `${name} balance: ${state.message}`
        : low
          ? `${name} balance is low. Top up at fal.ai/dashboard/billing.`
          : `${name} balance`

  return (
    <Link
      to="/settings#ai"
      title={title}
      className="glass inline-flex h-8 items-center gap-1.5 rounded-full pr-3 pl-1 text-xs font-semibold tabular-nums transition hover:bg-purple-500/10"
    >
      <Logo className="size-6 rounded-full" />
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
          {name}
        </span>
      ) : (
        <span className="h-3 w-10 animate-pulse rounded bg-zinc-400/30" aria-hidden="true" />
      )}
      <span className="sr-only">: {name} balance, open AI settings</span>
    </Link>
  )
}
