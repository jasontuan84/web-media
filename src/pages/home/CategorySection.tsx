import { Sparkles } from 'lucide-react'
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

  return (
    <section
      id={category.id}
      aria-labelledby={headingId}
      className={cn(
        'relative overflow-hidden rounded-3xl border bg-zinc-50/60 p-6 transition-shadow sm:p-8 dark:bg-zinc-900/30',
        highlighted
          ? ['border-transparent ring-2', colors.ring]
          : 'border-zinc-200 dark:border-zinc-800',
      )}
    >
      <div
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b to-transparent',
          colors.glow,
        )}
      />

      <header className="relative mb-6 flex items-center gap-4">
        <span
          className={cn(
            'grid size-12 shrink-0 place-items-center rounded-2xl ring-1',
            colors.iconTile,
          )}
        >
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-3">
            <h2 id={headingId} className="text-2xl font-semibold tracking-tight">
              {category.name}
            </h2>
            <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-xs text-zinc-600 tabular-nums dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              {tools.length} {tools.length === 1 ? 'tool' : 'tools'}
            </span>
          </div>
          <p className="text-zinc-500">{category.tagline}</p>
        </div>
      </header>

      {tools.length > 0 ? (
        <div className="relative grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tools.map((tool) => (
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
            <p className="flex items-center gap-2 rounded-full border border-zinc-200 bg-white/90 px-4 py-2 text-sm text-zinc-600 shadow-sm backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-300">
              <Sparkles className={cn('size-4', colors.text)} aria-hidden="true" />
              {category.name} tools are on the way
            </p>
          </div>
        </div>
      )}
    </section>
  )
}
