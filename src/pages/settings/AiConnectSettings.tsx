import {
  Check as CheckIcon,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Eye,
  EyeOff,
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
import { type FormEvent, useEffect, useRef, useState } from 'react'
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

/** Which service new runs start on: a pick between the connected ones. */
function DefaultPicker() {
  const connections = useConnections()
  const balances = {
    fal: useBalance('fal'),
    openrouter: useBalance('openrouter'),
    gemini: useBalance('gemini'),
    local: useBalance('local'),
  }
  const connected = serviceIds.filter((id) => connections[id])
  const current = defaultServiceOf(connections)
  if (!connected.length) return null

  return (
    <fieldset className="min-w-0">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <legend className={cn(sectionLabel, 'float-left')}>Default for image generation</legend>
        <span className="text-xs text-zinc-500 dark:text-zinc-400">
          {connected.length} of {serviceIds.length} connected
        </span>
      </div>
      <div className="clear-both grid gap-3 sm:grid-cols-2">
        {serviceIds.map((id) => {
          const { name, Logo, tagline } = providers[id]
          const balance = balances[id]
          if (!connections[id])
            return (
              <div
                key={id}
                className="flex items-center gap-3 rounded-2xl border border-dashed border-zinc-300 p-4 dark:border-white/20"
              >
                <Logo className="size-10 rounded-xl opacity-55" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] font-semibold text-zinc-700 dark:text-zinc-300">
                    {name}
                  </span>
                  <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                    Connect it below to choose it
                  </span>
                </span>
                <LockKeyhole className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
              </div>
            )
          const checked = id === current
          return (
            <label
              key={id}
              className={cn(
                'flex cursor-pointer items-center gap-3 rounded-2xl border p-4 transition has-focus-visible:ring-4 has-focus-visible:ring-purple-500/30',
                checked
                  ? 'border-purple-500 bg-purple-500/10 shadow-[0_0_0_3px_rgb(168_85_247/0.18)]'
                  : 'border-zinc-200/80 bg-white/50 hover:border-purple-300 dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-purple-400/40',
              )}
            >
              <input
                type="radio"
                name="ai-default"
                className="sr-only"
                checked={checked}
                onChange={() => setDefaultService(id)}
              />
              <Logo className="size-10 rounded-xl" />
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-semibold">{name}</span>
                <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {balance.status === 'ok' ? (
                    <>
                      Balance{' '}
                      <span className="font-semibold text-zinc-800 tabular-nums dark:text-zinc-100">
                        {formatMoney(balance.balance)}
                      </span>
                    </>
                  ) : (
                    tagline
                  )}
                </span>
              </span>
              <span
                aria-hidden="true"
                className={cn(
                  'grid size-[22px] shrink-0 place-items-center rounded-full border-2',
                  checked ? 'border-purple-500 bg-purple-500 text-white' : 'border-zinc-400',
                )}
              >
                {checked && <CheckIcon className="size-3" strokeWidth={3.5} />}
              </span>
            </label>
          )
        })}
      </div>
      <p className="mt-2 text-[13px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        {connected.length > 1 && current ? (
          <>
            New runs start on{' '}
            <span className="font-semibold text-zinc-800 dark:text-zinc-100">
              {providers[current].name}
            </span>
            . Any tool can switch service for its own runs.
          </>
        ) : (
          'With one service connected, it is the default. Connect a second one to choose.'
        )}
      </p>
    </fieldset>
  )
}

