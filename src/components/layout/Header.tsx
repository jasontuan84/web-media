import { ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'
import { categories, categoryOrder } from '@/tools/categories'
import { Logo } from './Logo'
import { ThemeToggle } from './ThemeToggle'

export function Header() {
  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200/70 bg-white/75 backdrop-blur-xl dark:border-zinc-800/70 dark:bg-zinc-950/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-8">
          <Logo />
          <nav aria-label="Categories" className="hidden items-center gap-1 sm:flex">
            {categoryOrder.map((id) => (
              <Link
                key={id}
                to={{ pathname: '/', hash: `#${id}` }}
                className="rounded-md px-3 py-1.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
              >
                {categories[id].name}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 md:flex dark:text-emerald-400">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Files stay on your device
          </span>
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
