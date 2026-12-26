import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  LoaderCircle,
  LockKeyhole,
  LogIn,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Wallet,
} from 'lucide-react'
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { formatMoney, refreshBalance, useBalance } from '@/ai/balance'
import {
  clearConnection,
  defaultServiceOf,
  maskKey,
  type ServiceId,
  saveConnection,
  serviceIds,
  setDefaultService,
  useConnections,
} from '@/ai/connections'
import { AiError } from '@/ai/errors'
import { verifyKey as verifyFal } from '@/ai/fal/client'
import { verifyKey as verifyGemini } from '@/ai/gemini/client'
import { DEFAULT_URL, normalizeUrl, verifyKey as verifyLocal } from '@/ai/local/client'
import {
  canSignIn,
  finishSignIn,
  signInPending,
  startSignIn,
  verifyKey as verifyOpenRouter,
} from '@/ai/openrouter/client'
import { providers } from '@/ai/providers'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { aiTools } from '@/tools/registry'

type Check =
  { state: 'idle' } | { state: 'testing' } | { state: 'ok' } | { state: 'error'; message: string }

const verify: Record<ServiceId, (key: string, signal?: AbortSignal) => Promise<unknown>> = {
  fal: verifyFal,
  openrouter: verifyOpenRouter,
  gemini: verifyGemini,
  local: verifyLocal,
}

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

const sectionLabel = 'text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400'

/** Sign-in codes already traded for a key: a code works once, and effects can run twice. */
const usedCodes = new Set<string>()

/** Notes about a service that are worth reading once: folded away until asked for. */
function Notes({ children }: { children: ReactNode }) {
  return (
    <details className="group rounded-xl bg-zinc-900/[0.03] text-xs dark:bg-white/[0.04]">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-2.5 font-medium text-zinc-700 outline-none focus-visible:ring-4 focus-visible:ring-purple-500/30 dark:text-zinc-200 [&::-webkit-details-marker]:hidden">
        <Info className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
        <span className="flex-1">Good to know: cost, limits and privacy</span>
        <ChevronDown
          className="size-4 shrink-0 text-zinc-400 transition-transform group-open:rotate-180"
          aria-hidden="true"
        />
      </summary>
      <ul className="list-disc space-y-1 pr-4 pb-3 pl-8 leading-relaxed text-zinc-600 marker:text-zinc-400 dark:text-zinc-300">
        {children}
      </ul>
    </details>
  )
}

