import { Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import { accent } from '@/components/ui/accent'
import { cn } from '@/lib/cn'
import { matchesMime } from '@/tools/registry'
import type { ToolCategory, ToolDefinition } from '@/tools/types'
import { ToolCard, ToolSlot } from './ToolCard'

interface Props {
  category: ToolCategory
  tools: ToolDefinition[]
  /** MIME type of the file the user dropped, to highlight tools that take it. */
  fileType?: string
  highlighted?: boolean
  searching?: boolean
}

const PLACEHOLDER_SLOTS = 3

export function CategorySection({ category, tools, fileType, highlighted, searching }: Props) {
  const colors = accent[category.id]
  const Icon = category.icon
  const headingId = `${category.id}-heading`
  // Workspaces sit as icons beside the title; the other tools are cards.
  const headerTools = tools.filter((t) => t.inHeader)
  const cardTools = tools.filter((t) => !t.inHeader)

  return (
    <section
      id={category.id}
      aria-labelledby={headingId}
      className={cn(
        'glass relative overflow-hidden rounded-[2rem] p-6 transition-shadow sm:p-8',
        highlighted && ['ring-2', colors.ring, 'shadow-2xl shadow-purple-500/30'],
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-x-0 top-0 h-48 bg-gradient-to-b to-transparent',
          colors.glow,
        )}
      />

      <header className="relative mb-6 flex items-center gap-4">
        <span
          className={cn(
            'grid size-13 shrink-0 place-items-center rounded-2xl ring-1',
            colors.iconTile,
          )}
        >
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <h2 id={headingId} className="text-2xl font-bold tracking-tight">
              {category.name}
            </h2>
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums',
                colors.badge,
              )}
            >
              {cardTools.length} {cardTools.length === 1 ? 'tool' : 'tools'}
            </span>
          </div>
          <p className="text-zinc-500 dark:text-zinc-400">{category.tagline}</p>
        </div>
        {headerTools.length > 0 && (
          <div className="flex shrink-0 items-center gap-2">
            {headerTools.map((tool) => {
              const ToolIcon = tool.icon
              return (
                <Link
                  key={tool.slug}
                  to={`/tools/${tool.slug}`}
                  title={`${tool.name}: ${tool.description}`}
                  aria-label={tool.name}
                  className={cn(
                    'group flex h-11 items-center gap-2 rounded-xl px-3 ring-1 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-purple-500/25',
                    colors.iconTile,
                  )}
                >
                  <ToolIcon className="size-5" aria-hidden="true" />
                  <span className="hidden text-sm font-semibold sm:inline">
                    {tool.name.replace(
                      new RegExp(`^${category.name.replace(/s$/, '')}\\s+`, 'i'),
                      '',
                    )}
                  </span>
                </Link>
              )
            })}
          </div>
        )}
      </header>

      {cardTools.length > 0 ? (
        <div className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {cardTools.map((tool) => (
            <ToolCard
              key={tool.slug}
              tool={tool}
              suggested={!!fileType && matchesMime(fileType, tool.accepts)}
            />
          ))}
        </div>
      ) : searching ? (
        <p className="relative py-6 text-center text-zinc-500">
          No {category.name.toLowerCase()} tools match your search.
        </p>
      ) : (
        <div className="relative">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: PLACEHOLDER_SLOTS }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
              <ToolSlot key={i} index={i} />
            ))}
          </div>
          <div className="absolute inset-0 grid place-items-center">
            <p className="glass flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium">
              <Sparkles className={cn('size-4', colors.text)} aria-hidden="true" />
              {category.name} tools are on the way
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
