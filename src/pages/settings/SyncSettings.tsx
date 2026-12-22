import { CircleAlert, Cloud, KeyRound, LoaderCircle, LogOut, RefreshCw } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import {
  connect,
  disconnect,
  type ScopeSummary,
  type SyncProgress,
  setAutoSync,
  syncNow,
  useSync,
} from '@/sync/engine'
import { allowedEmails } from '@/sync/google'
import { SyncMark } from '@/sync/SyncMark'

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short', dateStyle: 'medium' })

/** Sync with Google Drive: sign in, see how it went, sync now, sign out. */
export function SyncSettings() {
  const sync = useSync()
  const busy = sync.status === 'syncing'

  if (sync.status === 'unconfigured')
    return (
      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        Sync is not set up in this build: it needs a Google OAuth client id (VITE_GOOGLE_CLIENT_ID).
        Everything works on this device without it.
      </p>
    )

  return (
    <div className="space-y-4">
      <p className="text-sm text-zinc-600 dark:text-zinc-300">
        Sign in with Google to keep the same Gallery, workflows, characters, custom poses and
        expressions, workflow templates and Video Editor looks on every device. They go to a hidden
        folder of the app in your Google Drive; nothing else of your Drive is read. Without signing
        in, everything stays on this device.
      </p>
      <p className="flex items-start gap-2 rounded-2xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
        <KeyRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        The fal.ai key is never synced: type it on each device in AI Connect.
      </p>

      {sync.status === 'off' ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={() => void connect()}>
            <Cloud className="size-4" aria-hidden="true" />
            Sign in with Google
          </Button>
          {allowedEmails.length > 0 && (
            <span className="text-xs text-zinc-500 dark:text-zinc-400">
              Only allowed accounts can sync.
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-3 rounded-2xl bg-zinc-900/[0.03] p-4 dark:bg-white/[0.03]">
          <div className="flex flex-wrap items-center gap-2">
            <Cloud className="size-5 text-purple-500" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium">{sync.email}</span>
            {sync.status === 'reconnect' ? (
              <Button size="sm" variant="primary" onClick={() => void connect()}>
                <RefreshCw className="size-4" aria-hidden="true" />
                Reconnect
              </Button>
            ) : (
              <Button size="sm" disabled={busy} onClick={() => void syncNow()}>
                {busy ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="size-4" aria-hidden="true" />
                )}
                Sync now
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                if (
                  window.confirm(
                    'Stop syncing on this device? The data here and in Google Drive stays.',
                  )
                )
                  void disconnect()
              }}
            >
              <LogOut className="size-4" aria-hidden="true" />
              Sign out
            </Button>
          </div>
          <AutoSwitch on={sync.auto} />
          {busy && sync.progress ? (
            <Progress progress={sync.progress} />
          ) : (
            <p className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400" aria-live="polite">
              {sync.status === 'reconnect'
                ? 'Paused: Google sign-in lasts an hour. Reconnect to go on.'
                : busy
                  ? 'Syncing…'
                  : sync.lastSync
                    ? `Last synced ${timeFormat.format(sync.lastSync)}${
                        sync.last
                          ? ` · ${sync.last.down} in, ${sync.last.up} out, ${sync.last.files} files`
                          : ''
                      }${sync.last?.conflicts ? ` · ${sync.last.conflicts} kept as copies` : ''}`
                    : 'Not synced yet.'}
            </p>
          )}
          {sync.summary && (
            <Summary rows={sync.summary} progress={busy ? sync.progress : undefined} />
          )}
        </div>
      )}

      {sync.error && sync.status !== 'syncing' && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {sync.error}
        </p>
      )}
    </div>
  )
}

