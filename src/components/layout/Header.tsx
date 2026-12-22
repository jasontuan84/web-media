import { ChevronDown, Download, GalleryVerticalEnd, Settings } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { useFalConnection } from '@/ai/fal/connection'
import { galleries, galleryOrder } from '@/gallery/model'
import { cn } from '@/lib/cn'
import { promptInstall, useCanInstall } from '@/pwa/install'
import { categories, visibleCategories } from '@/tools/categories'
import { FalBalance } from './FalBalance'
import { Logo } from './Logo'
import { SyncBadge } from './SyncBadge'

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
            {aiConnected && <GalleryMenu />}
          </nav>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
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
          <SyncBadge />
          {aiConnected && (
            <NavLink
              to="/gallery/photos"
              title="Gallery"
              className="glass grid size-9 place-items-center rounded-full text-zinc-600 transition hover:text-purple-700 sm:hidden dark:text-zinc-300 dark:hover:text-purple-200"
            >
              <GalleryVerticalEnd className="size-4" aria-hidden="true" />
              <span className="sr-only">Gallery</span>
            </NavLink>
          )}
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

/** "Gallery" in the top menu, with one entry per gallery. Shown once an AI service is connected. */
const CHARACTERS = '/tools/characters'

function GalleryMenu() {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const { pathname } = useLocation()
  const active = pathname.startsWith('/gallery') || pathname === CHARACTERS

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page closes the menu
  useEffect(() => setOpen(false), [pathname])
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          'inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-purple-500/10 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200',
          active && 'bg-purple-500/10 text-purple-700 dark:text-purple-200',
        )}
      >
        Gallery
        <ChevronDown className="size-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          className="dark:bg-night-800 absolute top-full left-0 z-50 mt-2 w-48 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-2xl dark:border-white/10"
        >
          {galleryOrder.map((kind) => (
            <NavLink
              key={kind}
              role="menuitem"
              to={`/gallery/${kind}`}
              className={({ isActive }) =>
                cn(
                  'block rounded-xl px-3 py-2 text-sm font-medium hover:bg-purple-500/10',
                  isActive && 'bg-purple-500/10 text-purple-700 dark:text-purple-200',
                )
              }
            >
              {galleries[kind].name}
            </NavLink>
          ))}
          <div role="separator" className="my-1.5 h-px bg-zinc-200 dark:bg-white/10" />
          <NavLink
            role="menuitem"
            to={CHARACTERS}
            className={({ isActive }) =>
              cn(
                'block rounded-xl px-3 py-2 text-sm font-medium hover:bg-purple-500/10',
                isActive && 'bg-purple-500/10 text-purple-700 dark:text-purple-200',
              )
            }
          >
            Characters
          </NavLink>
        </div>
      )}
    </div>
  )
}
