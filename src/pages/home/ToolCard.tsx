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
        'group glass relative flex flex-col gap-4 overflow-hidden rounded-2xl p-5 transition-all duration-300',
        'hover:-translate-y-1 hover:shadow-2xl hover:shadow-purple-500/25',
        suggested && ['ring-2', colors.ring],
      )}
    >
      {/* Glow that follows the card on hover. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-16 -right-16 size-40 rounded-full bg-gradient-to-br from-purple-500/30 to-fuchsia-500/30 opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100"
      />
      <div className="relative flex items-start justify-between">
        <span
          className={cn(
            'grid size-11 place-items-center rounded-xl ring-1 transition-transform group-hover:scale-110',
            colors.iconTile,
          )}
        >
          <Icon className="size-5" aria-hidden="true" />
        </span>
        {tool.badge ? (
          <span className="rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase shadow-md shadow-purple-500/30">
            {tool.badge}
          </span>
        ) : (
          <ArrowUpRight
            className="size-4 text-zinc-400 opacity-0 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          />
        )}
      </div>
      <div className="relative">
        <h3 className="font-semibold transition-colors group-hover:text-purple-700 dark:group-hover:text-purple-200">
          {tool.name}
        </h3>
        <p className="mt-1 text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
          {tool.description}
        </p>
      </div>
    </Link>
  )
}

/** Stand-in card while a category has room for more tools. */
export function ToolSlot({ index }: { index: number }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'flex flex-col gap-4 rounded-2xl border border-dashed border-purple-500/20 p-5',
        // One slot on phones, two on tablets, three on desktop.
        index === 1 && 'max-sm:hidden',
        index === 2 && 'max-lg:hidden',
      )}
    >
      <span className="animate-shimmer size-11 rounded-xl bg-[size:200%_100%] bg-[linear-gradient(90deg,rgb(168_85_247/0.08),rgb(168_85_247/0.2),rgb(168_85_247/0.08))]" />
      <div className="space-y-2">
        <span className="block h-3.5 w-1/2 rounded bg-purple-500/10" />
        <span className="block h-3 w-5/6 rounded bg-purple-500/10" />
      </div>
    </div>
  )
}
