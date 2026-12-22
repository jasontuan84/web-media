import {
  Check,
  ChevronDown,
  CircleAlert,
  Copy,
  Download,
  LoaderCircle,
  Pencil,
  Plus,
  Save,
  Search,
  Trash2,
  Upload,
  Workflow,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import {
  createProject,
  deleteProject,
  exportProject,
  importProject,
  MAX_NAME,
  openProject,
  renameProject,
  useProjectsState,
} from '@/ai/projects/store'
import { cn } from '@/lib/cn'
import { useSyncMark, worstMark } from '@/sync/engine'
import { SyncMark } from '@/sync/SyncMark'
import { saveDraft } from '../prompt/generations'

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`

function ago(at: number): string {
  const minutes = Math.round((Date.now() - at) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.round(minutes / 60)} h ago`
  return new Date(at).toLocaleDateString()
}

interface Props {
  tool: string
  /** The workflow as it is now, to save. */
  form: unknown
  /** Nodes on the canvas: an empty, unsaved canvas has nothing to lose. */
  nodeCount: number
  toast: (message: string) => void
}

/**
 * The workflows of this browser: each is a project of the tool, holding the
 * canvas and the runs made from it. Save names and keeps a new one at once,
 * without waiting for a run; after that every change is saved by itself.
 */
