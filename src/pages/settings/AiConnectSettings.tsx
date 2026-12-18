import {
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { formatMoney, refreshBalance, useFalBalance } from '@/ai/fal/balance'
import { FalError, verifyKey } from '@/ai/fal/client'
import { clearConnection, maskKey, saveConnection, useFalConnection } from '@/ai/fal/connection'
import { providers } from '@/ai/providers'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { aiTools } from '@/tools/registry'

type Check =
  { state: 'idle' } | { state: 'testing' } | { state: 'ok' } | { state: 'error'; message: string }

function timeAgo(ms: number): string {
  const seconds = Math.round((Date.now() - ms) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours} h ago`
  return new Date(ms).toLocaleDateString()
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'The test failed.'
}

export function AiConnectSettings() {
  const connection = useFalConnection()
  const balance = useFalBalance()
  const [editing, setEditing] = useState(!connection)
  const [draft, setDraft] = useState('')
  const [visible, setVisible] = useState(false)
  const [check, setCheck] = useState<Check>({ state: 'idle' })
  const abort = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => () => abort.current?.abort(), [])

  // Removed in another tab: show the form again.
  useEffect(() => {
    if (!connection) setEditing(true)
  }, [connection])

  async function test(key: string) {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setCheck({ state: 'testing' })
    try {
      await verifyKey(key, controller.signal)
      saveConnection(key)
      void refreshBalance()
      setCheck({ state: 'ok' })
      setEditing(false)
      setDraft('')
      setVisible(false)
    } catch (error) {
      if (controller.signal.aborted) return
      // A key fal rejects is no longer "connected": hide the AI tools again,
      // but keep it in the field so it can be fixed.
      if (error instanceof FalError && error.kind === 'auth' && connection?.key === key) {
        clearConnection()
        setDraft(key)
      }
      setCheck({ state: 'error', message: messageOf(error) })
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    const key = draft.trim()
    if (key) void test(key)
  }

  const testing = check.state === 'testing'
  const unlocks = aiTools()

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] p-4 text-sm">
        <ShieldCheck
          className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
        <div className="space-y-1.5">
          <p className="font-semibold text-emerald-800 dark:text-emerald-200">
            Your API key stays on this device
          </p>
          <ul className="list-disc space-y-1 pl-4 text-zinc-600 marker:text-emerald-500 dark:text-zinc-300">
            <li>
              It is saved only in this browser’s local storage. WebMedia has no server, and the key
              is never sent to us or anyone else.
            </li>
            <li>
              It goes straight from your browser to fal.ai over HTTPS, and only when you test the
              connection or generate an image: fal needs it to know whose account to bill.
            </li>
            <li>
              Anyone using this browser profile can use it. On a shared computer, remove it when you
              are done.
            </li>
          </ul>
        </div>
      </div>

      <div className="rounded-2xl border border-zinc-200/80 bg-white/50 p-4 sm:p-5 dark:border-white/10 dark:bg-white/[0.03]">
        <div className="flex flex-wrap items-center gap-3">
          <providers.fal.Logo className="size-11 rounded-xl shadow-lg shadow-pink-500/25" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">fal.ai</p>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">
              Image generation with FLUX.2. Pay as you go on your own fal account.
            </p>
          </div>
          <span
            role="status"
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold',
              connection
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
            )}
          >
            <span
              className={cn('size-1.5 rounded-full', connection ? 'bg-emerald-500' : 'bg-zinc-400')}
              aria-hidden="true"
            />
            {connection ? 'Connected' : 'Not connected'}
          </span>
        </div>

        {connection && !editing ? (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-zinc-900/[0.03] px-4 py-3 dark:bg-white/[0.04]">
              <KeyRound className="size-4 text-zinc-400" aria-hidden="true" />
              <code className="font-mono text-sm tracking-wider">{maskKey(connection.key)}</code>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Tested {timeAgo(connection.verifiedAt)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-3 rounded-xl bg-zinc-900/[0.03] px-4 py-3 dark:bg-white/[0.04]">
              <Wallet className="size-4 text-zinc-400" aria-hidden="true" />
              {balance.status === 'ok' ? (
                <>
                  <span className="text-sm">
                    Balance{' '}
                    <span className="font-semibold tabular-nums">
                      {formatMoney(balance.balance)}
                    </span>
                  </span>
                  <a
                    href="https://fal.ai/dashboard/billing"
                    target="_blank"
                    rel="noreferrer"
                    className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-purple-600 hover:underline dark:text-purple-300"
                  >
                    Top up
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                </>
              ) : balance.status === 'forbidden' ? (
                <span className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                  This key can run models but cannot read your balance. To see it here and in the
                  top bar, use a key that also has fal’s{' '}
                  <code className="rounded bg-zinc-500/10 px-1">billing:usage:read</code>{' '}
                  permission. Prices are shown either way.
                </span>
              ) : balance.status === 'error' ? (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  Could not read the balance: {balance.message}
                </span>
              ) : (
                <span
                  className="h-3 w-24 animate-pulse rounded bg-zinc-400/30"
                  aria-hidden="true"
                />
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  void test(connection.key)
                  void refreshBalance()
                }}
                disabled={testing}
              >
                {testing ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="size-4" aria-hidden="true" />
                )}
                {testing ? 'Testing…' : 'Test connection'}
              </Button>
              <Button
                onClick={() => {
                  setEditing(true)
                  setCheck({ state: 'idle' })
                  requestAnimationFrame(() => input.current?.focus())
                }}
                disabled={testing}
              >
                <KeyRound className="size-4" aria-hidden="true" />
                Replace key
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  abort.current?.abort()
                  clearConnection()
                  setCheck({ state: 'idle' })
                }}
                className="text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Remove key
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3">
            <label htmlFor="fal-key" className="block text-sm font-medium">
              API key
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <LockKeyhole
                  className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400"
                  aria-hidden="true"
                />
                <input
                  id="fal-key"
                  ref={input}
                  type={visible ? 'text' : 'password'}
                  value={draft}
                  onChange={(event) => {
                    setDraft(event.target.value)
                    if (check.state === 'error') setCheck({ state: 'idle' })
                  }}
                  placeholder="Paste your fal.ai key"
                  autoComplete="off"
                  spellCheck={false}
                  autoCapitalize="off"
                  data-1p-ignore
                  data-lpignore="true"
                  aria-invalid={check.state === 'error'}
                  aria-describedby="fal-key-help"
                  className={cn(
                    'h-11 w-full rounded-xl border bg-white/70 pr-11 pl-9 font-mono text-sm transition outline-none placeholder:font-sans placeholder:text-zinc-400 focus:ring-4 dark:bg-black/20',
                    check.state === 'error'
                      ? 'border-red-400 focus:ring-red-500/15'
                      : 'border-zinc-200 focus:border-purple-400 focus:ring-purple-500/15 dark:border-white/10 dark:focus:border-purple-400/60',
                  )}
                />
                <button
                  type="button"
                  onClick={() => setVisible((v) => !v)}
                  className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-lg text-zinc-400 transition hover:bg-purple-500/10 hover:text-purple-600"
                >
                  {visible ? (
                    <EyeOff className="size-4" aria-hidden="true" />
                  ) : (
                    <Eye className="size-4" aria-hidden="true" />
                  )}
                  <span className="sr-only">{visible ? 'Hide key' : 'Show key'}</span>
                </button>
              </div>
              <Button
                type="submit"
                variant="primary"
                className="h-11 sm:min-w-44"
                disabled={!draft.trim() || testing}
              >
                {testing ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="size-4" aria-hidden="true" />
                )}
                {testing ? 'Testing connection…' : 'Save and test'}
              </Button>
              {connection && (
                <Button
                  className="h-11"
                  variant="ghost"
                  onClick={() => {
                    setEditing(false)
                    setDraft('')
                    setCheck({ state: 'idle' })
                  }}
                >
                  Cancel
                </Button>
              )}
            </div>
            <p id="fal-key-help" className="text-xs text-zinc-500 dark:text-zinc-400">
              Create one at{' '}
              <a
                href="https://fal.ai/dashboard/keys"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 font-medium text-purple-600 hover:underline dark:text-purple-300"
              >
                fal.ai/dashboard/keys
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
              . The key is saved only once fal.ai accepts it. Testing is free.
            </p>
          </form>
        )}

        <div aria-live="polite">
          {check.state === 'ok' && (
            <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
              <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
              Connected to fal.ai. The AI tools are now in the Images section.
            </p>
          )}
          {check.state === 'error' && (
            <p
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {check.message}
            </p>
          )}
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          {connection ? 'Unlocked tools' : 'Unlocks'}
        </p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {unlocks.map((tool) => {
            const Icon = tool.icon
            const body = (
              <>
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{tool.name}</span>
                  <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                    {tool.description}
                  </span>
                </span>
                {!connection && (
                  <LockKeyhole
                    className="ml-auto size-4 shrink-0 text-zinc-400"
                    aria-hidden="true"
                  />
                )}
              </>
            )
            return (
              <li key={tool.slug}>
                {connection ? (
                  <Link
                    to={`/tools/${tool.slug}`}
                    className="flex items-center gap-3 rounded-xl border border-zinc-200/80 p-3 transition hover:border-purple-300 hover:bg-white/70 dark:border-white/10 dark:hover:border-purple-400/40 dark:hover:bg-white/[0.05]"
                  >
                    {body}
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 rounded-xl border border-dashed border-zinc-300/80 p-3 opacity-80 dark:border-white/10">
                    {body}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
