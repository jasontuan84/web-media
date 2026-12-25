import { Cloud, HardDrive, Palette, Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { AiConnectSettings } from './AiConnectSettings'
import { StorageSettings } from './StorageSettings'
import { SyncSettings } from './SyncSettings'
import { ThemeSettings } from './ThemeSettings'

function Section({
  id,
  icon: Icon,
  title,
  description,
  children,
}: {
  id: string
  icon: typeof Palette
  title: string
  description: string
  children: ReactNode
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="glass scroll-mt-24 rounded-3xl p-5 sm:p-7"
    >
      <header className="mb-5 flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-purple-500/10 text-purple-600 dark:text-purple-300">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div>
          <h2 id={`${id}-title`} className="text-lg font-semibold tracking-tight">
            {title}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">{description}</p>
        </div>
      </header>
      {children}
    </section>
  )
}

export function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
        <span className="text-gradient">Settings</span>
      </h1>
      <p className="mt-1 text-zinc-600 dark:text-zinc-300">
        Saved in this browser only. Nothing here leaves your device.
      </p>

      <nav aria-label="Settings sections" className="mt-6 flex gap-2">
        {[
          { href: '#appearance', label: 'Appearance' },
          { href: '#ai', label: 'AI Connect' },
          { href: '#sync', label: 'Sync' },
          { href: '#storage', label: 'Storage' },
        ].map((link) => (
          <a
            key={link.href}
            href={link.href}
            className="glass rounded-full px-3.5 py-1.5 text-sm font-medium text-zinc-600 transition hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200"
          >
            {link.label}
          </a>
        ))}
      </nav>

      <div className="mt-8 space-y-6">
        <Section
          id="appearance"
          icon={Palette}
          title="Appearance"
          description="Choose how WebMedia looks."
        >
          <ThemeSettings />
        </Section>
        <Section
          id="ai"
          icon={Sparkles}
          title="AI Connect"
          description="Connect fal.ai, OpenRouter or Google Gemini with your own API keys to unlock the AI tools: they run in the cloud and are billed to your account. Or connect the local service to run a model on this computer for free."
        >
          <AiConnectSettings />
        </Section>
        <Section
          id="sync"
          icon={Cloud}
          title="Sync"
          description="The same saved work on every device, through your Google Drive."
        >
          <SyncSettings />
        </Section>
        <Section
          id="storage"
          icon={HardDrive}
          title="Storage"
          description="The Gallery and saved workflows are kept in this browser, on this device."
        >
          <StorageSettings />
        </Section>
      </div>
    </div>
  )
}
