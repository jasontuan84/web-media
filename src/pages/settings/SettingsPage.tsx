import { Cloud, HardDrive, Palette, Sparkles } from 'lucide-react'
import type { ComponentType } from 'react'
import { Link, useLocation } from 'react-router'
import { serviceIds, useConnections } from '@/ai/connections'
import { useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/cn'
import { useSync } from '@/sync/engine'
import { AiConnectSettings } from './AiConnectSettings'
import { StorageSettings } from './StorageSettings'
import { SyncSettings } from './SyncSettings'
import { ThemeSettings } from './ThemeSettings'

type TabId = 'ai' | 'sync' | 'storage' | 'appearance'

interface Tab {
  id: TabId
  icon: typeof Palette
  label: string
  description: string
  Panel: ComponentType
}

/** One section shows at a time. The ids are the hashes the rest of the app links to. */
const tabs: Tab[] = [
  {
    id: 'ai',
    icon: Sparkles,
    label: 'AI Connect',
    description:
      'Connect fal.ai, OpenRouter or Google Gemini with your own API keys to unlock the AI tools: they run in the cloud and are billed to your account. Or connect the local service to run a model on this computer for free.',
    Panel: AiConnectSettings,
  },
  {
    id: 'sync',
    icon: Cloud,
    label: 'Sync',
    description: 'The same saved work on every device, through your Google Drive.',
    Panel: SyncSettings,
  },
  {
    id: 'storage',
    icon: HardDrive,
    label: 'Storage',
    description: 'The Gallery and saved workflows are kept in this browser, on this device.',
    Panel: StorageSettings,
  },
  {
    id: 'appearance',
    icon: Palette,
    label: 'Appearance',
    description: 'Choose how WebMedia looks.',
    Panel: ThemeSettings,
  },
]

/** Where each section stands, in a few words, for the side navigation. */
function useStatus(): Record<TabId, string> {
  const connections = useConnections()
  const sync = useSync()
  const { theme } = useTheme()
  const connected = serviceIds.filter((id) => connections[id]).length
  return {
    ai: connected ? `${connected} of ${serviceIds.length} connected` : 'Not connected',
    sync:
      sync.status === 'unconfigured'
        ? 'Not set up'
        : sync.status === 'off'
          ? 'This device only'
          : sync.status === 'reconnect'
            ? 'Paused'
            : 'Google Drive',
    storage: 'In this browser',
    appearance: `${theme[0].toUpperCase()}${theme.slice(1)}`,
  }
}

export function SettingsPage() {
  const { hash } = useLocation()
  const status = useStatus()
  // No hash opens AI Connect: it is also where OpenRouter's sign-in comes back to.
  const tab = tabs.find((t) => t.id === hash.slice(1)) ?? tabs[0]
  const { Panel } = tab

  return (
    // The id makes a link to a section land at the top of the page.
    <div id={tab.id} className="mx-auto max-w-5xl scroll-mt-24 px-4 py-8 sm:px-6 sm:py-12">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
        <span className="text-gradient">Settings</span>
      </h1>
      <p className="mt-1 text-zinc-600 dark:text-zinc-300">
        Saved in this browser only. Nothing here leaves your device.
      </p>

      <div className="mt-6 grid gap-5 lg:mt-8 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        <nav
          aria-label="Settings sections"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:sticky lg:top-24 lg:mx-0 lg:flex-col lg:gap-1 lg:self-start lg:overflow-visible lg:p-0"
        >
          {tabs.map(({ id, icon: Icon, label }) => {
            const active = id === tab.id
            return (
              <Link
                key={id}
                to={{ hash: `#${id}` }}
                replace
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'group flex shrink-0 items-center gap-3 rounded-2xl px-3 py-2 transition outline-none focus-visible:ring-4 focus-visible:ring-purple-500/30 lg:py-2.5',
                  active
                    ? 'glass'
                    : 'text-zinc-600 hover:bg-purple-500/10 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200',
                )}
              >
                <span
                  className={cn(
                    'grid size-8 shrink-0 place-items-center rounded-lg transition lg:size-9 lg:rounded-xl',
                    active
                      ? 'bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md shadow-purple-500/30'
                      : 'bg-purple-500/10 text-purple-600 dark:text-purple-300',
                  )}
                >
                  <Icon className="size-4 lg:size-[18px]" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold whitespace-nowrap">{label}</span>
                  <span className="hidden truncate text-xs font-normal text-zinc-500 lg:block dark:text-zinc-400">
                    {status[id]}
                  </span>
                </span>
              </Link>
            )
          })}
        </nav>

        <section
          key={tab.id}
          aria-labelledby="settings-title"
          className="glass animate-fade-up min-w-0 rounded-3xl p-5 sm:p-7"
        >
          <header className="mb-5">
            <h2 id="settings-title" className="text-xl font-semibold tracking-tight">
              {tab.label}
            </h2>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{tab.description}</p>
          </header>
          <Panel />
        </section>
      </div>
    </div>
  )
}
