import { useEffect, useRef, useSyncExternalStore } from 'react'
import { projectsChannel } from '@/ai/projects/db'
import {
  currentProjectId,
  projectById,
  startProjects,
  subscribeProjects,
} from '@/ai/projects/store'
import { type Generation, latestRun, loadDraft, saveDraft } from './generations'

/** A pause in typing or clicking before the form is saved. */
const SAVE_DELAY = 600

/**
 * Keeps a tool's form with its open project. Every change is saved to the
 * project after a short pause, whether a run has used it yet or not, and
 * opening the project puts the form back as it was left: its images, every
 * option and the text. A project saved before forms were kept gets the form
 * of its newest run; a new, empty project (the one a first run starts) takes
 * the form as it is. Starting a new project from an open one (New, or the
 * open one deleted) empties the form: `reset` puts every input back to its
 * default.
 *
 * `form` must keep its identity while nothing in it changes (useMemo).
 */
export function useProjectForm<T>(
  tool: string,
  form: T,
  apply: (form: T) => void,
  applyRun: (run: Generation) => Promise<void> | void,
  reset: () => void,
) {
  useEffect(startProjects, [])
  const projectId = useSyncExternalStore(subscribeProjects, () => currentProjectId(tool))
  const latest = useRef({ form, apply, applyRun, reset })
  latest.current = { form, apply, applyRun, reset }
  /** The project open at the last render; undefined before the first. */
  const opened = useRef<string | null | undefined>(undefined)
  /** The project the form belongs to; undefined until the first one is read. */
  const owner = useRef<string | null | undefined>(undefined)
  const pending = useRef<{ projectId: string; form: T } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const flush = useRef(() => {
    window.clearTimeout(timer.current)
    const next = pending.current
    pending.current = null
    if (next) void saveDraft(tool, next.projectId, next.form)
  }).current

  // Opening a project: the last change of the one before is saved first.
  useEffect(() => {
    flush()
    const before = opened.current
    opened.current = projectId
    owner.current = undefined
    if (!projectId) {
      owner.current = null
      // A new project from an open one starts from an empty form.
      if (before) latest.current.reset()
      return
    }
    let stale = false
    const own = () => {
      if (!stale) owner.current = projectId
    }
    ;(async () => {
      const saved = await loadDraft(tool, projectId)
      if (stale) return
      if (saved) {
        latest.current.apply(saved as T)
        return own()
      }
      // Nothing run in it yet: it takes this form.
      if (!projectById(projectId)?.runs) {
        own()
        return saveDraft(tool, projectId, latest.current.form)
      }
      const run = await latestRun(tool, projectId)
      if (stale) return
      if (run) await latest.current.applyRun(run)
      own()
    })().catch(own)
    return () => {
      stale = true
    }
  }, [tool, projectId, flush])

  // A change: saved to the project the form belongs to, once it has been put back.
  useEffect(() => {
    const id = owner.current
    if (!id) return
    pending.current = { projectId: id, form }
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(flush, SAVE_DELAY)
  }, [form, flush])

  // Sync brought this project's form from another device: shown, unless a change here waits.
  useEffect(
    () =>
      projectsChannel.listen((message) => {
        const id = owner.current
        if (message.kind !== 'sync' || !id || !message.changes.drafts?.includes(id)) return
        if (pending.current) return
        void loadDraft(tool, id).then((saved) => {
          if (saved && owner.current === id && !pending.current) latest.current.apply(saved as T)
        })
      }),
    [tool],
  )

  // Leaving the tool or the page: nothing typed is lost.
  useEffect(() => {
    window.addEventListener('pagehide', flush)
    return () => {
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])
}
