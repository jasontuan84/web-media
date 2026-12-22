import { Search } from 'lucide-react'
import { useDeferredValue, useState } from 'react'
import { useFalConnection } from '@/ai/fal/connection'
import { mimeOf } from '@/lib/mime'
import { usePendingFile } from '@/lib/pendingFile'
import { categories, visibleCategories } from '@/tools/categories'
import { categoryForFile, searchTools, tools, toolsIn } from '@/tools/registry'
import { CategorySection } from './CategorySection'
import { Hero } from './Hero'

export function HomePage() {
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const file = usePendingFile()
  const fileCategory = file ? categoryForFile(file) : undefined
  const searching = deferredQuery.trim().length > 0
  const aiConnected = !!useFalConnection()

  return (
    <>
      <Hero />

      <div className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">All tools</h2>
            <p className="text-sm text-zinc-500">
              Pick a tool, or drop a file above to see what fits.
            </p>
          </div>
          {tools.length > 0 && (
            <label className="relative block sm:w-72">
              <span className="sr-only">Search tools</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-zinc-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search tools"
                className="glass h-10 w-full rounded-xl pr-3 pl-9 text-sm transition outline-none placeholder:text-zinc-400 focus:border-zinc-400 focus:ring-4 focus:ring-zinc-900/5 dark:border-zinc-800 dark:bg-zinc-900 dark:focus:border-zinc-600 dark:focus:ring-white/5"
              />
            </label>
          )}
        </div>

        <div className="grid gap-8">
          {visibleCategories(aiConnected).map((id) => (
            <CategorySection
              key={id}
              category={categories[id]}
              tools={searchTools(deferredQuery, toolsIn(id, aiConnected))}
              fileType={file ? mimeOf(file) : undefined}
              highlighted={fileCategory === id}
              searching={searching}
            />
          ))}
        </div>
      </div>
    </>
  )
}
