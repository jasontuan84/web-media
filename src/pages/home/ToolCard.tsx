import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router'
import { accent } from '@/components/ui/accent'
import { cn } from '@/lib/cn'
import type { ToolDefinition } from '@/tools/types'

export function ToolCard({ tool, suggested }: { tool: ToolDefinition; suggested?: boolean }) {
  const colors = accent[tool.category]
  const Icon = tool.icon

  return (
    <Link
      to={`/tools/${tool.slug}`}
      className={cn(
        'group relative flex flex-col gap-4 rounded-2xl border border-zinc-200 bg-white p-5 transition-all',
        'hover:-translate-y-0.5 hover:border-zinc-300 hover:shadow-lg hover:shadow-zinc-900/5',
        'dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700 dark:hover:shadow-black/30',
        suggested && ['ring-2', colors.ring],
      )}
    >
      <div className="flex items-start justify-between">
        <span className={cn('grid size-10 place-items-center rounded-xl ring-1', colors.iconTile)}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
        {tool.badge ? (
          <span
            className={cn('rounded-full px-2 py-0.5 text-xs font-medium uppercase', colors.badge)}
          >
            {tool.badge}
          </span>
        ) : (
          <ArrowUpRight
            className="size-4 text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          />
        )}
      </div>
      <div>
        <h3 className="font-medium">{tool.name}</h3>
        <p className="mt-1 text-sm leading-relaxed text-zinc-500">{tool.description}</p>
      </div>
    </Link>
  )
}

/** Stand-in card while a category has no tools yet. */
export function ToolSlot({ index }: { index: number }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex flex-col gap-4 rounded-2xl border border-dashed border-zinc-300 p-5 dark:border-zinc-800',
        // One slot on phones, two on tablets, three on desktop.
        index === 1 && 'max-sm:hidden',
        index === 2 && 'max-lg:hidden',
      )}
      style={{ animationDelay: `${index * 80}ms` }}
    >
      <span className="animate-shimmer size-10 rounded-xl bg-[size:200%_100%] bg-[linear-gradient(90deg,var(--color-zinc-100),var(--color-zinc-200),var(--color-zinc-100))] dark:bg-[linear-gradient(90deg,var(--color-zinc-900),var(--color-zinc-800),var(--color-zinc-900))]" />
      <div className="space-y-2">
        <span className="block h-3.5 w-1/2 rounded bg-zinc-100 dark:bg-zinc-900" />
        <span className="block h-3 w-5/6 rounded bg-zinc-100 dark:bg-zinc-900" />
      </div>
    </div>
  )
}