/** One service: its key form while not connected, its key, balance and actions once it is. */
function ServiceCard({
  service,
  open,
  onToggle,
}: {
  service: ServiceId
  open: boolean
  onToggle: () => void
}) {
  const provider = providers[service]
  const { name, Logo } = provider
  const connections = useConnections()
  const connection = connections[service]
  const isDefault = defaultServiceOf(connections) === service
  const balance = useBalance(service)
  const [editing, setEditing] = useState(!connection)
  // The local service has an address, not a key: the usual one is filled in.
  const [draft, setDraft] = useState(provider.local ? DEFAULT_URL : '')
  const [visible, setVisible] = useState(false)
  const [check, setCheck] = useState<Check>({ state: 'idle' })
  const abort = useRef<AbortController | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const [params, setParams] = useSearchParams()
  const inputId = `${service}-key`

  useEffect(() => () => abort.current?.abort(), [])

  // Removed in another tab: show the form again.
  useEffect(() => {
    if (!connection) setEditing(true)
  }, [connection])

  async function test(typed: string) {
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setCheck({ state: 'testing' })
    let key = typed
    try {
      if (provider.local) key = normalizeUrl(typed)
      await verify[service](key, controller.signal)
      saveConnection(service, key)
      void refreshBalance(service)
      setCheck({ state: 'ok' })
      setEditing(false)
      setDraft(provider.local ? key : '')
      setVisible(false)
    } catch (error) {
      if (controller.signal.aborted) return
      // A key the service rejects is no longer "connected", but stays in the
      // field so it can be fixed.
      if (error instanceof AiError && error.kind === 'auth' && connection?.key === key) {
        clearConnection(service)
        setDraft(key)
      }
      setCheck({ state: 'error', message: messageOf(error) })
    }
  }

  // Back from OpenRouter's sign-in with a one-time code: trade it for a key.
  const code = service === 'openrouter' ? params.get('code') : null
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once per code
  useEffect(() => {
    if (!code || usedCodes.has(code)) return
    usedCodes.add(code)
    const pending = signInPending()
    setParams(
      (current) => {
        current.delete('code')
        return current
      },
      { replace: true },
    )
    // A code with no sign-in started here belongs to something else.
    if (!pending) return
    setCheck({ state: 'testing' })
    finishSignIn(code)
      .then(test)
      .catch((error) => setCheck({ state: 'error', message: messageOf(error) }))
  }, [code])

  function submit(event: FormEvent) {
    event.preventDefault()
    const key = draft.trim()
    if (key) void test(key)
  }

  const testing = check.state === 'testing'

  const panelId = `${service}-panel`
  const summary = !connection
    ? provider.tagline
    : balance.status === 'ok'
      ? `Balance ${formatMoney(balance.balance)}`
      : provider.local
        ? 'Free: runs on this computer'
        : `Tested ${timeAgo(connection.verifiedAt)}`

  return (
    <div
      className={cn(
        'rounded-2xl border bg-white/50 transition dark:bg-white/[0.03]',
        open
          ? 'border-purple-300 shadow-lg shadow-purple-500/5 dark:border-purple-400/40'
          : 'border-zinc-200/80 hover:border-purple-300/70 dark:border-white/10 dark:hover:border-purple-400/30',
      )}
    >
      <div className="relative flex items-center gap-3 p-3 sm:p-4">
        <Logo className={cn('size-10 shrink-0 rounded-xl', !connection && 'opacity-60')} />
        <div className="min-w-0 flex-1">
          <h3 className="flex items-center gap-2 font-semibold">
            {/* The button covers the whole row. */}
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              onClick={onToggle}
              className="truncate outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-4 focus-visible:after:ring-purple-500/30"
            >
              {name}
            </button>
            {connection && isDefault && (
              <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-200">
                Default
              </span>
            )}
          </h3>
          <p className="truncate text-sm text-zinc-500 tabular-nums dark:text-zinc-400">
            {summary}
          </p>
        </div>
        {connection && !isDefault && (
          <button
            type="button"
            onClick={() => setDefaultService(service)}
            className="relative z-10 h-8 shrink-0 rounded-lg px-2.5 text-xs font-medium whitespace-nowrap text-zinc-600 transition outline-none hover:bg-purple-500/10 hover:text-purple-700 focus-visible:ring-4 focus-visible:ring-purple-500/30 dark:text-zinc-300 dark:hover:text-purple-200"
          >
            Make default
          </button>
        )}
        <span
          role="status"
          className={cn(
            'inline-flex shrink-0 items-center gap-1.5 rounded-full p-1.5 text-xs font-semibold sm:px-3 sm:py-1',
            connection
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300',
          )}
        >
          <span
            className={cn('size-1.5 rounded-full', connection ? 'bg-emerald-500' : 'bg-zinc-400')}
            aria-hidden="true"
          />
          <span className="sr-only sm:not-sr-only">
            {connection ? 'Connected' : 'Not connected'}
          </span>
        </span>
        <ChevronDown
          className={cn('size-4 shrink-0 text-zinc-400 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </div>

      <div
        id={panelId}
        hidden={!open}
        className="border-t border-zinc-200/70 px-4 pb-4 sm:px-5 sm:pb-5 dark:border-white/10"
      >
        <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">{provider.description}</p>

        {connection && !editing ? (
          <div className="mt-4 space-y-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-zinc-900/[0.03] px-4 py-3 dark:bg-white/[0.04]">
              <span className="inline-flex min-w-0 items-center gap-2">
                {provider.local ? (
                  <>
                    <Server className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
                    <code className="truncate font-mono text-sm">{connection.key}</code>
                  </>
                ) : (
                  <>
                    <KeyRound className="size-4 text-zinc-400" aria-hidden="true" />
                    <code className="font-mono text-sm tracking-wider">
                      {maskKey(connection.key)}
                    </code>
                  </>
                )}
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                Tested {timeAgo(connection.verifiedAt)}
              </span>
              <span className="inline-flex items-center gap-2 sm:ml-auto">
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
                      href={provider.billingUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-purple-600 hover:underline dark:text-purple-300"
                    >
                      Top up
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  </>
                ) : provider.local ? (
                  <span className="text-sm">Free: runs on this computer</span>
                ) : provider.noBalance ? (
                  <a
                    href={provider.billingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-purple-600 hover:underline dark:text-purple-300"
                  >
                    Balance and billing at {provider.billingLabel}
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                ) : balance.status === 'forbidden' ? (
                  <span className="text-xs text-zinc-600 dark:text-zinc-300">
                    Balance hidden for this key
                  </span>
                ) : balance.status === 'error' ? (
                  <span className="text-xs text-amber-700 dark:text-amber-300">
                    Balance unavailable
                  </span>
                ) : (
                  <span
                    className="h-3 w-24 animate-pulse rounded bg-zinc-400/30"
                    aria-hidden="true"
                  />
                )}
              </span>
            </div>
            {service === 'gemini' && (
              <Notes>
                <li>
                  <strong className="font-semibold">Making images needs a paid project.</strong>{' '}
                  Google’s image models have no free tier: set up billing in AI Studio and add a
                  prepaid credit (usually from $5). A run on a free key is refused and costs
                  nothing.
                </li>
                <li>
                  <strong className="font-semibold">Reading photos is free</strong> on a free key
                  (pose, expression and outfit are read by Gemini Flash), within Google’s daily
                  limits. On the free tier Google may use what is sent to improve its products; on a
                  paid project it does not.
                </li>
                <li>
                  Billed by tokens: a 1K image of Nano Banana 3 is about $0.034, 2K $0.050, 4K
                  $0.113, plus a little for thinking. Each run shows its actual cost.
                </li>
                <li>Every image Google makes carries an invisible SynthID watermark.</li>
              </Notes>
            )}
            {provider.local && (
              <Notes>
                <li>
                  <strong className="font-semibold">The service has to be running</strong> while you
                  make images:{' '}
                  <code className="rounded bg-zinc-500/10 px-1">local_service/run.sh</code> in the
                  project folder. The first image loads the model into memory, which takes a minute
                  or two; after 15 minutes without a request the memory is freed again.
                </li>
                <li>
                  One image at a time, a minute or more each on an Apple Silicon Mac, about half a
                  minute on a 6 GB NVIDIA card, longer at 2K. The weights take 13 to 17 GB of
                  memory: close other heavy apps first.
                </li>
                <li>
                  <strong className="font-semibold">Photos stay on this computer.</strong> The local
                  model cannot read photos into words, and a local run does not send them to a cloud
                  service for that: the steps that read a pose, an expression or an outfit are
                  skipped. One exception: cutting a person out, in Photo Remix, is a fal.ai model
                  and sends the photo to fal.ai.
                </li>
                <li>
                  FLUX.2 Klein 9B is under Black Forest Labs’ non-commercial licence: check it
                  before using the images in paid work.
                </li>
              </Notes>
            )}
            {balance.status === 'forbidden' && !provider.noBalance && (
              <p className="text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
                {service === 'fal' ? (
                  <>
                    This key can run models but cannot read your balance. To see it here and in the
                    top bar, use a key that also has fal’s{' '}
                    <code className="rounded bg-zinc-500/10 px-1">billing:usage:read</code>{' '}
                    permission. Prices are shown either way.
                  </>
                ) : (
                  'This key can run models but cannot read the account’s credit: on an organization account only a management key can. Prices are shown either way.'
                )}
              </p>
            )}
            {balance.status === 'error' && (
              <p className="text-xs text-amber-700 dark:text-amber-300">
                Could not read the balance: {balance.message}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  void test(connection.key)
                  void refreshBalance(service)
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
                  if (provider.local) setDraft(connection.key)
                  setCheck({ state: 'idle' })
                  requestAnimationFrame(() => input.current?.focus())
                }}
                disabled={testing}
              >
                {provider.local ? (
                  <Server className="size-4" aria-hidden="true" />
                ) : (
                  <KeyRound className="size-4" aria-hidden="true" />
                )}
                {provider.local ? 'Change address' : 'Replace key'}
              </Button>
              <Button
                variant="ghost"
                onClick={() => {
                  abort.current?.abort()
                  clearConnection(service)
                  setCheck({ state: 'idle' })
                }}
                className="text-red-600 hover:bg-red-500/10 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                {provider.local ? 'Disconnect' : 'Remove key'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {service === 'openrouter' && canSignIn() && (
              <>
                <div className="space-y-2">
                  <Button
                    variant="primary"
                    className="h-12 w-full text-[15px]"
                    disabled={testing}
                    onClick={() => void startSignIn(`${location.origin}/settings`)}
                  >
                    <LogIn className="size-4" aria-hidden="true" />
                    Connect with OpenRouter
                  </Button>
                  <p className="text-center text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                    Sign in at openrouter.ai and approve. It makes a key for WebMedia, with a
                    spending limit if you set one. Nothing to copy.
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
                  <span className="h-px flex-1 bg-zinc-200 dark:bg-white/10" />
                  or paste a key you already have
                  <span className="h-px flex-1 bg-zinc-200 dark:bg-white/10" />
                </div>
              </>
            )}
            <form onSubmit={submit} className="space-y-3">
              <label htmlFor={inputId} className="block text-sm font-medium">
                {provider.local ? 'Service address' : 'API key'}
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  {provider.local ? (
                    <Server
                      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                  ) : (
                    <LockKeyhole
                      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400"
                      aria-hidden="true"
                    />
                  )}
                  <input
                    id={inputId}
                    ref={input}
                    type={visible || provider.local ? 'text' : 'password'}
                    value={draft}
                    onChange={(event) => {
                      setDraft(event.target.value)
                      if (check.state === 'error') setCheck({ state: 'idle' })
                    }}
                    placeholder={provider.keyPlaceholder}
                    autoComplete="off"
                    spellCheck={false}
                    autoCapitalize="off"
                    data-1p-ignore
                    data-lpignore="true"
                    aria-invalid={check.state === 'error'}
                    aria-describedby={`${inputId}-help`}
                    className={cn(
                      'h-11 w-full rounded-xl border bg-white/70 pr-11 pl-9 font-mono text-sm transition outline-none placeholder:font-sans placeholder:text-zinc-400 focus:ring-4 dark:bg-black/20',
                      check.state === 'error'
                        ? 'border-red-400 focus:ring-red-500/15'
                        : 'border-zinc-200 focus:border-purple-400 focus:ring-purple-500/15 dark:border-white/10 dark:focus:border-purple-400/60',
                    )}
                  />
                  {!provider.local && (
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
                  )}
                </div>
                <Button
                  type="submit"
                  variant={service === 'openrouter' && canSignIn() ? 'secondary' : 'primary'}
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
                      setDraft(provider.local ? connection.key : '')
                      setCheck({ state: 'idle' })
                    }}
                  >
                    Cancel
                  </Button>
                )}
              </div>
              {provider.local ? (
                <p
                  id={`${inputId}-help`}
                  className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400"
                >
                  Start the service on this computer first: run{' '}
                  <code className="rounded bg-zinc-500/10 px-1">local_service/run.sh</code> in the
                  project folder, or{' '}
                  <code className="rounded bg-zinc-500/10 px-1">run-windows.cmd</code> on Windows
                  (it needs an Apple Silicon Mac or an NVIDIA graphics card, with the model
                  installed; its README has the details). The address is saved once the service
                  answers. Testing is free and loads nothing. If the browser asks whether this site
                  may reach devices on your local network, allow it.
                </p>
              ) : (
                <p id={`${inputId}-help`} className="text-xs text-zinc-500 dark:text-zinc-400">
                  Create one at{' '}
                  <a
                    href={provider.keysUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-0.5 font-medium text-purple-600 hover:underline dark:text-purple-300"
                  >
                    {provider.keysLabel}
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                  . The key is saved only once {name} accepts it. Testing is free.
                </p>
              )}
            </form>
          </div>
        )}

        <div aria-live="polite">
          {check.state === 'ok' && (
            <p className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
              <CircleCheck className="size-4 shrink-0" aria-hidden="true" />
              Connected to {provider.local ? 'the local service' : name}. The AI tools are in the
              Images section.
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
    </div>
  )
}

