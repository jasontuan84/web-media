import { ChevronDown, Download, GalleryVerticalEnd, Menu, Settings, X } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { NavLink, useLocation } from 'react-router'
import { useFalConnection } from '@/ai/fal/connection'
import { accent } from '@/components/ui/accent'
import { galleries, galleryOrder } from '@/gallery/model'
import { cn } from '@/lib/cn'
import { promptInstall, useCanInstall } from '@/pwa/install'
import { categories, visibleCategories } from '@/tools/categories'
import { getTool, toolsIn } from '@/tools/registry'
import type { CategoryId, ToolDefinition } from '@/tools/types'
import { FalBalance } from './FalBalance'
import { Logo } from './Logo'
import { SyncBadge } from './SyncBadge'

const CHARACTERS = '/tools/characters'

/** `wide` lines the header up with the home page's slider. */
export function Header({ wide }: { wide?: boolean }) {
  const canInstall = useCanInstall()
  const aiConnected = !!useFalConnection()

  return (
    <header className="dark:bg-night-950/50 sticky top-0 z-40 shrink-0 border-b border-white/40 bg-white/50 backdrop-blur-2xl dark:border-white/[0.06]">
      <div
        className={cn(
          'mx-auto flex h-16 items-center justify-between gap-4 px-4 sm:px-6',
          wide ? 'max-w-7xl' : 'max-w-6xl',
        )}
      >
        <div className="flex items-center gap-8">
          <Logo />
          <nav aria-label="Tools" className="hidden items-center gap-1 sm:flex">
            {visibleCategories(aiConnected).map((id) =>
              categories[id].opens ? (
                <TopLink key={id} to={`/tools/${categories[id].opens}`}>
                  {categories[id].name}
                </TopLink>
              ) : (
                <ToolMenu key={id} id={id} tools={toolsIn(id, aiConnected)} />
              ),
            )}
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
          <PhoneMenu aiConnected={aiConnected} />
        </div>
      </div>
    </header>
  )
}

/** Open state for a menu that closes on a new page, a click outside or Escape. */
function useMenu<T extends HTMLElement>() {
  const [open, setOpen] = useState(false)
  const box = useRef<T>(null)
  const { pathname } = useLocation()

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

  return { open, setOpen, box }
}

const topItem =
  'inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-sm font-medium text-zinc-600 transition-colors hover:bg-purple-500/10 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200'
const topItemActive = 'bg-purple-500/10 text-purple-700 dark:text-purple-200'

/** A word in the top menu that opens a page straight away, like Workflow. */
function TopLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <NavLink to={to} className={({ isActive }) => cn(topItem, isActive && topItemActive)}>
      {children}
    </NavLink>
  )
}

/** A word in the top menu that drops a panel of links. */
function Dropdown({
  label,
  active,
  panelClassName,
  children,
}: {
  label: string
  active: boolean
  panelClassName?: string
  children: ReactNode
}) {
  const { open, setOpen, box } = useMenu<HTMLDivElement>()

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(topItem, (active || open) && topItemActive)}
      >
        {label}
        <ChevronDown
          className={cn('size-3.5 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            'dark:bg-night-800 animate-fade-up absolute top-full left-0 z-50 mt-2 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-2xl [animation-duration:0.18s] dark:border-white/10',
            panelClassName,
          )}
        >
          {children}
        </div>
      )}
    </div>
  )
}

function ToolLink({ tool, compact }: { tool: ToolDefinition; compact?: boolean }) {
  const Icon = tool.icon
  return (
    <NavLink
      role="menuitem"
      to={`/tools/${tool.slug}`}
      className={({ isActive }) =>
        cn(
          'group flex gap-3 rounded-xl p-2.5 transition-colors hover:bg-purple-500/10',
          compact ? 'items-center' : 'items-start',
          isActive && 'bg-purple-500/10',
        )
      }
    >
      <span
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-lg ring-1 transition-transform group-hover:scale-105',
          accent[tool.category].iconTile,
        )}
      >
        <Icon className="size-4.5" aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="flex items-center gap-2 text-sm font-semibold text-zinc-900 group-hover:text-purple-700 dark:text-zinc-100 dark:group-hover:text-purple-200">
          {tool.name}
          {tool.badge === 'ai' && (
            <span className="rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 px-1.5 text-[9px] leading-4 font-bold tracking-wider text-white uppercase">
              AI
            </span>
          )}
        </span>
        {!compact && (
          <span className="mt-0.5 line-clamp-2 text-xs leading-snug text-zinc-500 dark:text-zinc-400">
            {tool.description}
          </span>
        )}
      </span>
    </NavLink>
  )
}

