import { Globe, Mail, ShieldCheck } from 'lucide-react'
import { useSync } from '@/sync/engine'
import { Logo } from './Logo'

const author = __APP_AUTHOR__
const website = author.url.replace(/^https?:\/\//, '')

export function Footer({ compact }: { compact?: boolean }) {
  const syncStatus = useSync().status
  const syncing = syncStatus !== 'off' && syncStatus !== 'unconfigured'
  const promise = syncing ? 'Files stay on your device and your Drive' : 'Files stay on your device'

  // One line, for the home page, which has to fit the screen.
  if (compact) {
    return (
      <footer className="shrink-0 border-t border-purple-900/10 dark:border-white/[0.06]">
        <div className="mx-auto flex h-11 max-w-7xl items-center justify-between gap-4 px-4 text-xs text-zinc-500 sm:px-6 dark:text-zinc-400">
          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{promise}</span>
          </span>
          <p className="flex shrink-0 items-center gap-x-4">
            <span className="hidden md:inline">
              Made by{' '}
              <a
                href={author.url}
                target="_blank"
                rel="noopener"
                className="text-gradient font-semibold"
              >
                {author.name}
              </a>
            </span>
            <a
              href={`mailto:${author.email}`}
              className="hidden items-center gap-1.5 hover:text-purple-600 lg:inline-flex dark:hover:text-purple-300"
            >
              <Mail className="size-3.5" aria-hidden="true" />
              {author.email}
            </a>
            <span className="tabular-nums">
              © {new Date().getFullYear()} · v{__APP_VERSION__}
            </span>
          </p>
        </div>
      </footer>
    )
  }

  return (
    <footer className="border-t border-purple-900/10 dark:border-white/[0.06]">
      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-10 sm:grid-cols-[1fr_auto] sm:items-end sm:px-6">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
            Media tools run locally in your browser with WebAssembly: nothing is uploaded. AI tools,
            once you connect them, run on fal.ai with your own key.
          </p>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            {promise}
          </span>
        </div>
        <div className="space-y-2 text-sm sm:text-right">
          <p className="text-zinc-600 dark:text-zinc-300">
            Made by <span className="text-gradient font-semibold">{author.name}</span>
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-zinc-500 sm:justify-end dark:text-zinc-400">
            <a
              href={author.url}
              target="_blank"
              rel="noopener"
              className="inline-flex items-center gap-1.5 hover:text-purple-600 dark:hover:text-purple-300"
            >
              <Globe className="size-3.5" aria-hidden="true" />
              {website}
            </a>
            <a
              href={`mailto:${author.email}`}
              className="inline-flex items-center gap-1.5 hover:text-purple-600 dark:hover:text-purple-300"
            >
              <Mail className="size-3.5" aria-hidden="true" />
              {author.email}
            </a>
          </div>
          <p className="text-xs text-zinc-400 dark:text-zinc-500">
            © {new Date().getFullYear()} {author.name} · v{__APP_VERSION__}
          </p>
        </div>
      </div>
    </footer>
  )
}
