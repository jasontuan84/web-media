import { Maximize, Minus, Plus } from 'lucide-react'
import {
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { cn } from '@/lib/cn'
import type { Generation } from '../prompt/generations'
import { GroupFrame } from './GroupFrame'
import {
  connect,
  liveWorkflow,
  type PortSpec,
  removeEdge,
  toggleEdge,
  type Workflow,
  type WorkflowNode,
  wiresInto,
} from './graph'
import {
  groupSize,
  isGroup,
  MIN_GROUP,
  measureOnPage,
  parentsOf,
  stackOrder,
  withMembers,
} from './group'
import { NodeCard, type Pending } from './NodeCard'
import { nodeTypes } from './nodes'
import { inputPoint, outputPoint, portColor, wirePath } from './ui'

export interface View {
  x: number
  y: number
  zoom: number
}

export const MIME_NODE = 'application/x-image-workflow-node'
export const MIME_TEMPLATE = 'application/x-image-workflow-template'

const MIN_ZOOM = 0.3
const MAX_ZOOM = 1.6

interface Props {
  workflow: Workflow
  setWorkflow: (change: (w: Workflow) => Workflow) => void
  generations: Generation[]
  selection: Set<string>
  setSelection: (ids: Set<string>) => void
  problems: Record<string, string>
  view: View
  setView: (change: (v: View) => View) => void
  /** Set by the canvas: the canvas point at the middle of what is in view. */
  centerRef: RefObject<(() => { x: number; y: number }) | null>
  /** Set by the canvas: brings a node into the middle of the view, at the same zoom. */
  focusRef: RefObject<((id: string) => void) | null>
  /** Set by the canvas: the canvas point under the mouse, while it is over the canvas. */
  pointerRef: RefObject<(() => { x: number; y: number } | null) | null>
  onRun: (node: WorkflowNode) => void
  onStop: (run: Generation) => void
  onPick: (output: WorkflowNode, run: Generation, index: number) => void
  onDropNode: (type: string, at: { x: number; y: number }) => void
  onDropTemplate: (id: string, at: { x: number; y: number }) => void
  onDropFiles: (files: File[], at: { x: number; y: number }) => void
  onDelete: (ids: Set<string>) => void
  /** A node's new title (empty: the type's name). */
  onRename: (id: string, title: string) => void
  toast: (message: string) => void
  newId: () => string
  empty?: ReactNode
}

/** Follows the pointer until it is let go, wherever it goes. */
function follow(onMove: (event: PointerEvent) => void, onUp: (event: PointerEvent) => void) {
  const up = (event: PointerEvent) => {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    onUp(event)
  }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}

/** The node editor: pan, zoom, move nodes and draw wires. */
export function Canvas({
  workflow,
  setWorkflow,
  generations,
  selection,
  setSelection,
  problems,
  view,
  setView,
  centerRef,
  pointerRef,
  focusRef,
  onRun,
  onStop,
  onPick,
  onDropNode,
  onDropTemplate,
  onDropFiles,
  onDelete,
  onRename,
  toast,
  newId,
  empty,
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  /** The loose end of a wire being drawn, in canvas units. */
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)
  /** The selection box being drawn, in canvas units. */
  const [marquee, setMarquee] = useState<{
    a: { x: number; y: number }
    b: { x: number; y: number }
  } | null>(null)
  const [panning, setPanning] = useState(false)
  /** The wire clicked last: Delete removes it, a double click switches it off or on. */
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null)
  const latest = useRef({ workflow, view, selection, pending, selectedEdge })
  latest.current = { workflow, view, selection, pending, selectedEdge }

  // Selecting nodes lets go of the wire.
  useEffect(() => {
    if (selection.size) setSelectedEdge(null)
  }, [selection])

  /** Clicks a wire: it alone is selected, ready for Delete. */
  function onEdgeDown(event: React.PointerEvent, id: string) {
    if (event.button !== 0) return
    event.stopPropagation()
    if (latest.current.pending) {
      setPending(null)
      setCursor(null)
    }
    box.current?.focus({ preventScroll: true })
    setSelection(new Set())
    setSelectedEdge(id)
  }

  const toCanvas = useCallback((clientX: number, clientY: number) => {
    const rect = box.current?.getBoundingClientRect()
    const { view } = latest.current
    if (!rect) return { x: 0, y: 0 }
    return {
      x: (clientX - rect.left - view.x) / view.zoom,
      y: (clientY - rect.top - view.y) / view.zoom,
    }
  }, [])

  useEffect(() => {
    centerRef.current = () => {
      const rect = box.current?.getBoundingClientRect()
      if (!rect) return { x: 60, y: 60 }
      return toCanvas(rect.left + rect.width / 2, rect.top + rect.height / 2)
    }
  }, [centerRef, toCanvas])

  useEffect(() => {
    focusRef.current = (id) => {
      const rect = box.current?.getBoundingClientRect()
      const node = latest.current.workflow.nodes.find((n) => n.id === id)
      if (!rect || !node) return
      const size = measureOnPage(node)
      setView((v) => ({
        ...v,
        x: rect.width / 2 - (node.x + size.w / 2) * v.zoom,
        y: rect.height / 2 - (node.y + size.h / 2) * v.zoom,
      }))
    }
  }, [focusRef, setView])

  // Where a paste lands: under the mouse while it is over the canvas.
  const lastPointer = useRef<{ x: number; y: number } | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const move = (event: PointerEvent) => {
      lastPointer.current = { x: event.clientX, y: event.clientY }
    }
    const leave = () => {
      lastPointer.current = null
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', leave)
    pointerRef.current = () =>
      lastPointer.current ? toCanvas(lastPointer.current.x, lastPointer.current.y) : null
    return () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerleave', leave)
    }
  }, [pointerRef, toCanvas])

  const zoomAt = useCallback(
    (factor: number, clientX?: number, clientY?: number) => {
      const rect = box.current?.getBoundingClientRect()
      if (!rect) return
      const px = (clientX ?? rect.left + rect.width / 2) - rect.left
      const py = (clientY ?? rect.top + rect.height / 2) - rect.top
      setView((v) => {
        const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, v.zoom * factor))
        const k = zoom / v.zoom
        return { zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k }
      })
    },
    [setView],
  )

  const fit = useCallback(() => {
    const rect = box.current?.getBoundingClientRect()
    const { nodes } = latest.current.workflow
    if (!rect || !nodes.length) {
      setView(() => ({ x: 40, y: 40, zoom: 1 }))
      return
    }
    const minX = Math.min(...nodes.map((n) => n.x))
    const minY = Math.min(...nodes.map((n) => n.y))
    const maxX = Math.max(...nodes.map((n) => n.x + measureOnPage(n).w))
    const maxY = Math.max(...nodes.map((n) => n.y + measureOnPage(n).h))
    const zoom = Math.min(
      1,
      Math.max(
        MIN_ZOOM,
        Math.min((rect.width - 80) / (maxX - minX), (rect.height - 80) / (maxY - minY)),
      ),
    )
    setView(() => ({
      zoom,
      x: (rect.width - (maxX - minX) * zoom) / 2 - minX * zoom,
      y: (rect.height - (maxY - minY) * zoom) / 2 - minY * zoom,
    }))
  }, [setView])

  // Wheel: scroll pans, pinch or Ctrl/⌘ + wheel zooms. Not passive, to keep the page still.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onWheel = (event: WheelEvent) => {
      // A list inside a card that can still scroll this way scrolls; the canvas stays.
      const list = (event.target as HTMLElement).closest<HTMLElement>('[data-wheel-scroll]')
      if (list && !(event.ctrlKey || event.metaKey)) {
        const down = event.deltaY > 0
        const room = down
          ? list.scrollTop + list.clientHeight < list.scrollHeight - 1
          : list.scrollTop > 0
        if (room) return
      }
      event.preventDefault()
      if (event.ctrlKey || event.metaKey)
        zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX, event.clientY)
      else setView((v) => ({ ...v, x: v.x - event.deltaX, y: v.y - event.deltaY }))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt, setView])

  function wire(from: Pending, toNode: WorkflowNode, port: PortSpec) {
    const result = connect(latest.current.workflow, from, { node: toNode.id, port }, newId())
    if (result.ok) setWorkflow(() => result.workflow)
    else toast(result.message)
  }

  /** The input under the pointer, if it is one. */
  function inputAt(clientX: number, clientY: number) {
    const el = document
      .elementFromPoint(clientX, clientY)
      ?.closest<HTMLElement>('[data-port-dir="in"]')
    if (!el) return undefined
    const node = latest.current.workflow.nodes.find((n) => n.id === el.dataset.portNode)
    const port = node && nodeTypes[node.type].inputs.find((p) => p.key === el.dataset.port)
    return node && port ? { node, port } : undefined
  }

  /** Draws a wire from an output: drag to an input, or click, then click an input. */
  function drawFrom(event: React.PointerEvent, from: Pending) {
    setPending(from)
    setCursor(toCanvas(event.clientX, event.clientY))
    const start = { x: event.clientX, y: event.clientY }
    let moved = false
    follow(
      (e) => {
        if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 4) moved = true
        setCursor(toCanvas(e.clientX, e.clientY))
      },
      (e) => {
        if (!moved) return
        const target = inputAt(e.clientX, e.clientY)
        if (target) wire(from, target.node, target.port)
        setPending(null)
        setCursor(null)
      },
    )
  }

  function onPortDown(
    event: React.PointerEvent,
    node: WorkflowNode,
    dir: 'in' | 'out',
    port: PortSpec,
  ) {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()
    const current = latest.current.pending
    if (dir === 'out') {
      if (current && current.node === node.id && current.port === port.key) {
        setPending(null)
        setCursor(null)
        return
      }
      drawFrom(event, { node: node.id, port: port.key, type: port.type })
      return
    }
    if (current) {
      wire(current, node, port)
      setPending(null)
      setCursor(null)
      return
    }
    // An input already wired: pick the wire up from its source, to drop it elsewhere or let go.
    const existing = wiresInto(latest.current.workflow, node.id, port.key).at(-1)
    if (!existing) {
      toast('Drag from an output dot to here, or click an output dot first.')
      return
    }
    const source = latest.current.workflow.nodes.find((n) => n.id === existing.from.node)
    const sourcePort =
      source && nodeTypes[source.type].outputs.find((p) => p.key === existing.from.port)
    setWorkflow((w) => ({ ...w, edges: w.edges.filter((e) => e.id !== existing.id) }))
    if (source && sourcePort) {
      const from = { node: source.id, port: sourcePort.key, type: sourcePort.type }
      setPending(from)
      setCursor(toCanvas(event.clientX, event.clientY))
      follow(
        (e) => setCursor(toCanvas(e.clientX, e.clientY)),
        (e) => {
          const target = inputAt(e.clientX, e.clientY)
          if (target) wire(from, target.node, target.port)
          setPending(null)
          setCursor(null)
        },
      )
    }
  }

  const onHeaderPointerDown = useCallback(
    (event: React.PointerEvent, node: WorkflowNode) => {
      if (event.button !== 0) return
      event.stopPropagation()
      const additive = event.shiftKey || event.metaKey || event.ctrlKey
      const { selection } = latest.current
      let moving = selection
      if (additive) {
        const next = new Set(selection)
        if (next.has(node.id)) next.delete(node.id)
        else next.add(node.id)
        setSelection(next)
        moving = next
      } else if (!selection.has(node.id)) {
        moving = new Set([node.id])
        setSelection(moving)
      }
      if (!moving.has(node.id)) return
      // A group carries the nodes inside it, as they are when the drag starts.
      const carried = withMembers(latest.current.workflow, moving, measureOnPage)
      const start = { x: event.clientX, y: event.clientY }
      const origin = new Map(
        latest.current.workflow.nodes
          .filter((n) => carried.has(n.id))
          .map((n) => [n.id, { x: n.x, y: n.y }]),
      )
      follow(
        (e) => {
          const { zoom } = latest.current.view
          const dx = (e.clientX - start.x) / zoom
          const dy = (e.clientY - start.y) / zoom
          setWorkflow((w) => ({
            ...w,
            nodes: w.nodes.map((n) => {
              const o = origin.get(n.id)
              return o ? { ...n, x: Math.round(o.x + dx), y: Math.round(o.y + dy) } : n
            }),
          }))
        },
        () => undefined,
      )
    },
    [setSelection, setWorkflow],
  )

  /** The corner of a group: drag to resize the frame, not what is in it. */
  const onResizePointerDown = useCallback(
    (event: React.PointerEvent, node: WorkflowNode) => {
      if (event.button !== 0) return
      event.stopPropagation()
      setSelection(new Set([node.id]))
      const start = { x: event.clientX, y: event.clientY }
      const origin = groupSize(node)
      follow(
        (e) => {
          const { zoom } = latest.current.view
          const w = Math.max(MIN_GROUP.w, Math.round(origin.w + (e.clientX - start.x) / zoom))
          const h = Math.max(MIN_GROUP.h, Math.round(origin.h + (e.clientY - start.y) / zoom))
          setWorkflow((wf) => ({
            ...wf,
            nodes: wf.nodes.map((n) =>
              n.id === node.id ? { ...n, params: { ...n.params, w, h } } : n,
            ),
          }))
        },
        () => undefined,
      )
    },
    [setSelection, setWorkflow],
  )

  /** A press anywhere on a card selects it; with Shift, ⌘ or Ctrl it joins or leaves the selection. */
  const onSelect = useCallback(
    (node: WorkflowNode, additive: boolean) => {
      const { selection } = latest.current
      if (additive) {
        const next = new Set(selection)
        if (next.has(node.id)) next.delete(node.id)
        else next.add(node.id)
        setSelection(next)
      } else if (selection.size !== 1 || !selection.has(node.id)) setSelection(new Set([node.id]))
    },
    [setSelection],
  )

  /** The middle button pans the canvas from anywhere, over the nodes too. */
  function startPan(event: React.PointerEvent) {
    event.preventDefault()
    event.stopPropagation()
    const start = { x: event.clientX, y: event.clientY }
    const origin = latest.current.view
    setPanning(true)
    follow(
      (e) =>
        setView((v) => ({
          ...v,
          x: origin.x + e.clientX - start.x,
          y: origin.y + e.clientY - start.y,
        })),
      () => setPanning(false),
    )
  }

  /** The nodes a box in canvas units touches, measured as drawn. */
  function nodesIn(a: { x: number; y: number }, b: { x: number; y: number }) {
    const left = Math.min(a.x, b.x)
    const right = Math.max(a.x, b.x)
    const top = Math.min(a.y, b.y)
    const bottom = Math.max(a.y, b.y)
    const ids = new Set<string>()
    for (const n of latest.current.workflow.nodes) {
      const el = box.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(n.id)}"]`)
      const w = el?.offsetWidth ?? nodeTypes[n.type].width
      const h = el?.offsetHeight ?? 120
      // A group only when the box holds all of it: it is big, and mostly empty space.
      const hit = isGroup(n)
        ? n.x >= left && n.x + w <= right && n.y >= top && n.y + h <= bottom
        : n.x < right && n.x + w > left && n.y < bottom && n.y + h > top
      if (hit) ids.add(n.id)
    }
    return ids
  }

  /**
   * The left button on the background draws a selection box: every node it
   * touches is selected, added to the selection with Shift. A click alone
   * clears the selection.
   */
  function onBackgroundDown(event: React.PointerEvent) {
    if (event.button !== 0) return
    if (latest.current.pending) {
      setPending(null)
      setCursor(null)
    }
    box.current?.focus({ preventScroll: true })
    const additive = event.shiftKey || event.metaKey || event.ctrlKey
    const before = additive ? new Set(latest.current.selection) : new Set<string>()
    setSelectedEdge(null)
    if (!additive) setSelection(new Set())
    const startClient = { x: event.clientX, y: event.clientY }
    const start = toCanvas(event.clientX, event.clientY)
    let moved = false
    follow(
      (e) => {
        if (!moved && Math.hypot(e.clientX - startClient.x, e.clientY - startClient.y) < 4) return
        moved = true
        const end = toCanvas(e.clientX, e.clientY)
        setMarquee({ a: start, b: end })
        setSelection(new Set([...before, ...nodesIn(start, end)]))
      },
      () => setMarquee(null),
    )
  }

  const byId = new Map(workflow.nodes.map((n) => [n.id, n]))
  // Cards read the workflow as it runs: a wire switched off feeds nothing.
  const live = useMemo(() => liveWorkflow(workflow), [workflow])

  // Stacking: back to front as stackOrder has it, two steps apart so a wire fits
  // just above the group frames it crosses and below the cards it joins.
  const parents = parentsOf(workflow, measureOnPage)
  const zOf = new Map(stackOrder(workflow.nodes, parents).map((n, i) => [n.id, 2 * i + 2]))
  const zTop = 2 * workflow.nodes.length + 4
  const groupZ = (id: string) => {
    const p = parents.get(id)
    return p ? (zOf.get(p) ?? 0) : 0
  }
  const edgeZ = (from: string, to: string) => Math.max(groupZ(from), groupZ(to)) + 1
  /** Nodes inside each group, nested ones too, for its title bar. */
  const counts = new Map<string, number>()
  for (const n of workflow.nodes) {
    const seen = new Set<string>()
    let p = parents.get(n.id)
    while (p && !seen.has(p)) {
      seen.add(p)
      counts.set(p, (counts.get(p) ?? 0) + 1)
      p = parents.get(p)
    }
  }
  const domOrder = useMemo(
    () => [...workflow.nodes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    [workflow.nodes],
  )
  const pendingNode = pending ? byId.get(pending.node) : undefined
  const grid = 24 * view.zoom

  return (
    <div
      ref={box}
      tabIndex={-1}
      role="application"
      aria-label="Workflow canvas. Drag with the middle mouse button or scroll to pan, Ctrl or ⌘ with the wheel to zoom, drag the background to select nodes, Delete removes the selected nodes. Click a wire to select it and Delete to remove it; double click a wire to disconnect it or connect it again."
      onPointerDownCapture={(event) => {
        if (event.button === 1) startPan(event)
      }}
      // Keeps the browser's middle-button autoscroll and paste out of the way.
      onMouseDown={(event) => {
        if (event.button === 1) event.preventDefault()
      }}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault()
      }}
      onPointerDown={(event) => {
        if (
          event.target === event.currentTarget ||
          (event.target as HTMLElement).dataset.canvasLayer
        )
          onBackgroundDown(event)
      }}
      onKeyDown={(event) => {
        const target = event.target as HTMLElement
        if (target.closest('input, textarea, select, [contenteditable]')) return
        const { selectedEdge, selection } = latest.current
        if ((event.key === 'Delete' || event.key === 'Backspace') && selectedEdge) {
          event.preventDefault()
          setWorkflow((w) => removeEdge(w, selectedEdge))
          setSelectedEdge(null)
        } else if ((event.key === 'Delete' || event.key === 'Backspace') && selection.size) {
          event.preventDefault()
          onDelete(selection)
        } else if (event.key === 'Escape') {
          setPending(null)
          setCursor(null)
          setSelectedEdge(null)
          setSelection(new Set())
        }
      }}
      onDragOver={(event) => {
        const types = event.dataTransfer.types
        if (types.includes(MIME_NODE) || types.includes(MIME_TEMPLATE) || types.includes('Files')) {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }
      }}
      onDrop={(event) => {
        event.preventDefault()
        const at = toCanvas(event.clientX, event.clientY)
        const type = event.dataTransfer.getData(MIME_NODE)
        const template = event.dataTransfer.getData(MIME_TEMPLATE)
        if (type && nodeTypes[type]) onDropNode(type, { x: at.x - 100, y: at.y - 20 })
        else if (template) onDropTemplate(template, at)
        else {
          const files = [...event.dataTransfer.files].filter(
            (f) => f.type.startsWith('image/') || /\.(heic|heif|avif)$/i.test(f.name),
          )
          if (files.length) onDropFiles(files, { x: at.x - 100, y: at.y - 20 })
        }
      }}
      className={cn(
        'dark:bg-night-950 relative size-full overflow-hidden bg-zinc-50 outline-none [--wf-port-empty:#ffffff] dark:[--wf-port-empty:#120b24]',
        panning ? 'cursor-grabbing [&_*]:cursor-grabbing' : 'cursor-default',
      )}
      style={{
        backgroundImage: 'radial-gradient(rgb(168 85 247 / 0.18) 1px, transparent 1px)',
        backgroundSize: `${grid}px ${grid}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
    >
      <div
        data-canvas-layer="true"
        className="absolute top-0 left-0 origin-top-left"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
      >
        {/* Kept in one order on the page, so a node raised on click keeps its focus; z-index stacks them. */}
        {domOrder.map((node) =>
          isGroup(node) ? (
            <GroupFrame
              key={node.id}
              node={node}
              z={zOf.get(node.id) ?? 0}
              selected={selection.has(node.id)}
              count={counts.get(node.id) ?? 0}
              onHeaderPointerDown={onHeaderPointerDown}
              onResizePointerDown={onResizePointerDown}
              onRename={onRename}
            />
          ) : (
            <NodeCard
              key={node.id}
              node={node}
              z={zOf.get(node.id) ?? 0}
              workflow={live}
              generations={generations}
              selected={selection.has(node.id)}
              problem={problems[node.id]}
              pending={pending}
              onHeaderPointerDown={onHeaderPointerDown}
              onSelect={onSelect}
              onPortDown={onPortDown}
              onRun={onRun}
              onStop={onStop}
              onPick={onPick}
            />
          ),
        )}
        {workflow.edges.map((e) => {
          const from = byId.get(e.from.node)
          const to = byId.get(e.to.node)
          if (!from || !to) return null
          const port = nodeTypes[from.type].outputs.find((p) => p.key === e.from.port)
          const chosen = selectedEdge === e.id
          const hot = chosen || selection.has(from.id) || selection.has(to.id)
          const d = wirePath(outputPoint(from, e.from.port), inputPoint(to, e.to.port))
          const color = port ? portColor[port.type] : '#a1a1aa'
          return (
            <svg
              key={e.id}
              className="pointer-events-none absolute top-0 left-0 overflow-visible"
              width={1}
              height={1}
              aria-hidden="true"
              style={{ zIndex: edgeZ(from.id, to.id) }}
            >
              {chosen && (
                <path d={d} fill="none" stroke={color} strokeWidth={9} strokeOpacity={0.25} />
              )}
              <path
                d={d}
                fill="none"
                stroke={color}
                strokeWidth={hot ? 3 : 2}
                strokeOpacity={
                  e.disabled
                    ? hot
                      ? 0.8
                      : 0.5
                    : (selection.size || selectedEdge) && !hot
                      ? 0.45
                      : 0.9
                }
                strokeDasharray={e.disabled ? '7 6' : undefined}
                strokeLinecap="round"
              />
              {/* A wide, unseen line over the wire takes the clicks. */}
              {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer aid; wires are also changed from their input dots. */}
              <path
                d={d}
                fill="none"
                stroke="transparent"
                strokeWidth={14}
                className="cursor-pointer"
                style={{ pointerEvents: 'stroke' }}
                onPointerDown={(event) => onEdgeDown(event, e.id)}
                onDoubleClick={(event) => {
                  event.stopPropagation()
                  setSelectedEdge(e.id)
                  setWorkflow((w) => toggleEdge(w, e.id))
                }}
              >
                <title>
                  {e.disabled
                    ? 'Disconnected: double click to connect again'
                    : 'Click to select, Delete removes it, double click disconnects it'}
                </title>
              </path>
            </svg>
          )
        })}
        <svg
          className="pointer-events-none absolute top-0 left-0 overflow-visible"
          width={1}
          height={1}
          aria-hidden="true"
          style={{ zIndex: zTop }}
        >
          {pending && pendingNode && cursor && (
            <path
              d={wirePath(outputPoint(pendingNode, pending.port), cursor)}
              fill="none"
              stroke={portColor[pending.type]}
              strokeWidth={2}
              strokeDasharray="6 4"
            />
          )}
        </svg>
      </div>

      {marquee && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute rounded-sm border border-purple-400 bg-purple-500/10"
          style={{
            left: Math.min(marquee.a.x, marquee.b.x) * view.zoom + view.x,
            top: Math.min(marquee.a.y, marquee.b.y) * view.zoom + view.y,
            width: Math.abs(marquee.b.x - marquee.a.x) * view.zoom,
            height: Math.abs(marquee.b.y - marquee.a.y) * view.zoom,
          }}
        />
      )}

      {!workflow.nodes.length && empty && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center p-6">
          <div className="pointer-events-auto">{empty}</div>
        </div>
      )}

      {pending && (
        <div className="dark:bg-night-800 absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-xl border border-zinc-200 bg-white py-1.5 pr-1.5 pl-3 text-xs shadow-lg dark:border-white/10">
          <span className="size-2.5 rounded-full" style={{ background: portColor[pending.type] }} />
          Wiring {pending.type}: click a lit input
          <button
            type="button"
            onClick={() => {
              setPending(null)
              setCursor(null)
            }}
            className="h-7 rounded-lg border border-zinc-200 px-2.5 dark:border-white/15"
          >
            Cancel
          </button>
        </div>
      )}

      <div className="dark:bg-night-800 absolute bottom-3 left-3 flex items-center overflow-hidden rounded-xl border border-zinc-200 bg-white text-xs shadow-sm dark:border-white/10">
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => zoomAt(1 / 1.2)}
          className="grid size-9 place-items-center hover:bg-purple-500/10"
        >
          <Minus className="size-4" aria-hidden="true" />
        </button>
        <span className="w-12 text-center tabular-nums">{Math.round(view.zoom * 100)}%</span>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => zoomAt(1.2)}
          className="grid size-9 place-items-center hover:bg-purple-500/10"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Fit the workflow in view"
          onClick={fit}
          className={cn(
            'grid size-9 place-items-center border-l border-zinc-200 hover:bg-purple-500/10 dark:border-white/10',
          )}
        >
          <Maximize className="size-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}