export function AiConnectSettings() {
  const connections = useConnections()
  const count = serviceIds.filter((id) => connections[id]).length
  const connected = count > 0
  const current = defaultServiceOf(connections)
  const [params] = useSearchParams()
  // One service is open at a time: the one being signed in to, or the first when none is set up.
  const [open, setOpen] = useState<ServiceId | null>(() =>
    params.has('code') ? 'openrouter' : connected ? null : serviceIds[0],
  )
  const unlocks = aiTools()

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 flex items-baseline justify-between gap-3">
          <p className={sectionLabel}>Services</p>
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            {count} of {serviceIds.length} connected
          </span>
        </div>
        <div className="space-y-2">
          {serviceIds.map((id) => (
            <ServiceCard
              key={id}
              service={id}
              open={open === id}
              onToggle={() => setOpen((now) => (now === id ? null : id))}
            />
          ))}
        </div>
        {current && (
          <p className="mt-2 text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400">
            New image runs start on{' '}
            <span className="font-semibold text-zinc-800 dark:text-zinc-100">
              {providers[current].name}
            </span>
            {count > 1 ? ', the default: change it with Make default' : ''}. Any tool can switch
            service for its own runs.
          </p>
        )}
      </div>

      <details className="group rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] text-sm">
        <summary className="flex cursor-pointer list-none items-center gap-3 rounded-2xl p-4 font-semibold text-emerald-800 outline-none focus-visible:ring-4 focus-visible:ring-emerald-500/30 dark:text-emerald-200 [&::-webkit-details-marker]:hidden">
          <ShieldCheck
            className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
            aria-hidden="true"
          />
          <span className="flex-1">Your API keys stay on this device</span>
          <ChevronDown
            className="size-4 shrink-0 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <ul className="list-disc space-y-1 pr-4 pb-4 pl-16 text-zinc-600 marker:text-emerald-500 dark:text-zinc-300">
          <li>
            Each key is saved only in this browser’s local storage. WebMedia has no server, and no
            key is ever sent to us.
          </li>
          <li>
            A key goes straight from your browser to its own service over HTTPS, and only when you
            test the connection or generate an image: the service needs it to know whose account to
            bill.
          </li>
          <li>
            Anyone using this browser profile can use them. On a shared computer, remove them when
            you are done.
          </li>
        </ul>
      </details>

      <div>
        <p className={cn(sectionLabel, 'mb-2')}>{connected ? 'Unlocked tools' : 'Unlocks'}</p>
        <ul className="flex flex-wrap gap-2">
          {unlocks.map((tool) => {
            const Icon = tool.icon
            const body = (
              <>
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-500 text-white">
                  <Icon className="size-3.5" aria-hidden="true" />
                </span>
                {tool.name}
                {!connected && (
                  <LockKeyhole className="size-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                )}
              </>
            )
            const chip =
              'inline-flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm font-medium'
            return (
              <li key={tool.slug} title={tool.description}>
                {connected ? (
                  <Link
                    to={`/tools/${tool.slug}`}
                    className={cn(
                      chip,
                      'border-zinc-200/80 transition hover:border-purple-300 hover:bg-white/70 dark:border-white/10 dark:hover:border-purple-400/40 dark:hover:bg-white/[0.05]',
                    )}
                  >
                    {body}
                  </Link>
                ) : (
                  <span
                    className={cn(
                      chip,
                      'border-dashed border-zinc-300/80 text-zinc-600 dark:border-white/10 dark:text-zinc-300',
                    )}
                  >
                    {body}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}