/** Images, Audio or Video in the top menu, with that category's tools. */
function ToolMenu({ id, tools }: { id: CategoryId; tools: ToolDefinition[] }) {
  const { pathname } = useLocation()
  const active = tools.some((tool) => pathname === `/tools/${tool.slug}`)
  // Long lists, like Images with its AI tools, go in two columns.
  const columns = tools.length > 4

  return (
    <Dropdown
      label={categories[id].name}
      active={active}
      panelClassName={cn('w-76', columns ? 'lg:w-[40rem]' : 'lg:w-84')}
    >
      <p className="px-2.5 pt-2 pb-1.5 text-xs text-zinc-500 dark:text-zinc-400">
        {categories[id].tagline}
      </p>
      <div className={cn('grid gap-0.5', columns && 'lg:grid-cols-2')}>
        {tools.map((tool) => (
          <ToolLink key={tool.slug} tool={tool} />
        ))}
      </div>
    </Dropdown>
  )
}

const plainItem = ({ isActive }: { isActive: boolean }) =>
  cn(
    'block rounded-xl px-3 py-2 text-sm font-medium hover:bg-purple-500/10',
    isActive && 'bg-purple-500/10 text-purple-700 dark:text-purple-200',
  )

/** "Gallery" in the top menu, with one entry per gallery. Shown once an AI service is connected. */
function GalleryMenu() {
  const { pathname } = useLocation()
  const active = pathname.startsWith('/gallery') || pathname === CHARACTERS

  return (
    <Dropdown label="Gallery" active={active} panelClassName="w-48">
      {galleryOrder.map((kind) => (
        <NavLink key={kind} role="menuitem" to={`/gallery/${kind}`} className={plainItem}>
          {galleries[kind].name}
        </NavLink>
      ))}
      <div role="separator" className="my-1.5 h-px bg-zinc-200 dark:bg-white/10" />
      <NavLink role="menuitem" to={CHARACTERS} className={plainItem}>
        Characters
      </NavLink>
    </Dropdown>
  )
}

/** On phones the top menu folds into one button: every tool, by category. */
function PhoneMenu({ aiConnected }: { aiConnected: boolean }) {
  const { open, setOpen, box } = useMenu<HTMLDivElement>()
  const characters = aiConnected ? getTool('characters') : undefined

  return (
    <div ref={box} className="sm:hidden">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="glass grid size-9 place-items-center rounded-full text-zinc-600 transition hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200"
      >
        {open ? (
          <X className="size-4" aria-hidden="true" />
        ) : (
          <Menu className="size-4" aria-hidden="true" />
        )}
        <span className="sr-only">{open ? 'Close the menu' : 'All tools'}</span>
      </button>
      {open && (
        // Under the header, which is what a fixed box would be placed against anyway.
        <div
          role="menu"
          className="dark:bg-night-900 absolute inset-x-0 top-full h-[calc(100dvh-4rem)] overflow-y-auto border-t border-zinc-200 bg-white px-3 pt-2 pb-8 dark:border-white/10"
        >
          {visibleCategories(aiConnected).map((id) => (
            <section key={id} className="py-2">
              <h2 className="px-2.5 pb-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                {categories[id].name}
              </h2>
              {toolsIn(id, aiConnected).map((tool) => (
                <ToolLink key={tool.slug} tool={tool} compact />
              ))}
            </section>
          ))}
          {characters && (
            <section className="py-2">
              <h2 className="px-2.5 pb-1 text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                Gallery
              </h2>
              <ToolLink tool={characters} compact />
            </section>
          )}
        </div>
      )}
    </div>
  )
}
