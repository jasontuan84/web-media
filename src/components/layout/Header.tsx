import { Download, ShieldCheck } from 'lucide-react'
import { NavLink } from 'react-router'
import { promptInstall, useCanInstall } from '@/pwa/install'
import { categories, categoryOrder } from '@/tools/categories'
import { Logo } from './Logo'
import { ThemeToggle } from './ThemeToggle'

export function Header() {
  const canInstall = useCanInstall()

  return (
    <header className="dark:bg-night-950/50 sticky top-0 z-40 border-b border-white/40 bg-white/50 backdrop-blur-2xl dark:border-white/[0.06]">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Logo />
          <nav aria-label="Categories" className="hidden items-center gap-1 sm:flex">
            {categoryOrder.map((id) => (
              <NavLink
                key={id}
                to={{ pathname: '/', hash: `#${id}` }}
                className="rounded-full px-3.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-purple-500/10 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200"
              >
                {categories[id].name}
              </NavLink>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 md:flex dark:text-emerald-300">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Files stay on your device
          </span>
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              title="Install WebMedia as an app: opens in its own window and works offline"
              className="glass inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-purple-700 transition hover:bg-purple-500/10 dark:text-purple-200"
            >
              <Download className="size-3.5" aria-hidden="true" />
              Install app
            </button>
          )}
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
