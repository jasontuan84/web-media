import { Globe, Mail, ShieldCheck } from 'lucide-react'
import { useSync } from '@/sync/engine'
import { Logo } from './Logo'

const author = __APP_AUTHOR__
const website = author.url.replace(/^https?:\/\//, '')

export function Footer() {
  const syncStatus = useSync().status
  const syncing = syncStatus !== 'off' && syncStatus !== 'unconfigured'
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
            {syncing ? 'Files stay on your device and your Drive' : 'Files stay on your device'}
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
