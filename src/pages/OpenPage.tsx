import { FileQuestion, LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { formatBytes } from '@/lib/format'
import { setPendingFiles } from '@/lib/pendingFile'
import { ToolCard } from '@/pages/home/ToolCard'
import { openedFiles } from '@/pwa/openedFiles'
import { toolsForFiles } from '@/tools/registry'
import type { ToolDefinition } from '@/tools/types'

/**
 * Where the installed app lands when files are opened with it or shared to
 * it. With one fitting tool it goes straight there; otherwise it asks which.
 */
export function OpenPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const [files, setFiles] = useState<File[]>()
  const fromShare = params.get('source') === 'share'

  useEffect(() => {
    let active = true
    openedFiles(fromShare).then((list) => {
      if (!active) return
      const fitting = toolsForFiles(list)
      if (list.length > 0 && fitting.length === 1) {
        setPendingFiles(list)
        navigate(`/tools/${fitting[0].slug}`, { replace: true })
      } else {
        setFiles(list)
      }
    })
    return () => {
      active = false
    }
  }, [fromShare, navigate])

  if (!files) {
    return (
      <div className="grid place-items-center px-4 py-32 text-zinc-500">
        <LoaderCircle className="size-6 animate-spin text-purple-500" aria-hidden="true" />
        <p className="mt-3 text-sm">Opening your files…</p>
      </div>
    )
  }

  const fitting = toolsForFiles(files)
  const many = files.length > 1
  const total = files.reduce((sum, file) => sum + file.size, 0)

  if (files.length === 0 || fitting.length === 0) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center px-4 py-32 text-center">
        <FileQuestion className="size-8 text-zinc-400" aria-hidden="true" />
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">
          {files.length === 0 ? 'No files received' : 'No tool takes these files together'}
        </h1>
        <p className="mt-3 text-zinc-500">
          {files.length === 0
            ? 'Open or share files with WebMedia, or drop them on a tool.'
            : 'Try images, videos or audio files on their own.'}
        </p>
        <Link
          to="/"
          className="mt-8 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-700 dark:bg-white dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          Back to all tools
        </Link>
      </div>
    )
  }

  const open = (tool: ToolDefinition) => setPendingFiles(tool.multiple ? files : files.slice(0, 1))

  return (
    <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Open with</h1>
      <p className="mt-2 text-zinc-500">
        {many ? `${files.length} files` : files[0].name} · {formatBytes(total)}
      </p>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fitting.map((tool) => (
          // The card is a link: hand the files over before it navigates.
          <li key={tool.slug} onClickCapture={() => open(tool)}>
            <ToolCard tool={tool} />
            {many && !tool.multiple && (
              <p className="mt-2 px-1 text-xs text-zinc-500">Opens the first file only.</p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
