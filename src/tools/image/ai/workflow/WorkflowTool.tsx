import { ClipboardPaste, Expand, LayoutTemplate, Plus, Redo2, Shrink, Undo2 } from 'lucide-react'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useToolService } from '@/ai/connections'
import { createProject, currentProjectId, subscribeProjects } from '@/ai/projects/store'
import { useLeaveWarning } from '@/components/tool/LeaveGuard'
import { FULLSCREEN_CLASS, useFullscreen } from '@/hooks/useFullscreen'
import { cn } from '@/lib/cn'
import { cancel, type Generation, useGenerations } from '../prompt/generations'
import { prepareReference } from '../prompt/references'
import { useProjectForm } from '../prompt/useProjectForm'
import { REMIX_REFERENCE_SIDE } from '../remix/recipe'
import { Canvas, type View } from './Canvas'
import { copyNodes, hasCopy, pasteNodes } from './clipboard'
import {
  cloneNodes,
  EMPTY_WORKFLOW,
  liveWorkflow,
  removeNodes,
  sanitizeWorkflow,
  type Workflow,
  type WorkflowNode,
} from './graph'
import {
  frameAround,
  isGroup,
  measureOnPage,
  membersOf,
  parentsOf,
  raise,
  settleParents,
  withMembers,
} from './group'
import { Inspector } from './Inspector'
import { LibraryDialog } from './LibraryDialog'
import { knownTypes, makeNode, titleOf } from './nodes'
import { runGenerate, TOOL, WorkflowError } from './run'
import { SidePanel } from './SidePanel'
import { TemplatesDialog } from './TemplatesDialog'
import {
  builtInTemplates,
  deleteTemplate,
  loadTemplates,
  placeTemplate,
  saveTemplate,
  type Template,
} from './templates'
import { WorkflowBar } from './WorkflowBar'

interface Form {
  workflow: Workflow
  view: View
}

const START_VIEW: View = { x: 40, y: 40, zoom: 1 }
const HISTORY = 60

/**
 * Adds a group frame on top, around some nodes: those not inside another of
 * the framed nodes go into it, whatever group they were in (an outer group
 * the new frame sits in takes the frame itself).
 */
function framed(w: Workflow, group: WorkflowNode, ids: Set<string>): Workflow {
  return {
    ...w,
    nodes: [
      ...w.nodes.map((n) =>
        ids.has(n.id) && !(n.parent && ids.has(n.parent)) ? { ...n, parent: group.id } : n,
      ),
      group,
    ],
  }
}

/** A short id, unique within a workflow. */
const newId = () => Math.random().toString(36).slice(2, 10)

/**
 * Image Workflow: the AI image tools as nodes on a canvas. Wire images and
 * text into a tool, the tool into Generate, and press Run on Generate.
 */
