import {
  Check,
  CircleAlert,
  Download,
  FolderOpen,
  LayoutGrid,
  LoaderCircle,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  deleteProject,
  exportProject,
  MAX_NAME,
  openProject,
  renameProject,
  useProjectsState,
} from '@/ai/projects/store'
import { Button } from '@/components/ui/Button'
import { formatBytes } from '@/lib/format'

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`

/**
 * The project the tool's runs are saved in: pick another, start a new one,
 * rename, export or delete it. Sits above an AI image tool. The open project
 * is also in the address (?project=…), so a project can be bookmarked.
 */
export function ProjectBar({ tool }: { tool: string }) {
  const state = useProjectsState()
  const [params, setParams] = useSearchParams()
  const list = state.projects.filter((p) => p.tool === tool)
  const currentId = state.current[tool] ?? null
  const project = currentId ? list.find((p) => p.id === currentId) : undefined
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null)
  const [error, setError] = useState<string | null>(null)

  // A link with ?project=… opens that project.
  const asked = useRef(params.get('project'))
  useEffect(() => {
    if (asked.current) openProject(tool, asked.current)
  }, [tool])

  // The address follows the open project, without adding history entries.
  useEffect(() => {
    if (state.status !== 'ready') return
    const shown = params.get('project')
    if ((shown ?? null) === currentId) return
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (currentId) next.set('project', currentId)
        else next.delete('project')
        return next
      },
      { replace: true },
    )
  }, [state.status, currentId, params, setParams])

  async function run(kind: 'export' | 'delete', action: () => Promise<void>) {
    setBusy(kind)
    setError(null)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  if (state.status === 'error') {
    return (
      <p className="glass mb-6 flex items-start gap-2 rounded-2xl px-4 py-3 text-sm text-amber-800 dark:text-amber-200">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          Projects can’t be saved in this browser ({state.error}). Results stay until you reload
          the page; download what you want to keep.
        </span>
      </p>
    )
  }

  return (
    <section
      aria-label="Project"
      className="glass mb-6 flex flex-col gap-3 rounded-2xl px-3 py-2.5 sm:flex-row sm:items-center sm:px-4"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <FolderOpen className="size-5 shrink-0 text-purple-500" aria-hidden="true" />
        {editing && project ? (
          <RenameField
            name={project.name}
            onDone={(name) => {
              setEditing(false)
              if (name === null) return
              renameProject(project.id, name).catch((e) => setError(String(e)))
            }}
          />
        ) : (
          <>
            <label htmlFor={`project-${tool}`} className="sr-only">
              Project
            </label>
            <select
              id={`project-${tool}`}
              value={currentId ?? ''}
              disabled={state.status === 'loading'}
              onChange={(event) => openProject(tool, event.target.value || null)}
              className="h-9 max-w-full min-w-0 flex-1 truncate rounded-xl border border-zinc-200 bg-white/70 px-3 text-sm font-semibold outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/15 sm:max-w-sm dark:border-white/10 dark:bg-black/20"
            >
              <option value="">
                {currentId ? '+ New project' : 'New project (saved at the first run)'}
              </option>
              {list.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            {project && (
              <button
                type="button"
                onClick={() => setEditing(true)}
                title="Rename this project"
                className="grid size-8 shrink-0 place-items-center rounded-lg text-zinc-500 transition hover:bg-purple-500/10 hover:text-purple-700 dark:text-zinc-400 dark:hover:text-purple-200"
              >
                <Pencil className="size-4" aria-hidden="true" />
                <span className="sr-only">Rename</span>
              </button>
            )}
          </>
        )}
        <p
          className="hidden truncate text-xs text-zinc-500 tabular-nums lg:block dark:text-zinc-400"
          aria-live="polite"
        >
          {state.status === 'loading'
            ? 'Loading projects…'
            : project
              ? `${plural(project.runs, 'run')} · ${plural(project.images, 'image')} · ${formatBytes(project.bytes)} · saved in this browser`
              : 'Runs are saved in this browser, in a project.'}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {project && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => openProject(tool, null)}
            title="Start a new project; this one stays saved"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span className="max-sm:sr-only">New</span>
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={!project || !project.runs || busy !== null}
          onClick={() => project && run('export', () => exportProject(project.id))}
          title="Download the project as one .zip file: images, prompts and settings. Import it on the Projects page."
        >
          {busy === 'export' ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Download className="size-4" aria-hidden="true" />
          )}
          <span className="max-sm:sr-only">Export</span>
        </Button>
        {project && (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy !== null}
            onClick={() => {
              if (
                window.confirm(
                  `Delete “${project.name}” and its ${plural(project.images, 'image')}? This can’t be undone.`,
                )
              ) {
                void run('delete', () => deleteProject(project.id))
              }
            }}
            title="Delete this project and its images"
          >
            <Trash2 className="size-4" aria-hidden="true" />
            <span className="sr-only">Delete project</span>
          </Button>
        )}
        <Link
          to={{ pathname: '/projects', search: `?tool=${tool}` }}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-zinc-600 transition hover:bg-purple-500/10 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200"
          title="All saved projects"
        >
          <LayoutGrid className="size-4" aria-hidden="true" />
          <span className="max-sm:sr-only">All projects</span>
        </Link>
      </div>

      {(error || state.saveError) && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-red-500/10 px-3 py-2 text-xs text-red-700 sm:basis-full dark:text-red-300"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {error ?? state.saveError}
        </p>
      )}
    </section>
  )
}

function RenameField({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(name)
  return (
    <form
      className="flex min-w-0 flex-1 items-center gap-1"
      onSubmit={(event) => {
        event.preventDefault()
        onDone(value)
      }}
    >
      <label htmlFor="project-name" className="sr-only">
        Project name
      </label>
      <input
        id="project-name"
        // biome-ignore lint/a11y/noAutofocus: opened by the Rename button, to type at once
        autoFocus
        value={value}
        maxLength={MAX_NAME}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onDone(null)
        }}
        onFocus={(event) => event.target.select()}
        className="h-9 min-w-0 flex-1 rounded-xl border border-purple-400 bg-white/70 px-3 text-sm font-semibold ring-4 ring-purple-500/15 outline-none sm:max-w-sm dark:bg-black/20"
      />
      <button
        type="submit"
        title="Save the name"
        className="grid size-8 place-items-center rounded-lg text-purple-700 hover:bg-purple-500/10 dark:text-purple-200"
      >
        <Check className="size-4" aria-hidden="true" />
        <span className="sr-only">Save</span>
      </button>
      <button
        type="button"
        onClick={() => onDone(null)}
        title="Keep the old name"
        className="grid size-8 place-items-center rounded-lg text-zinc-500 hover:bg-purple-500/10"
      >
        <X className="size-4" aria-hidden="true" />
        <span className="sr-only">Cancel</span>
      </button>
    </form>
  )
}