export function WorkflowBar({ tool, form, nodeCount, toast }: Props) {
  const state = useProjectsState()
  const [params, setParams] = useSearchParams()
  const list = state.projects.filter((p) => p.tool === tool)
  const currentId = state.current[tool] ?? null
  const project = currentId ? list.find((p) => p.id === currentId) : undefined
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<'export' | 'delete' | 'save' | 'import' | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const unsaved = !project && nodeCount > 0

  // A link with ?project=… opens that workflow.
  const asked = useRef(params.get('project'))
  useEffect(() => {
    if (asked.current) openProject(tool, asked.current)
  }, [tool])

  // The address follows the open workflow, without adding history entries.
  useEffect(() => {
    if (state.status !== 'ready') return
    if ((params.get('project') ?? null) === currentId) return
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

  // The list closes on a click outside it or on Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (!panel.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  /** Leaving a canvas that was never saved loses it: asked first. */
  const mayLeave = () =>
    !unsaved || window.confirm('This workflow is not saved. Leave it and lose its nodes?')

  function askName(title: string, fallback: string): string | null {
    const name = window.prompt(title, fallback)
    if (name === null) return null
    return name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) || fallback
  }

  async function save() {
    if (!project) {
      const name = askName('Name this workflow', 'Untitled workflow')
      if (name === null) return
      // Opened at once; an empty project takes the canvas as it is.
      createProject(tool, name)
      toast(`Saved “${name}”. From now on every change is saved by itself.`)
      return
    }
    setBusy('save')
    try {
      await saveDraft(tool, project.id, form)
      toast(`Saved “${project.name}”.`)
    } finally {
      setBusy(null)
    }
  }

  function saveCopy() {
    const name = askName(
      'Name the copy. It starts without the runs of this workflow.',
      `${project?.name ?? 'Untitled workflow'} copy`,
    )
    if (name === null) return
    createProject(tool, name)
    toast(`Saved a copy as “${name}” and opened it.`)
  }

  function rename() {
    if (!project) return
    const name = askName('Rename this workflow', project.name)
    if (name !== null) renameProject(project.id, name).catch((e) => toast(String(e)))
  }

  async function remove() {
    if (!project) return
    if (
      !window.confirm(
        `Delete the workflow “${project.name}” and its ${plural(project.images, 'image')}? This can’t be undone.`,
      )
    )
      return
    setBusy('delete')
    try {
      await deleteProject(project.id)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  async function exportIt() {
    if (!project) return
    setBusy('export')
    try {
      await exportProject(project.id)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  /** Adds a workflow from a file Export wrote, and opens it. */
  async function importIt(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = ''
    if (!file || !mayLeave()) return
    setBusy('import')
    try {
      const project = await importProject(file, [tool])
      openProject(tool, project.id)
      toast(`Imported “${project.name}”.`)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  if (state.status === 'error')
    return (
      <p className="flex items-start gap-2 rounded-2xl border border-amber-300/50 bg-amber-100/40 px-4 py-2.5 text-sm text-amber-800 dark:bg-amber-300/10 dark:text-amber-200">
        <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        Workflows can’t be saved in this browser ({state.error}). Download what you want to keep.
      </p>
    )

  const q = query.trim().toLowerCase()
  const shown = list.filter((p) => !q || p.name.toLowerCase().includes(q))
  const iconButton =
    'inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-zinc-600 hover:bg-purple-500/10 hover:text-purple-700 disabled:opacity-40 dark:text-zinc-300 dark:hover:text-purple-200'

  return (
    <section
      aria-label="Workflow"
      className="dark:bg-night-900 flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 bg-white px-2.5 py-2 dark:border-white/10"
    >
      <div ref={panel} className="relative min-w-0">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-haspopup="dialog"
          disabled={state.status === 'loading'}
          className="flex h-9 max-w-[min(420px,70vw)] min-w-0 items-center gap-2 rounded-xl border border-zinc-200 px-3 text-sm font-semibold hover:border-purple-300 dark:border-white/10"
        >
          <Workflow className="size-4 shrink-0 text-purple-500" aria-hidden="true" />
          <span className="truncate">{project ? project.name : 'Unsaved workflow'}</span>
          {project && <WorkflowMark id={project.id} />}
          <ChevronDown className="size-4 shrink-0 text-zinc-400" aria-hidden="true" />
        </button>
        {open && (
          <div
            role="dialog"
            aria-label="Your workflows"
            className="dark:bg-night-800 absolute top-full left-0 z-40 mt-1.5 w-[360px] max-w-[90vw] overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl dark:border-white/10"
          >
            <div className="border-b border-zinc-200 p-2 dark:border-white/10">
              <label className="flex h-9 items-center gap-2 rounded-xl border border-zinc-200 px-2.5 dark:border-white/10">
                <Search className="size-4 text-zinc-400" aria-hidden="true" />
                <input
                  // biome-ignore lint/a11y/noAutofocus: the list opens to be searched.
                  autoFocus
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={`Search ${plural(list.length, 'workflow')}`}
                  aria-label="Search workflows"
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                />
              </label>
            </div>
            <ul className="max-h-80 overflow-y-auto p-1.5">
              <li>
                <button
                  type="button"
                  onClick={() => {
                    if (!mayLeave()) return
                    openProject(tool, null)
                    setOpen(false)
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-sm font-semibold text-purple-700 hover:bg-purple-500/10 dark:text-purple-300"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  New workflow
                </button>
              </li>
              {shown.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => {
                      if (p.id !== currentId && !mayLeave()) return
                      openProject(tool, p.id)
                      setOpen(false)
                    }}
                    aria-current={p.id === currentId}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-purple-500/10',
                      p.id === currentId && 'bg-purple-500/10',
                    )}
                  >
                    <span className="grid size-4 shrink-0 place-items-center">
                      {p.id === currentId && <Check className="size-4 text-purple-500" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{p.name}</span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                        {ago(p.updatedAt)} · {plural(p.runs, 'run')} · {plural(p.images, 'image')}
                      </span>
                    </span>
                    <WorkflowMark id={p.id} />
                  </button>
                </li>
              ))}
              {!shown.length && (
                <li className="px-2.5 py-3 text-sm text-zinc-500">
                  {list.length ? 'No workflow matches that search.' : 'No saved workflows yet.'}
                </li>
              )}
            </ul>
          </div>
        )}
      </div>

      <p className="hidden text-xs text-zinc-500 md:block dark:text-zinc-400" aria-live="polite">
        {state.status === 'loading'
          ? 'Loading workflows…'
          : project
            ? `Saved automatically · ${plural(project.runs, 'run')} · ${plural(project.images, 'image')}`
            : unsaved
              ? 'Not saved yet'
              : 'Add nodes, then Save to keep the workflow'}
      </p>

      <div className="ml-auto flex flex-wrap items-center gap-0.5">
        <button
          type="button"
          onClick={() => {
            if (!mayLeave()) return
            openProject(tool, null)
          }}
          disabled={!project && !nodeCount}
          className={iconButton}
          title="Start an empty workflow; this one stays saved"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span className="max-sm:sr-only">New</span>
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={busy !== null || (!project && !nodeCount)}
          className={cn(
            iconButton,
            unsaved && 'bg-purple-600 text-white hover:bg-purple-700 hover:text-white',
          )}
          title={
            project
              ? 'Save now (changes are also saved by themselves)'
              : 'Name and save this workflow'
          }
        >
          {busy === 'save' ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Save className="size-4" aria-hidden="true" />
          )}
          <span className="max-sm:sr-only">Save</span>
        </button>
        <button
          type="button"
          onClick={saveCopy}
          disabled={!nodeCount}
          className={iconButton}
          title="Save the canvas as a new workflow, without the runs"
        >
          <Copy className="size-4" aria-hidden="true" />
          <span className="max-lg:sr-only">Save as copy</span>
        </button>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          disabled={busy !== null}
          className={iconButton}
          title="Open a workflow from a .webmedia.zip file made with Export"
        >
          {busy === 'import' ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Upload className="size-4" aria-hidden="true" />
          )}
          <span className="sr-only">Import</span>
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".zip,application/zip"
          hidden
          onChange={(event) => void importIt(event.target.files?.[0])}
        />
        {project && (
          <>
            <button type="button" onClick={rename} className={iconButton} title="Rename">
              <Pencil className="size-4" aria-hidden="true" />
              <span className="sr-only">Rename</span>
            </button>
            <button
              type="button"
              onClick={() => void exportIt()}
              disabled={busy !== null || !project.runs}
              className={iconButton}
              title="Download as one .zip file with its runs; open it again with Import"
            >
              {busy === 'export' ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              <span className="sr-only">Export</span>
            </button>
            <button
              type="button"
              onClick={() => void remove()}
              disabled={busy !== null}
              className={cn(iconButton, 'hover:bg-rose-500/10 hover:text-rose-600')}
              title="Delete this workflow and its images"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              <span className="sr-only">Delete</span>
            </button>
          </>
        )}
      </div>
    </section>
  )
}

/** A workflow is synced when its record and its canvas both are. */
function WorkflowMark({ id }: { id: string }) {
  const record = useSyncMark('projects.projects', id)
  const canvas = useSyncMark('projects.drafts', id)
  return <SyncMark mark={worstMark(record, canvas)} />
}