/** What the pass is doing now: which kind of data, which step, how many files. */
function Progress({ progress }: { progress: SyncProgress }) {
  const { label, step, done, total, index, of } = progress
  const counted = total !== undefined && total > 0
  // The bar moves through the scopes, and through the files within one.
  const share = (index - 1 + (counted ? (done ?? 0) / total : 0.5)) / of
  return (
    <div className="space-y-1.5" aria-live="polite">
      <p className="flex flex-wrap items-center gap-x-2 text-xs tabular-nums">
        <LoaderCircle className="size-3.5 animate-spin text-purple-500" aria-hidden="true" />
        <span className="font-medium">{label}</span>
        <span className="text-zinc-500 dark:text-zinc-400">
          {step}
          {counted ? ` ${(done ?? 0) + 1} of ${total}` : '…'}
        </span>
        <span className="ml-auto text-zinc-500 dark:text-zinc-400">
          {index}/{of}
        </span>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-zinc-900/10 dark:bg-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-violet-500 to-sky-500 transition-[width]"
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </div>
    </div>
  )
}

/** Each kind of data: how many records, where they stand, and what the last pass did. */
function Summary({ rows, progress }: { rows: ScopeSummary[]; progress?: SyncProgress }) {
  return (
    <table className="w-full text-left text-xs tabular-nums">
      <thead className="text-zinc-500 dark:text-zinc-400">
        <tr className="border-b border-zinc-200/70 dark:border-white/10">
          <th className="py-1.5 font-medium">Data</th>
          <th className="py-1.5 text-right font-medium">Items</th>
          <th className="py-1.5 text-right font-medium">
            <span className="inline-flex items-center gap-1">
              <SyncMark mark="synced" /> Synced
            </span>
          </th>
          <th className="py-1.5 text-right font-medium">
            <span className="inline-flex items-center gap-1">
              <SyncMark mark="pending" /> Waiting
            </span>
          </th>
          <th className="py-1.5 text-right font-medium">
            <span className="inline-flex items-center gap-1">
              <SyncMark mark="local" /> This device
            </span>
          </th>
          <th
            className="py-1.5 text-right font-medium"
            title="Last sync: records in and out, images moved"
          >
            Last sync
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const now = progress?.label === row.label
          return (
            <tr
              key={row.id}
              className={cn(
                'border-b border-zinc-200/40 last:border-0 dark:border-white/5',
                now && 'bg-purple-500/10',
              )}
            >
              <td className="py-1.5 pr-2">
                <span className="inline-flex items-center gap-1.5">
                  {now && (
                    <LoaderCircle
                      className="size-3 animate-spin text-purple-500"
                      aria-hidden="true"
                    />
                  )}
                  {row.label}
                </span>
              </td>
              <td className="py-1.5 text-right">{row.total}</td>
              <td className="py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                {row.synced || '–'}
              </td>
              <td className="py-1.5 text-right text-amber-600 dark:text-amber-400">
                {row.pending || '–'}
              </td>
              <td className="py-1.5 text-right text-zinc-500">{row.local || '–'}</td>
              <td className="py-1.5 text-right text-zinc-500">
                {row.down || row.up || row.files || row.conflicts
                  ? [
                      row.down ? `↓${row.down}` : '',
                      row.up ? `↑${row.up}` : '',
                      row.files ? `${row.files} img` : '',
                      row.conflicts ? `${row.conflicts} copies` : '',
                    ]
                      .filter(Boolean)
                      .join(' ')
                  : '–'}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** Auto sync on this device: off, nothing goes or comes until "Sync now". */
function AutoSwitch({ on }: { on: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm">
      <span className="min-w-0 flex-1">
        <span className="block font-medium">Auto sync</span>
        <span className="block text-xs text-zinc-500 dark:text-zinc-400">
          {on
            ? 'Syncs by itself: after you save, when you come back to the tab and every minute.'
            : 'Off on this device: changes wait here, marked, until you press Sync now.'}
        </span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={on}
        checked={on}
        onChange={(e) => setAutoSync(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative h-5 w-9 shrink-0 rounded-full bg-zinc-300 transition peer-checked:bg-purple-500 peer-focus-visible:ring-2 peer-focus-visible:ring-purple-400 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4 dark:bg-white/15"
      />
    </label>
  )
}
