import {
  CircleAlert,
  Download,
  FolderOpen,
  HardDrive,
  LoaderCircle,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import {
  deleteProject,
  exportProject,
  importProject,
  type Project,
  type StorageInfo,
  storageInfo,
  useCover,
  useProjectsState,
} from '@/ai/projects/store'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import { getTool, tools } from '@/tools/registry'

const projectTools = tools.filter((t) => t.projects)

const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

export function ProjectsPage() {
  const state = useProjectsState()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const filter = params.get('tool') ?? ''
  const [query, setQuery] = useState('')
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [storage, setStorage] = useState<StorageInfo>({})
  const fileInput = useRef<HTMLInputElement>(null)

  // Usage changes with every save, delete and import.
  const totalBytes = state.projects.reduce((sum, p) => sum + p.bytes, 0)
  useEffect(() => {
    void totalBytes
    storageInfo().then(setStorage, () => {})
  }, [totalBytes])

  const q = query.trim().toLowerCase()
  const shown = state.projects.filter(
    (p) => (!filter || p.tool === filter) && (!q || p.name.toLowerCase().includes(q)),
  )

  async function onImport(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setImporting(true)
    setError(null)
    try {
      const project = await importProject(file, projectTools.map((t) => t.slug))
      navigate(`/tools/${project.tool}?project=${project.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setImporting(false)
      if (fileInput.current) fileInput.current.value = ''
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            <span className="text-gradient">Projects</span>
          </h1>
          <p className="mt-1 text-zinc-600 dark:text-zinc-300">
            Runs of the AI image tools, saved in this browser. Open one to see its results and
            keep working on it.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <input
            ref={fileInput}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(event) => void onImport(event.target.files)}
          />
          <Button
            onClick={() => fileInput.current?.click()}
            disabled={importing || state.status !== 'ready'}
            title="Add a project from a .zip file exported by WebMedia"
          >
            {importing ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="size-4" aria-hidden="true" />
            )}
            Import
          </Button>
        </div>
      </header>

      <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
        <nav aria-label="Filter by tool" className="flex flex-wrap gap-2">
          {[{ slug: '', name: 'All' }, ...projectTools].map((t) => (
            <button
              key={t.slug}
              type="button"
              aria-pressed={filter === t.slug}
              onClick={() =>
                setParams(
                  (prev) => {
                    const next = new URLSearchParams(prev)
                    if (t.slug) next.set('tool', t.slug)
                    else next.delete('tool')
                    return next
                  },
                  { replace: true },
                )
              }
              className={cn(
                'rounded-full px-3.5 py-1.5 text-sm font-medium transition',
                filter === t.slug
                  ? 'bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-md shadow-purple-500/30'
                  : 'glass text-zinc-600 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200',
              )}
            >
              {t.name}
            </button>
          ))}
        </nav>
        <label className="relative sm:ml-auto sm:w-64">
          <span className="sr-only">Search projects</span>
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-zinc-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search by name"
            className="h-10 w-full rounded-xl border border-zinc-200 bg-white/70 pr-3 pl-9 text-sm outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 dark:border-white/10 dark:bg-black/20"
          />
        </label>
      </div>

      <p className="mt-3 flex items-center gap-2 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
        <HardDrive className="size-3.5" aria-hidden="true" />
        {state.projects.length} {state.projects.length === 1 ? 'project' : 'projects'},{' '}
        {formatBytes(totalBytes)} of images
        {storage.quota ? ` · ${formatBytes(storage.quota)} available to this site` : ''}
        {storage.persisted === false ? ' · may be cleared when the disk runs low' : ''} ·{' '}
        <Link to="/settings#storage" className="underline decoration-dotted hover:text-purple-600">
          Storage settings
        </Link>
      </p>

      {(error || state.error) && (
        <p
          role="alert"
          className="mt-4 flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-sm text-red-700 dark:text-red-300"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {error ?? `Projects can’t be read in this browser: ${state.error}`}
        </p>
      )}

      {state.status === 'loading' ? (
        <div className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="glass h-72 animate-pulse rounded-3xl" />
          ))}
        </div>
      ) : shown.length === 0 ? (
        <div className="mt-6 flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-zinc-300/70 px-6 py-14 text-center dark:border-white/10">
          <FolderOpen className="size-10 text-zinc-400" aria-hidden="true" />
          <p className="font-medium">
            {state.projects.length ? 'No project matches' : 'No projects yet'}
          </p>
          <p className="max-w-md text-sm text-zinc-500 dark:text-zinc-400">
            {state.projects.length
              ? 'Try another tool or name.'
              : 'Run an AI image tool, such as Prompt to Image, Photo Remix or Character Create: the first run starts a project, saved here.'}
          </p>
          {!state.projects.length && (
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {projectTools.map((t) => (
                <Link
                  key={t.slug}
                  to={`/tools/${t.slug}`}
                  className="glass rounded-full px-3.5 py-1.5 text-sm font-medium text-purple-700 transition hover:bg-purple-500/10 dark:text-purple-200"
                >
                  {t.name}
                </Link>
              ))}
            </div>
          )}
        </div>
      ) : (
        <ul className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {shown.map((project) => (
            <li key={project.id}>
              <ProjectCard project={project} onError={setError} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ProjectCard({
  project,
  onError,
}: {
  project: Project
  onError: (message: string | null) => void
}) {
  const cover = useCover(project.id)
  const tool = getTool(project.tool)
  const Icon = tool?.icon ?? FolderOpen
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null)
  const href = `/tools/${project.tool}?project=${project.id}`

  async function run(kind: 'export' | 'delete', action: () => Promise<void>) {
    setBusy(kind)
    onError(null)
    try {
      await action()
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e))
      setBusy(null)
      return
    }
    setBusy(null)
  }

  return (
    <article className="glass group flex h-full flex-col overflow-hidden rounded-3xl">
      <Link to={href} className="relative block aspect-[3/4] overflow-hidden bg-zinc-900/5 dark:bg-black/30">
        {cover ? (
          <img
            src={cover}
            alt=""
            className="absolute inset-0 size-full object-cover transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <span className="grid size-full place-items-center text-zinc-400">
            <Icon className="size-12" aria-hidden="true" />
          </span>
        )}
        <span className="absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur">
          <Icon className="size-3.5" aria-hidden="true" />
          {tool?.name ?? project.tool}
        </span>
      </Link>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h2 className="truncate font-semibold" title={project.name}>
          <Link to={href} className="hover:text-purple-700 dark:hover:text-purple-200">
            {project.name}
          </Link>
        </h2>
        <p className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
          {project.runs} {project.runs === 1 ? 'run' : 'runs'} · {project.images}{' '}
          {project.images === 1 ? 'image' : 'images'} · {formatBytes(project.bytes)}
        </p>
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          Edited {dateFormat.format(project.updatedAt)}
        </p>
        <div className="mt-auto flex items-center gap-1 pt-3">
          <Link
            to={href}
            className="btn-glow inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold"
          >
            <FolderOpen className="size-4" aria-hidden="true" />
            Open
          </Link>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto"
            disabled={!project.runs || busy !== null}
            onClick={() => void run('export', () => exportProject(project.id))}
            title="Download as one .zip file"
          >
            {busy === 'export' ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            <span className="sr-only">Export</span>
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => {
              if (
                window.confirm(
                  `Delete “${project.name}” and its ${project.images} ${project.images === 1 ? 'image' : 'images'}? This can’t be undone.`,
                )
              ) {
                void run('delete', () => deleteProject(project.id))
              }
            }}
            title="Delete this project and its images"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span className="sr-only">Delete</span>
          </Button>
        </div>
      </div>
    </article>
  )
}
