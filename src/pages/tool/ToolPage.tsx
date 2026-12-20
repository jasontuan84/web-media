import { ChevronRight } from 'lucide-react'
import { lazy, Suspense, useMemo } from 'react'
import { Link, useParams } from 'react-router'
import { useFalConnection } from '@/ai/fal/connection'
import { AiGate } from '@/components/tool/AiGate'
import { LeaveGuard } from '@/components/tool/LeaveGuard'
import { ProjectBar } from '@/components/tool/ProjectBar'
import { accent } from '@/components/ui/accent'
import { cn } from '@/lib/cn'
import { categories } from '@/tools/categories'
import { getTool } from '@/tools/registry'
import { NotFoundPage } from '../NotFoundPage'

export function ToolPage() {
  const { slug = '' } = useParams()
  const tool = getTool(slug)
  const connection = useFalConnection()
  const ToolComponent = useMemo(() => (tool ? lazy(tool.load) : null), [tool])

  if (!tool || !ToolComponent) return <NotFoundPage />

  const category = categories[tool.category]
  const Icon = tool.icon

  const body =
    tool.requires && !connection ? (
      <AiGate tool={tool} />
    ) : (
      // Keyed by tool: moving to another tool starts with nothing to lose.
      <LeaveGuard key={tool.slug} toolName={tool.name}>
        <Suspense fallback={<div className="glass h-72 animate-pulse rounded-3xl" />}>
          <ToolComponent />
        </Suspense>
      </LeaveGuard>
    )

  if (tool.workspace) {
    // Edge to edge below the 4rem header: the tool's own top bar names the project.
    return (
      <div className="px-2 py-2 [--workspace-h:calc(100dvh-4rem-1rem)] sm:px-3">
        <h1 className="sr-only">{tool.name}</h1>
        {body}
      </div>
    )
  }

  return (
    <div
      className={cn(
        'mx-auto px-4 py-10 sm:px-6 sm:py-14',
        tool.wide ? 'max-w-[1680px]' : 'max-w-6xl',
      )}
    >
      <nav
        aria-label="Breadcrumb"
        className="mb-8 flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400"
      >
        <Link to="/" className="hover:text-purple-600 dark:hover:text-purple-300">
          Tools
        </Link>
        <ChevronRight className="size-3.5" aria-hidden="true" />
        <Link
          to={{ pathname: '/', hash: `#${category.id}` }}
          className="hover:text-purple-600 dark:hover:text-purple-300"
        >
          {category.name}
        </Link>
      </nav>
      <header className="mb-10 flex items-center gap-5">
        <span
          className={cn(
            'grid size-16 shrink-0 place-items-center rounded-2xl ring-1',
            accent[tool.category].iconTile,
          )}
        >
          <Icon className="size-8" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            <span className="text-gradient">{tool.name}</span>
          </h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-300">{tool.description}</p>
        </div>
      </header>
      {/* Outside the leave guard: picking a project is not work that can be lost. */}
      {tool.projects && connection && <ProjectBar tool={tool.slug} />}
      {body}
    </div>
  )
}
