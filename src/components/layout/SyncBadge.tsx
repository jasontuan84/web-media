import { CloudAlert, CloudCheck, CloudUpload, LoaderCircle } from 'lucide-react'
import { Link } from 'react-router'
import { cn } from '@/lib/cn'
import { connect, syncNow, useSync } from '@/sync/engine'

const round =
  'glass grid size-9 place-items-center rounded-full transition hover:text-purple-700 dark:hover:text-purple-200'

/** Sync's state in the header; nothing while sync is off. Reconnect is one click here. */
export function SyncBadge() {
  const sync = useSync()
  if (sync.status === 'off' || sync.status === 'unconfigured') return null

  if (sync.status === 'reconnect')
    return (
      <button
        type="button"
        onClick={() => void connect()}
        title={`Sync paused for ${sync.email}: click to reconnect with Google`}
        className={cn(round, 'text-amber-600 dark:text-amber-300')}
      >
        <CloudAlert className="size-4" aria-hidden="true" />
        <span className="sr-only">Reconnect sync</span>
      </button>
    )

  // Auto sync off with changes waiting: one click sends them.
  const waiting = (sync.summary ?? []).reduce((n, row) => n + row.pending + row.local, 0)
  if (!sync.auto && sync.status === 'idle' && waiting > 0)
    return (
      <button
        type="button"
        onClick={() => void syncNow()}
        title={`Auto sync is off: ${waiting} change${waiting === 1 ? '' : 's'} waiting. Click to sync now`}
        className={cn(round, 'relative text-amber-600 dark:text-amber-300')}
      >
        <CloudUpload className="size-4" aria-hidden="true" />
        <span className="absolute -top-1 -right-1 grid h-4 min-w-4 place-items-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold text-white tabular-nums">
          {waiting > 99 ? '99+' : waiting}
        </span>
        <span className="sr-only">Sync now</span>
      </button>
    )

  const [Icon, title, tone] =
    sync.status === 'syncing'
      ? [LoaderCircle, 'Syncing with Google Drive…', 'text-purple-600 dark:text-purple-300']
      : sync.status === 'error'
        ? [CloudAlert, `Sync failed: ${sync.error}`, 'text-red-600 dark:text-red-300']
        : [
            CloudCheck,
            `${sync.auto ? 'Synced' : 'Auto sync off; synced'} with Google Drive as ${sync.email}`,
            'text-emerald-600 dark:text-emerald-300',
          ]

  return (
    <Link to="/settings#sync" title={title} className={cn(round, tone)}>
      <Icon
        className={cn('size-4', sync.status === 'syncing' && 'animate-spin')}
        aria-hidden="true"
      />
      <span className="sr-only">{title}</span>
    </Link>
  )
}