export default function WorkflowTool() {
  const service = useToolService(TOOL)
  const generations = useGenerations(TOOL)
  // A saved workflow saves itself; nodes on an unsaved canvas are lost on leaving.
  const savedId = useSyncExternalStore(subscribeProjects, () => currentProjectId(TOOL))
  const [workflow, setWorkflowState] = useState<Workflow>(EMPTY_WORKFLOW)
  useLeaveWarning(!savedId && workflow.nodes.length > 0)
  const [view, setViewState] = useState<View>(START_VIEW)
  const [selection, setSelection] = useState<Set<string>>(new Set())
  const [problems, setProblems] = useState<Record<string, string>>({})
  const [library, setLibrary] = useState(false)
  const [templatesOpen, setTemplatesOpen] = useState(false)
  const fullscreen = useFullscreen()
  /** The workflow as it runs: wires switched off are left out. */
  const live = useMemo(() => liveWorkflow(workflow), [workflow])
  const [templates, setTemplates] = useState<Template[]>(() => [
    ...builtInTemplates,
    ...loadTemplates(),
  ])
  const [message, setMessage] = useState<string>()
  const centerRef = useRef<(() => { x: number; y: number }) | null>(null)
  const pointerRef = useRef<(() => { x: number; y: number } | null) | null>(null)
  const focusRef = useRef<((id: string) => void) | null>(null)
  // How many nodes are copied, to show Paste: the copy itself is kept in clipboard.ts.
  const [copiedCount, setCopiedCount] = useState(0)

  // Undo: snapshots of the workflow, taken at most once per burst of changes.
  const past = useRef<Workflow[]>([])
  const future = useRef<Workflow[]>([])
  const lastSnap = useRef(0)
  const [, setHistoryTick] = useState(0)

  const setWorkflow = useCallback((change: (w: Workflow) => Workflow) => {
    setWorkflowState((w) => {
      const next = change(w)
      if (next === w) return w
      const now = Date.now()
      if (now - lastSnap.current > 500) {
        past.current = [...past.current.slice(-HISTORY + 1), w]
        future.current = []
        setHistoryTick((t) => t + 1)
      }
      lastSnap.current = now
      return next
    })
  }, [])

  const undo = useCallback(() => {
    const previous = past.current.pop()
    if (!previous) return
    setWorkflowState((w) => {
      future.current.push(w)
      return previous
    })
    lastSnap.current = 0
    setHistoryTick((t) => t + 1)
  }, [])

  const redo = useCallback(() => {
    const next = future.current.pop()
    if (!next) return
    setWorkflowState((w) => {
      past.current.push(w)
      return next
    })
    lastSnap.current = 0
    setHistoryTick((t) => t + 1)
  }, [])

  const setView = useCallback((change: (v: View) => View) => setViewState(change), [])

  const toast = useCallback((text: string) => setMessage(text), [])
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(undefined), 4200)
    return () => window.clearTimeout(timer)
  }, [message])

  // Saved with the open project, like the other tools' forms.
  const form = useMemo<Form>(() => ({ workflow, view }), [workflow, view])
  const apply = useCallback((saved: Form) => {
    setWorkflowState(sanitizeWorkflow(saved?.workflow, knownTypes))
    const v = saved?.view
    setViewState(
      v && Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.zoom) ? v : START_VIEW,
    )
    setSelection(new Set())
    setProblems({})
    past.current = []
    future.current = []
  }, [])
  useProjectForm(
    TOOL,
    form,
    apply,
    () => undefined,
    () => apply({ workflow: EMPTY_WORKFLOW, view: START_VIEW }),
  )

  const center = () => centerRef.current?.() ?? { x: 60, y: 60 }

  function addNode(type: string, at?: { x: number; y: number }) {
    const c = at ?? center()
    // Added in the middle, each a little lower than the last, so none hides another.
    const offset = at ? 0 : (workflow.nodes.length % 6) * 24
    const node = makeNode(
      type,
      newId(),
      Math.round(c.x - (at ? 0 : 100) + offset),
      Math.round(c.y - (at ? 0 : 40) + offset),
    )
    setWorkflow((w) => ({ ...w, nodes: [...w.nodes, node] }))
    setSelection(new Set([node.id]))
    setLibrary(false)
    return node
  }

  /** A template just added, waiting for its group frame. */
  const templateFrame = useRef<{ ids: Set<string>; title: string } | null>(null)
  useLayoutEffect(() => {
    const pending = templateFrame.current
    if (!pending) return
    const added = workflow.nodes.filter((n) => pending.ids.has(n.id))
    if (added.length < pending.ids.size) return
    templateFrame.current = null
    // A template that already sits in one group of its own keeps it.
    const own = added.filter(isGroup).find((g) => {
      const inside = membersOf(workflow, g, measureOnPage)
      return added.every((n) => n.id === g.id || inside.has(n.id))
    })
    if (own) {
      setSelection(new Set([own.id]))
      return
    }
    const frame = frameAround(workflow, pending.ids, measureOnPage)
    if (!frame) return
    const group = makeNode('group', newId(), frame.x, frame.y)
    group.title = pending.title
    group.params = { ...group.params, w: frame.w, h: frame.h }
    setWorkflow((w) => framed(w, group, pending.ids))
    setSelection(new Set([group.id]))
  }, [workflow, setWorkflow])

  function addTemplate(template: Template, at?: { x: number; y: number }) {
    const c = at ?? center()
    const part = placeTemplate(
      template,
      { x: Math.round(c.x - 300), y: Math.round(c.y - 150) },
      newId,
    )
    setWorkflow((w) => ({ nodes: [...w.nodes, ...part.nodes], edges: [...w.edges, ...part.edges] }))
    setSelection(new Set(part.nodes.map((n) => n.id)))
    // Framed in a group named after the template, once the cards are drawn and can be measured.
    templateFrame.current = { ids: new Set(part.nodes.map((n) => n.id)), title: template.name }
    setTemplatesOpen(false)
    toast(`Added “${template.name}”. Fill in its images, then press Run on Generate.`)
  }

  const setParams = useCallback(
    (id: string, change: Record<string, unknown>) => {
      setWorkflow((w) => ({
        ...w,
        nodes: w.nodes.map((n) => (n.id === id ? { ...n, params: { ...n.params, ...change } } : n)),
      }))
      setProblems((p) => {
        if (!p[id]) return p
        const { [id]: _gone, ...rest } = p
        return rest
      })
    },
    [setWorkflow],
  )

  const setTitle = useCallback(
    (id: string, title: string) =>
      setWorkflow((w) => ({
        ...w,
        nodes: w.nodes.map((n) => (n.id === id ? { ...n, title: title || undefined } : n)),
      })),
    [setWorkflow],
  )

  async function chooseImage(node: WorkflowNode, file: File) {
    try {
      const image = await prepareReference(file, REMIX_REFERENCE_SIDE)
      setParams(node.id, { image })
    } catch (error) {
      toast(error instanceof Error ? error.message : 'That image could not be read.')
    }
  }

  async function dropFiles(files: File[], at: { x: number; y: number }) {
    for (const [i, file] of files.slice(0, 8).entries()) {
      const node = makeNode('image', newId(), Math.round(at.x + i * 24), Math.round(at.y + i * 24))
      node.title = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || undefined
      setWorkflow((w) => ({ ...w, nodes: [...w.nodes, node] }))
      await chooseImage(node, file)
    }
  }

  const deleteNodes = useCallback(
    (ids: Set<string>) => {
      setWorkflow((w) => removeNodes(w, ids))
      setSelection(new Set())
    },
    [setWorkflow],
  )

  /** A frame around the selected nodes, drawn behind them. */
  function groupNodes(ids: Set<string>) {
    const frame = frameAround(workflow, ids, measureOnPage)
    if (!frame) return
    const group = makeNode('group', newId(), frame.x, frame.y)
    group.params = { ...group.params, w: frame.w, h: frame.h }
    setWorkflow((w) => framed(w, group, ids))
    setSelection(new Set([group.id]))
  }

  /** Takes the frame away; the nodes stay where they are. */
  function ungroup(id: string) {
    const group = workflow.nodes.find((n) => n.id === id)
    const members = group ? membersOf(workflow, group, measureOnPage) : new Set<string>()
    setWorkflow((w) => removeNodes(w, new Set([id])))
    setSelection(members)
  }

  /** The group and everything inside it. */
  function deleteGroup(id: string) {
    const ids = withMembers(workflow, new Set([id]), measureOnPage)
    if (
      ids.size > 1 &&
      !window.confirm(`Delete the group and the ${ids.size - 1} nodes inside it?`)
    )
      return
    deleteNodes(ids)
  }

  function duplicate(selected: Set<string>) {
    // A group is copied with what is inside it.
    const ids = withMembers(workflow, selected, measureOnPage)
    const part = cloneNodes(workflow, ids, { x: 32, y: 32 }, newId)
    setWorkflow((w) => ({ nodes: [...w.nodes, ...part.nodes], edges: [...w.edges, ...part.edges] }))
    setSelection(new Set(part.nodes.map((n) => n.id)))
  }

  function copy(selected: Set<string>, cut = false) {
    // A group is copied with what is inside it.
    const ids = withMembers(workflow, selected, measureOnPage)
    const count = copyNodes(workflow, ids)
    if (!count) return
    setCopiedCount(count)
    if (cut) {
      deleteNodes(ids)
      toast(`Cut ${count === 1 ? '1 node' : `${count} nodes`}. Press ⌘/Ctrl+V to paste.`)
    } else toast(`Copied ${count === 1 ? '1 node' : `${count} nodes`}. Press ⌘/Ctrl+V to paste.`)
  }

  function paste() {
    // Under the mouse when it is over the canvas, else in the middle of the view.
    const at =
      pointerRef.current?.() ??
      (() => {
        const c = center()
        return { x: c.x - 100, y: c.y - 60 }
      })()
    const part = pasteNodes({ x: Math.round(at.x), y: Math.round(at.y) }, newId)
    if (!part) return
    setWorkflow((w) => ({ nodes: [...w.nodes, ...part.nodes], edges: [...w.edges, ...part.edges] }))
    setSelection(new Set(part.nodes.map((n) => n.id)))
  }

  function saveAsTemplate(selected: Set<string>) {
    const ids = withMembers(workflow, selected, measureOnPage)
    const first = workflow.nodes.find((n) => selected.has(n.id))
    const name = window.prompt('Name the template', first ? titleOf(first) : 'My template')
    if (name === null) return
    const template = saveTemplate(name, workflow, ids)
    setTemplates([...builtInTemplates, ...loadTemplates()])
    toast(`Saved “${template.name}” in Templates, under My templates. Images are not kept.`)
  }

  async function run(node: WorkflowNode) {
    if (!service.service || !service.key) {
      toast('Connect an AI service in Settings first.')
      return
    }
    setProblems({})
    try {
      // A first run keeps the workflow too, under a name to change later.
      if (!currentProjectId(TOOL)) createProject(TOOL, 'Untitled workflow')
      await runGenerate(live, node, generations, {
        service: service.service,
        key: service.key,
      })
      // The new result goes on: an older pick lets go, its run stays to pick again.
      const fed = new Set(live.edges.filter((e) => e.from.node === node.id).map((e) => e.to.node))
      setWorkflow((w) => ({
        ...w,
        nodes: w.nodes.map((n) =>
          fed.has(n.id) && n.type === 'output' && n.params.pick
            ? { ...n, params: { ...n.params, pick: undefined } }
            : n,
        ),
      }))
    } catch (error) {
      if (error instanceof WorkflowError) {
        // The node at fault is marked, selected and brought into view; the Generate says where it stopped.
        const at = workflow.nodes.find((n) => n.id === error.nodeId)
        setProblems({
          [error.nodeId]: error.message,
          ...(error.nodeId !== node.id && at
            ? { [node.id]: `Stopped at ${titleOf(at)}: see the node marked in red.` }
            : {}),
        })
        setSelection(new Set([error.nodeId]))
        focusRef.current?.(error.nodeId)
        toast(`${titleOf(node)} did not run. ${error.message}`)
      } else {
        toast(error instanceof Error ? error.message : String(error))
      }
    }
  }

  const stop = useCallback((g: Generation) => cancel(g.id), [])

  const pick = useCallback(
    (output: WorkflowNode, g: Generation, index: number) =>
      setParams(output.id, { pick: { run: g.id, index } }),
    [setParams],
  )

  // ⌘/Ctrl+G groups the selection; with Shift it ungroups a selected group.
  const shortcuts = useRef({
    group: (_ungroup: boolean) => {},
    copy: (_cut: boolean) => {},
    paste: () => {},
    duplicate: () => {},
  })
  shortcuts.current.copy = (cut) => {
    if (selection.size) copy(selection, cut)
  }
  shortcuts.current.paste = paste
  shortcuts.current.duplicate = () => {
    if (selection.size) duplicate(selection)
  }
  shortcuts.current.group = (un) => {
    const selected = workflow.nodes.filter((n) => selection.has(n.id))
    if (un) {
      for (const g of selected.filter(isGroup)) ungroup(g.id)
    } else if (selected.length) groupNodes(new Set(selected.map((n) => n.id)))
  }

  // Undo and redo from anywhere but a text field.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return
      if ((event.target as HTMLElement).closest('input, textarea, select, [contenteditable]'))
        return
      const key = event.key.toLowerCase()
      if (key === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if (key === 'g') {
        event.preventDefault()
        shortcuts.current.group(event.shiftKey)
      } else if (key === 'c' || key === 'x') {
        // Text selected on the page is the browser's to copy.
        if (window.getSelection()?.toString()) return
        event.preventDefault()
        shortcuts.current.copy(key === 'x')
      } else if (key === 'v') {
        if (!hasCopy()) return
        event.preventDefault()
        shortcuts.current.paste()
      } else if (key === 'd') {
        event.preventDefault()
        shortcuts.current.duplicate()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [undo, redo])

  // Each node keeps the group it is found in, measured as drawn: nodes added, moved,
  // pasted or framed get theirs here. Not a change to undo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs after each change of the workflow, when the cards are drawn.
  useLayoutEffect(() => {
    setWorkflowState((w) => settleParents(w, measureOnPage))
  }, [workflow])

  // What is selected comes to the top of the stack, with the groups it is in; also
  // after a drag drops it into another group. Not a change to undo.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs again after each change of the workflow, as a move can change the groups.
  useEffect(() => {
    if (!selection.size) return
    setWorkflowState((w) => {
      const nodes = raise(w.nodes, selection, parentsOf(w, measureOnPage))
      return nodes === w.nodes ? w : { ...w, nodes }
    })
  }, [selection, workflow])

  // Nodes deleted elsewhere (undo, a project opened) leave the selection.
  useEffect(() => {
    setSelection((s) => {
      const kept = new Set([...s].filter((id) => workflow.nodes.some((n) => n.id === id)))
      return kept.size === s.size ? s : kept
    })
  }, [workflow.nodes])

  const generateCount = workflow.nodes.filter((n) => n.type === 'generate').length

  return (
    <div
      className={cn(
        'flex h-[var(--workspace-h,860px)] min-h-[560px] flex-col gap-2',
        fullscreen.on && FULLSCREEN_CLASS,
      )}
    >
      <WorkflowBar tool={TOOL} form={form} nodeCount={workflow.nodes.length} toast={toast} />
      <div className="dark:bg-night-900 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-white/10">
        <div className="flex flex-wrap items-center gap-2 border-b border-zinc-200 px-3 py-2 dark:border-white/10">
          <button
            type="button"
            onClick={() => setLibrary(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-purple-600 px-3.5 text-sm font-semibold text-white hover:bg-purple-700"
          >
            <Plus className="size-4" aria-hidden="true" />
            Add node
          </button>
          <button
            type="button"
            onClick={() => setTemplatesOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 px-3 text-sm hover:bg-purple-500/10 dark:border-white/10"
          >
            <LayoutTemplate className="size-4" aria-hidden="true" />
            Templates
          </button>
          <button
            type="button"
            onClick={paste}
            disabled={!copiedCount}
            title="Paste (⌘V)"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 px-3 text-sm hover:bg-purple-500/10 disabled:opacity-40 dark:border-white/10"
          >
            <ClipboardPaste className="size-4" aria-hidden="true" />
            Paste{copiedCount ? ` ${copiedCount}` : ''}
          </button>
          <span className="mx-1 h-6 w-px bg-zinc-200 dark:bg-white/10" />
          <button
            type="button"
            onClick={undo}
            disabled={!past.current.length}
            aria-label="Undo"
            title="Undo (⌘Z)"
            className="grid size-9 place-items-center rounded-xl hover:bg-purple-500/10 disabled:opacity-40"
          >
            <Undo2 className="size-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={redo}
            disabled={!future.current.length}
            aria-label="Redo"
            title="Redo (⇧⌘Z)"
            className="grid size-9 place-items-center rounded-xl hover:bg-purple-500/10 disabled:opacity-40"
          >
            <Redo2 className="size-4" aria-hidden="true" />
          </button>
          <p className="ml-auto text-xs text-zinc-500 dark:text-zinc-400">
            {workflow.nodes.length} nodes · {generateCount} Generate · press Run on a Generate to
            render it
          </p>
          <button
            type="button"
            onClick={fullscreen.toggle}
            aria-pressed={fullscreen.on}
            aria-label={fullscreen.on ? 'Leave full screen' : 'Full screen'}
            title={fullscreen.on ? 'Leave full screen (Esc)' : 'Full screen'}
            className="grid size-9 place-items-center rounded-xl hover:bg-purple-500/10"
          >
            {fullscreen.on ? (
              <Shrink className="size-4" aria-hidden="true" />
            ) : (
              <Expand className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
        <div className="relative flex min-h-0 flex-1">
          <div className="relative min-w-0 flex-1">
            <Canvas
              workflow={workflow}
              setWorkflow={setWorkflow}
              generations={generations}
              selection={selection}
              setSelection={setSelection}
              problems={problems}
              view={view}
              setView={setView}
              centerRef={centerRef}
              pointerRef={pointerRef}
              focusRef={focusRef}
              onRun={run}
              onStop={stop}
              onPick={pick}
              onDropNode={(type, at) => addNode(type, at)}
              onDropTemplate={(id, at) => {
                const template = templates.find((t) => t.id === id)
                if (template) addTemplate(template, at)
              }}
              onDropFiles={dropFiles}
              onDelete={deleteNodes}
              onRename={setTitle}
              toast={toast}
              newId={newId}
              empty={
                <div className="dark:bg-night-800 max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 text-center shadow-lg dark:border-white/10">
                  <p className="font-semibold">An empty workflow</p>
                  <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                    Add nodes from the library, start from a template, or drop images here.
                  </p>
                  <div className="mt-4 flex justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLibrary(true)}
                      className="h-9 rounded-xl bg-purple-600 px-3.5 text-sm font-semibold text-white hover:bg-purple-700"
                    >
                      Open the library
                    </button>
                    <button
                      type="button"
                      onClick={() => setTemplatesOpen(true)}
                      className="h-9 rounded-xl border border-zinc-200 px-3.5 text-sm hover:bg-purple-500/10 dark:border-white/10"
                    >
                      Browse templates
                    </button>
                  </div>
                </div>
              }
            />
            {message && (
              <div
                role="status"
                className="dark:bg-night-700 absolute bottom-3 left-1/2 max-w-[min(520px,90%)] -translate-x-1/2 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm text-white shadow-xl"
              >
                {message}
              </div>
            )}
          </div>
          <SidePanel label="Node settings" narrowOpen={selection.size > 0}>
            <Inspector
              workflow={live}
              generations={generations}
              selection={selection}
              problems={problems}
              setParams={setParams}
              setTitle={setTitle}
              onChooseImage={chooseImage}
              onRun={run}
              onStop={stop}
              onDuplicate={duplicate}
              onCopy={(ids) => copy(ids)}
              onDelete={deleteNodes}
              onSaveTemplate={saveAsTemplate}
              onGroup={groupNodes}
              onUngroup={ungroup}
              onDeleteGroup={deleteGroup}
              membersOf={(group) => membersOf(workflow, group, measureOnPage)}
              onSelect={setSelection}
            />
          </SidePanel>
          <LibraryDialog
            open={library}
            onClose={() => setLibrary(false)}
            onAddNode={(type) => addNode(type)}
            onTemplates={() => {
              setLibrary(false)
              setTemplatesOpen(true)
            }}
          />
          <TemplatesDialog
            open={templatesOpen}
            onClose={() => setTemplatesOpen(false)}
            templates={templates}
            onAdd={(t) => addTemplate(t)}
            onDelete={(t) => {
              if (!window.confirm(`Delete the template “${t.name}”?`)) return
              deleteTemplate(t.id)
              setTemplates([...builtInTemplates, ...loadTemplates()])
            }}
          />
        </div>
      </div>
    </div>
  )
}
