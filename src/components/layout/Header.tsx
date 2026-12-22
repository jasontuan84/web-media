import { Download, FolderOpen, Settings, ShieldCheck } from 'lucide-react'
import { NavLink } from 'react-router'
import { useFalConnection } from '@/ai/fal/connection'
import { cn } from '@/lib/cn'
import { promptInstall, useCanInstall } from '@/pwa/install'
import { categories, visibleCategories } from '@/tools/categories'
import { FalBalance } from './FalBalance'
import { Logo } from './Logo'

export function Header() {
  const canInstall = useCanInstall()
  const aiConnected = !!useFalConnection()

  return (
    <header className="dark:bg-night-950/50 sticky top-0 z-40 border-b border-white/40 bg-white/50 backdrop-blur-2xl dark:border-white/[0.06]">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Logo />
          <nav aria-label="Categories" className="hidden items-center gap-1 sm:flex">
            {visibleCategories(aiConnected).map((id) => (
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
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 md:flex dark:text-emerald-300">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Files stay on your device
          </span>
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              title="Install WebMedia as an app: opens in its own window and works offline"
              className="glass inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-purple-700 transition hover:bg-purple-500/10 sm:px-3 dark:text-purple-200"
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span className="max-sm:sr-only">Install app</span>
            </button>
          )}
          <FalBalance />
          <NavLink
            to="/projects"
            title="Projects: saved runs of the AI image tools"
            className={({ isActive }) =>
              cn(
                'glass grid size-9 place-items-center rounded-full text-zinc-600 transition hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200',
                isActive &&
                  'bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-md shadow-purple-500/40 dark:text-white',
              )
            }
          >
            <FolderOpen className="size-4" aria-hidden="true" />
            <span className="sr-only">Projects</span>
          </NavLink>
          <NavLink
            to="/settings"
            title="Settings: theme and AI Connect"
            className={({ isActive }) =>
              cn(
                'glass grid size-9 place-items-center rounded-full text-zinc-600 transition hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200',
                isActive &&
                  'bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-md shadow-purple-500/40 dark:text-white',
              )
            }
          >
            <Settings className="size-4" aria-hidden="true" />
            <span className="sr-only">Settings</span>
          </NavLink>
        </div>
      </div>
    </header>
  )
}