/** One service: its key form while not connected, its key, balance and actions once it is. */
function ServiceCard({ service }: { service: ServiceId }) {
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
    document.getElementById('ai')?.scrollIntoView()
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

  return (
    <div
      className={cn(
        'rounded-2xl border bg-white/50 p-4 sm:p-5 dark:bg-white/[0.03]',
        connection
          ? 'border-zinc-200/80 dark:border-white/10'
          : 'border-purple-300 dark:border-purple-400/40',
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <Logo className="size-11 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 font-semibold">
            {name}
            {connection && isDefault && (
              <span className="rounded-full bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-200">
                Default
              </span>
            )}
          </p>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{provider.description}</p>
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
            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-zinc-600 marker:text-zinc-400 dark:text-zinc-300">
              <li>
                <strong className="font-semibold">Making images needs a paid project.</strong>{' '}
                Google’s image models have no free tier: set up billing in AI Studio and add a
                prepaid credit (usually from $5). A run on a free key is refused and costs nothing.
              </li>
              <li>
                <strong className="font-semibold">Reading photos is free</strong> on a free key
                (pose, expression and outfit are read by Gemini Flash), within Google’s daily
                limits. On the free tier Google may use what is sent to improve its products; on a
                paid project it does not.
              </li>
              <li>
                Billed by tokens: a 1K image of Nano Banana 3 is about $0.034, 2K $0.050, 4K $0.113,
                plus a little for thinking. Each run shows its actual cost.
              </li>
              <li>Every image Google makes carries an invisible SynthID watermark.</li>
            </ul>
          )}
          {provider.local && (
            <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-zinc-600 marker:text-zinc-400 dark:text-zinc-300">
              <li>
                <strong className="font-semibold">The service has to be running</strong> while you
                make images:{' '}
                <code className="rounded bg-zinc-500/10 px-1">local_service/run.sh</code> in the
                project folder. The first image loads the model into memory, which takes a minute or
                two; after 15 minutes without a request the memory is freed again.
              </li>
              <li>
                One image at a time, a minute or more each on an Apple Silicon Mac, about half a
                minute on a 6 GB NVIDIA card, longer at 2K. The weights take 13 to 17 GB of memory:
                close other heavy apps first.
              </li>
              <li>
                <strong className="font-semibold">Photos stay on this computer.</strong> The local
                model cannot read photos into words, and a local run does not send them to a cloud
                service for that: the steps that read a pose, an expression or an outfit are
                skipped. One exception: cutting a person out, in Photo Remix, is a fal.ai model and
                sends the photo to fal.ai.
              </li>
              <li>
                FLUX.2 Klein 9B is under Black Forest Labs’ non-commercial licence: check it before
                using the images in paid work.
              </li>
            </ul>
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
                  Sign in at openrouter.ai and approve. It makes a key for WebMedia, with a spending
                  limit if you set one. Nothing to copy.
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
                <code className="rounded bg-zinc-500/10 px-1">run-windows.cmd</code> on Windows (it
                needs an Apple Silicon Mac or an NVIDIA graphics card, with the model installed; its
                README has the details). The address is saved once the service answers. Testing is
                free and loads nothing. If the browser asks whether this site may reach devices on
                your local network, allow it.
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
  )
}

export function AiConnectSettings() {
  const connections = useConnections()
  const connected = serviceIds.some((id) => connections[id])
  const unlocks = aiTools()

  return (
    <div className="space-y-6">
      <DefaultPicker />

      <div>
        <p className={cn(sectionLabel, 'mb-2')}>Services</p>
        <div className="space-y-3">
          {serviceIds.map((id) => (
            <ServiceCard key={id} service={id} />
          ))}
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] p-4 text-sm">
        <ShieldCheck
          className="mt-0.5 size-5 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
        <div className="space-y-1.5">
          <p className="font-semibold text-emerald-800 dark:text-emerald-200">
            Your API keys stay on this device
          </p>
          <ul className="list-disc space-y-1 pl-4 text-zinc-600 marker:text-emerald-500 dark:text-zinc-300">
            <li>
              Each key is saved only in this browser’s local storage. WebMedia has no server, and no
              key is ever sent to us.
            </li>
            <li>
              A key goes straight from your browser to its own service over HTTPS, and only when you
              test the connection or generate an image: the service needs it to know whose account
              to bill.
            </li>
            <li>
              Anyone using this browser profile can use them. On a shared computer, remove them when
              you are done.
            </li>
          </ul>
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          {connected ? 'Unlocked tools' : 'Unlocks'}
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
                {!connected && (
                  <LockKeyhole
                    className="ml-auto size-4 shrink-0 text-zinc-400"
                    aria-hidden="true"
                  />
                )}
              </>
            )
            return (
              <li key={tool.slug}>
                {connected ? (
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
