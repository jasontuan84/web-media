import { ChevronRight } from 'lucide-react'
import { lazy, Suspense, useMemo } from 'react'
import { Link, useParams } from 'react-router'
import { accent } from '@/components/ui/accent'
import { cn } from '@/lib/cn'
import { categories } from '@/tools/categories'
import { getTool } from '@/tools/registry'
import { NotFoundPage } from '../NotFoundPage'

export function ToolPage() {
  const { slug = '' } = useParams()
  const tool = getTool(slug)
  const ToolComponent = useMemo(() => (tool ? lazy(tool.load) : null), [tool])

  if (!tool || !ToolComponent) return <NotFoundPage />

  const category = categories[tool.category]
  const Icon = tool.icon

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-1 text-sm text-zinc-500">
        <Link to="/" className="hover:text-zinc-900 dark:hover:text-zinc-100">
          Tools
        </Link>
        <ChevronRight className="size-3.5" aria-hidden="true" />
        <Link
          to={{ pathname: '/', hash: `#${category.id}` }}
          className="hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          {category.name}
        </Link>
      </nav>
      <header className="mb-8 flex items-center gap-4">
        <span
          className={cn(
            'grid size-12 place-items-center rounded-2xl ring-1',
            accent[tool.category].iconTile,
          )}
        >
          <Icon className="size-6" aria-hidden="true" />
        </span>
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{tool.name}</h1>
          <p className="text-zinc-500">{tool.description}</p>
        </div>
      </header>
      <Suspense
        fallback={<div className="h-64 animate-pulse rounded-2xl bg-zinc-100 dark:bg-zinc-900" />}
      >
        <ToolComponent />
      </Suspense>
    </div>
  )
}
