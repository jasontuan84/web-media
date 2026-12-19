import { Music, Plus, Video, WandSparkles } from 'lucide-react'
import {
  type DragEvent,
  Fragment,
  type PointerEvent as ReactPointerEvent,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { cn } from '@/lib/cn'
import type { Source } from '../../audio/edit/sources'
import { formatTime, tickStep } from '../../audio/split/split'
import { ChannelLabel } from './ChannelLabel'
import { type ClipGrip, ClipView } from './ClipView'
import { type DragPayload, dragged } from './dnd'
import { DEFAULT_EFFECT_DURATION, effectById } from './effects'
import { hasKeys, mapClip } from './keyframes'
import { matteChannels } from './mask'
import type { MediaItem } from './media'
import {
  addChannel,
  CHANNEL_COLORS,
  type Channel,
  type ChannelKind,
  channelKindOf,
  channelLabel,
  clipEnd,
  DEFAULT_IMAGE_DURATION,
  moveClip,
  nextClip,
  projectDuration,
  removeChannel,
  reorderChannel,
  setTransition,
  snapPoints,
  snapTo,
  trimClip,
  type VClip,
  type VProject,
} from './project'
import { TimelineKeys } from './TimelineKeys'
import { DEFAULT_TEXT_DURATION, textPresetById } from './text'
import { transitionById } from './transitions'

export const LABEL_W = 216
const RULER_H = 24
const FOOTER_H = 40
const ROW_H: Record<ChannelKind, number> = { visual: 52, audio: 40, effect: 36 }
const SNAP_PX = 10
const DRAG_PX = 4
export const MIN_PPS = 4
export const MAX_PPS = 600

export interface TimelineHandle {
  zoomBy: (factor: number) => void
  fit: () => void
}

export type DropItem = DragPayload | { type: 'files'; files: File[] }

export interface DropTarget {
  channelId: string
  at: number
  /** With channelId 'new': where the new channel goes in the list. */
  index?: number
  /** An effect dropped on this picture clip, for it alone. */
  clipId?: string
}

/** Where a dragged clip or media item would land. */
type Zone = { type: 'into'; channel: Channel } | { type: 'new'; index: number }

/** The top and bottom quarter of a row insert a new channel there (at least this many px). */
const INSERT_EDGE = 12
const INSERT_SHARE = 0.25
/** On the row a drag started from, the edges wake up only after this much vertical travel. */
const HOLD_SHARE = 0.35

/** What the "new channel" hint shows while something is dragged. */
interface InsertHint {
  index: number
  kind: ChannelKind
  start: number
  duration: number
  name: string
}

interface Props {
  project: VProject
  media: Map<string, MediaItem>
  sources: Map<string, Source>
  pps: number
  onPps: (pps: number) => void
  playing: boolean
  getTime: () => number
  time: number
  snap: boolean
  onSeek: (seconds: number) => void
  onSelect: (selection: string[], activeTrack?: string | null) => void
  onCommit: (project: VProject, base: VProject) => void
  onChannelChange: (id: string, patch: Partial<Omit<Channel, 'id' | 'kind'>>) => void
  onChannelMove: (id: string, direction: -1 | 1) => void
  onChannelReorder: (id: string, index: number) => void
  onChannelRemove: (id: string) => void
  /** Copies a channel with its clips. */
  onChannelDuplicate: (id: string) => void
  onAddChannel: (kind: ChannelKind) => void
  /** Something dropped on a lane (at a time) or on the footer (new channel). */
  /**
   * Something dropped on a lane (at a time), between lanes (channelId 'new'
   * with the list `index` to insert at) or on the footer (null).
   */
  onDrop: (item: DropItem, target: DropTarget | null) => void
  /** The transition marker after `clipId` was clicked. */
  onCut: (clipId: string) => void
  /** A transition from the picker was dropped on the cut after `clipId`. */
  onCutDrop: (clipId: string, transitionId: string) => void
  /** A text clip was double clicked: type into it on the preview. */
  onEditText: (clipId: string) => void
  ref?: Ref<TimelineHandle>
}

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/** Distance from the lanes' left or right edge where a drag starts scrolling. */
const EDGE_PX = 48
/** Fastest auto-scroll, in pixels per frame. */
const EDGE_SPEED = 28

/**
 * Follows a pointer drag. With `scroller`, holding the pointer near the left
 * or right edge of the lanes scrolls the timeline, faster the closer it is,
 * and replays the last move so what is dragged follows.
 */
function capture(
  event: ReactPointerEvent<HTMLElement>,
  onMove: (e: PointerEvent) => void,
  onEnd: (e: PointerEvent) => void,
  scroller?: HTMLElement | null,
) {
  // Capture on the scroller when there is one: it outlives the dragged clip,
  // which remounts when it changes channel and would lose the capture.
  const target = scroller ?? event.currentTarget
  target.setPointerCapture(event.pointerId)
  let last: PointerEvent | null = null
  let frame = 0
  const tick = () => {
    frame = 0
    if (!last || !scroller) return
    const rect = scroller.getBoundingClientRect()
    const left = rect.left + LABEL_W + EDGE_PX
    const right = rect.right - EDGE_PX
    const over =
      last.clientX < left ? last.clientX - left : last.clientX > right ? last.clientX - right : 0
    if (!over) return
    const before = scroller.scrollLeft
    scroller.scrollLeft += Math.sign(over) * Math.min(EDGE_SPEED, Math.abs(over) * 0.4 + 2)
    if (scroller.scrollLeft !== before) onMove(last)
    frame = requestAnimationFrame(tick)
  }
  const move = (e: PointerEvent) => {
    last = e
    onMove(e)
    if (scroller && !frame) frame = requestAnimationFrame(tick)
  }
  const up = (e: PointerEvent) => {
    cancelAnimationFrame(frame)
    target.removeEventListener('pointermove', move)
    target.removeEventListener('pointerup', up)
    target.removeEventListener('pointercancel', up)
    onEnd(e)
  }
  target.addEventListener('pointermove', move)
  target.addEventListener('pointerup', up)
  target.addEventListener('pointercancel', up)
}

/** Which kind of channel a dragged thing goes on, when known while hovering. */
function kindOf(item: DragPayload | 'files' | null): ChannelKind | null {
  if (!item || item === 'files' || item.type === 'transition') return null
  if (item.type === 'frames') return 'visual'
  if (item.type === 'effect') return 'effect'
  if (item.type === 'text') return 'visual'
  return item.kind === 'audio' ? 'audio' : 'visual'
}

/**
 * Multichannel timeline: ruler, one row per channel (label on the left,
 * clips on the right), playhead, snap guide and transition markers. The top
 * channel is drawn in front.
 */
export function Timeline({
  project,
  media,
  sources,
  pps,
  onPps,
  playing,
  getTime,
  time,
  snap,
  onSeek,
  onSelect,
  onCommit,
  onChannelChange,
  onChannelMove,
  onChannelReorder,
  onChannelRemove,
  onChannelDuplicate,
  onAddChannel,
  onDrop,
  onCut,
  onCutDrop,
  onEditText,
  ref,
}: Props) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const lineRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ left: 0, width: 800 })
  const [snappedAt, setSnappedAt] = useState<number | null>(null)
  const [dropTarget, setDropTarget] = useState<{
    channelId: string | null
    at: number
    ok: boolean
  } | null>(null)
  const [reorder, setReorder] = useState<{ id: string; index: number } | null>(null)
  const [cutHover, setCutHover] = useState<string | null>(null)
  /** The picture clip an effect would go on if dropped now. */
  const [fxClip, setFxClip] = useState<string | null>(null)
  const anchor = useRef<{ time: number; x: number } | null>(null)
  const navHeadRef = useRef<HTMLSpanElement>(null)
  const [insertHint, setInsertHint] = useState<InsertHint | null>(null)
  /** The clip being dragged toward a new channel: it fades where it was. */
  const [ghostId, setGhostId] = useState<string | null>(null)
  const [panning, setPanning] = useState(false)
  /** The project while a clip or transition is dragged: kept here, committed on release. */
  const [dragView, setDragView] = useState<VProject | null>(null)
  // The hint as laid out now: zone math needs it to undo the row it inserts.
  const hintRef = useRef(insertHint)
  hintRef.current = insertHint

  /** Coalesces drag updates to one render per frame. */
  const frameRef = useRef(0)
  const pendingRef = useRef<(() => void) | null>(null)
  const inFrame = (apply: () => void) => {
    pendingRef.current = apply
    if (frameRef.current) return
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0
      const run = pendingRef.current
      pendingRef.current = null
      run?.()
    })
  }
  const endFrame = () => {
    cancelAnimationFrame(frameRef.current)
    frameRef.current = 0
    pendingRef.current = null
  }
  useEffect(() => () => cancelAnimationFrame(frameRef.current), [])

  const shown = dragView ?? project
  const { tracks, clips, selection, activeTrack } = shown
  const stencils = matteChannels(shown)
  // The selected clip's keyframes show on the timeline (not while dragging).
  const keyClip =
    !dragView && selection.length === 1
      ? clips.find((c) => c.id === selection[0] && hasKeys(c))
      : undefined
  const duration = projectDuration(shown)
  const laneWidth = Math.max((duration + Math.max(10, duration * 0.25)) * pps, view.width)
  const tops = useMemo(() => {
    const list: number[] = []
    let y = RULER_H
    for (const t of tracks) {
      list.push(y)
      y += ROW_H[t.kind]
    }
    return { list, end: y }
  }, [tracks])
  /** The virtual "new channel" row, when shown, pushes the rows below it down. */
  const hintH = insertHint ? ROW_H[insertHint.kind] : 0
  const rowsEnd = tops.end + hintH
  const height = rowsEnd + FOOTER_H

  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el) return
    let frame = 0
    const update = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() =>
        setView({ left: el.scrollLeft, width: Math.max(100, el.clientWidth - LABEL_W) }),
      )
    }
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    update()
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
      cancelAnimationFrame(frame)
    }
  }, [])

  useLayoutEffect(() => {
    const el = scrollRef.current
    const a = anchor.current
    if (!el || !a) return
    el.scrollLeft = Math.max(0, a.time * pps - a.x)
    anchor.current = null
  }, [pps])

  const zoomAround = useCallback(
    (next: number, t: number, x: number) => {
      const value = clamp(next, MIN_PPS, MAX_PPS)
      if (value === pps) return
      anchor.current = { time: t, x }
      onPps(value)
    },
    [pps, onPps],
  )

  useImperativeHandle(
    ref,
    () => ({
      zoomBy(factor) {
        const el = scrollRef.current
        if (!el) return
        const t = playing ? getTime() : time
        const width = el.clientWidth - LABEL_W
        const x = t * pps - el.scrollLeft
        zoomAround(pps * factor, t, x >= 0 && x <= width ? x : width / 2)
      },
      fit() {
        const el = scrollRef.current
        if (!el) return
        anchor.current = { time: 0, x: 0 }
        onPps(clamp((el.clientWidth - LABEL_W - 24) / Math.max(duration, 1), MIN_PPS, MAX_PPS))
      },
    }),
    [playing, getTime, time, pps, zoomAround, onPps, duration],
  )

  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      const x = e.clientX - el.getBoundingClientRect().left - LABEL_W
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        zoomAround(pps * Math.exp(-e.deltaY * 0.0025), (el.scrollLeft + x) / pps, x)
        return
      }
      // Sideways trackpad swipes, and the wheel over the channel labels, scroll natively.
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || x < 0) return
      // Lines and pages (some mice) to pixels.
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1
      const delta = e.deltaY * unit
      e.preventDefault()
      // Over the lanes the wheel moves through time; Shift moves through channels.
      if (e.shiftKey) el.scrollTop += delta
      else el.scrollLeft += delta
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [pps, zoomAround])

  useEffect(() => {
    const place = (t: number) => {
      const x = `translateX(${LABEL_W + t * pps}px)`
      if (lineRef.current) lineRef.current.style.transform = x
      if (headRef.current) headRef.current.style.transform = x
      if (navHeadRef.current) navHeadRef.current.style.left = `${(t * pps * 100) / laneWidth}%`
    }
    if (!playing) {
      place(time)
      return
    }
    let frame = requestAnimationFrame(function tick() {
      const t = getTime()
      place(t)
      const el = scrollRef.current
      if (el) {
        const x = t * pps
        const width = el.clientWidth - LABEL_W
        if (x > el.scrollLeft + width - 16 || x < el.scrollLeft) el.scrollLeft = x - width * 0.1
      }
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing, time, pps, getTime, laneWidth])

  /* Geometry. */

  const timeAt = (clientX: number) => {
    const el = scrollRef.current
    if (!el) return 0
    return Math.max(0, (clientX - el.getBoundingClientRect().left - LABEL_W + el.scrollLeft) / pps)
  }

  const now = () => (playing ? getTime() : time)

  /**
   * Where something of `kind` lands at pointer height `clientY`: into the
   * row under it when the row takes that kind, else a new channel between
   * rows. The top and bottom quarter of every row, above the first row and
   * below the last also mean a new channel. Rows are measured as if the
   * virtual row were not there, and the pointer inside the virtual row keeps
   * it, so it never flickers as it pushes rows around. `holdRow` keeps the
   * edges of the row a drag started on asleep until the pointer has moved
   * up or down a bit, so a sideways drag never makes a channel.
   */
  const zoneAt = (
    clientY: number,
    kind: ChannelKind | null,
    holdRow?: { index: number; dy: number },
  ): Zone => {
    let y = clientY - (contentRef.current?.getBoundingClientRect().top ?? 0)
    const hint = hintRef.current
    if (hint && kind === hint.kind) {
      const top = hint.index < tracks.length ? tops.list[hint.index] : tops.end
      const h = ROW_H[hint.kind]
      if (y >= top && y < top + h) return { type: 'new', index: hint.index }
      if (y >= top + h) y -= h
    }
    if (!tracks.length || y >= tops.end) return { type: 'new', index: tracks.length }
    if (y < RULER_H) return { type: 'new', index: 0 }
    const i = Math.max(
      0,
      tops.list.findIndex((t, k) => y >= t && y < t + ROW_H[tracks[k].kind]),
    )
    const top = tops.list[i]
    const h = ROW_H[tracks[i].kind]
    const edge = Math.max(INSERT_EDGE, h * INSERT_SHARE)
    const asleep = holdRow?.index === i && Math.abs(holdRow.dy) < h * HOLD_SHARE
    const edges = kind !== null && !asleep
    if (edges && y - top < edge) return { type: 'new', index: i }
    if (edges && top + h - y < edge) return { type: 'new', index: i + 1 }
    if (!kind || tracks[i].kind === kind) return { type: 'into', channel: tracks[i] }
    return { type: 'new', index: y < top + h / 2 ? i : i + 1 }
  }

  function snapped(t: number, points: number[], alt: boolean) {
    if (!snap || alt) return { t, at: null }
    const hit = snapTo(t, points, SNAP_PX / pps)
    return { t: hit ?? t, at: hit }
  }

  function scrub(event: ReactPointerEvent<HTMLElement>, channelId?: string) {
    if (event.button !== 0) return
    event.preventDefault()
    if (channelId) onSelect(event.shiftKey ? selection : [], channelId)
    const points = snapPoints(project, -1)
    const seek = (e: { clientX: number; altKey: boolean }) => {
      const s = snapped(timeAt(e.clientX), points, e.altKey)
      setSnappedAt(s.at)
      onSeek(s.t)
    }
    seek(event)
    capture(event, seek, () => setSnappedAt(null), scrollRef.current)
  }

  /* Clip gestures. */

  /**
   * After a clip left its channel for another, the channel it left goes if
   * nothing is left on it, in the same undo step. A clip that stays on its
   * channel never removes it.
   */
  const dropEmptySource = (p: VProject, clipId: string, sourceId: string): VProject => {
    const clip = p.clips.find((c) => c.id === clipId)
    if (!clip || clip.trackId === sourceId) return p
    return p.clips.some((c) => c.trackId === sourceId) ? p : removeChannel(p, sourceId)
  }

  const onGrip = (event: ReactPointerEvent<HTMLElement>, clip: VClip, grip: ClipGrip) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    if (grip === 'body' && (event.shiftKey || event.metaKey || event.ctrlKey)) {
      const has = selection.includes(clip.id)
      onSelect(has ? selection.filter((s) => s !== clip.id) : [...selection, clip.id], clip.trackId)
      return
    }
    const keepGroup = grip === 'body' && selection.includes(clip.id)
    const base: VProject = {
      ...project,
      selection: keepGroup ? selection : [clip.id],
      activeTrack: clip.trackId,
    }
    onSelect(base.selection, clip.trackId)
    const x0 = event.clientX
    const scroll0 = scrollRef.current?.scrollLeft ?? 0
    const y0 = event.clientY
    const points = snapPoints(base, now(), [clip.id])
    const mediaDuration =
      media.get(clip.sourceId)?.duration ?? clip.offset + clip.duration * (clip.speed ?? 1)
    let dragging = false
    let last = base
    const sourceRow = tracks.findIndex((t) => t.id === clip.trackId)
    const kind: ChannelKind = channelKindOf(clip.kind)
    let insert: { index: number; start: number } | null = null
    capture(
      event,
      (e) => {
        if (!dragging && Math.hypot(e.clientX - x0, e.clientY - y0) < DRAG_PX) return
        dragging = true
        // Auto-scroll moves the lanes under the pointer: count it in.
        const dt = (e.clientX - x0 + (scrollRef.current?.scrollLeft ?? 0) - scroll0) / pps
        if (grip === 'body') {
          let start = clip.start + dt
          let at: number | null = null
          if (snap && !e.altKey) {
            const threshold = SNAP_PX / pps
            const head = snapTo(start, points, threshold)
            const tail = snapTo(start + clip.duration, points, threshold)
            const dHead = head === null ? Infinity : Math.abs(head - start)
            const dTail = tail === null ? Infinity : Math.abs(tail - start - clip.duration)
            if (dHead <= dTail && head !== null) {
              start = head
              at = head
            } else if (tail !== null) {
              start = tail - clip.duration
              at = tail
            }
          }
          start = Math.max(0, start)
          const zone = zoneAt(e.clientY, kind, { index: sourceRow, dy: e.clientY - y0 })
          let hint: InsertHint | null = null
          if (zone.type === 'new') {
            // The clip stays put (faded) until the drop makes its new channel.
            insert = { index: zone.index, start }
            last = base
            hint = { index: zone.index, kind, start, duration: clip.duration, name: clip.name }
          } else {
            insert = null
            last = moveClip(base, clip.id, zone.channel.id, start)
          }
          const view = last
          inFrame(() => {
            setSnappedAt(at)
            setInsertHint(hint)
            setGhostId(hint ? clip.id : null)
            setDragView(view)
          })
        } else {
          const edge = grip === 'start' ? clip.start : clipEnd(clip)
          const s = snapped(edge + dt, points, e.altKey)
          last = trimClip(base, clip.id, grip, s.t, mediaDuration)
          const view = last
          inFrame(() => {
            setSnappedAt(s.at)
            setDragView(view)
          })
        }
      },
      () => {
        endFrame()
        setSnappedAt(null)
        setGhostId(null)
        setInsertHint(null)
        setDragView(null)
        if (dragging && insert) {
          // One undo step: make the channel, put it in place, move the clip in.
          const added = addChannel(base, kind)
          const placed = reorderChannel(added.project, added.channel.id, insert.index)
          onCommit(
            dropEmptySource(
              moveClip(placed, clip.id, added.channel.id, insert.start),
              clip.id,
              clip.trackId,
            ),
            base,
          )
        } else if (dragging) onCommit(dropEmptySource(last, clip.id, clip.trackId), base)
      },
      scrollRef.current,
    )
  }

  // A stable handle for the memoized clips: only the dragged one re-renders.
  const gripRef = useRef(onGrip)
  gripRef.current = onGrip
  const stableGrip = useCallback(
    (event: ReactPointerEvent<HTMLElement>, clip: VClip, grip: ClipGrip) =>
      gripRef.current(event, clip, grip),
    [],
  )

  /**
   * Dragging either end of a transition band sets its length, symmetric
   * around the cut. Snaps to tenths of a second; Alt for free values.
   */
  const resizeTransition = (event: ReactPointerEvent<HTMLElement>, clip: VClip) => {
    if (event.button !== 0 || !clip.transition) return
    event.preventDefault()
    event.stopPropagation()
    const base = project
    const settings = clip.transition
    const cut = clipEnd(clip)
    let last = base
    capture(
      event,
      (e) => {
        const raw = 2 * Math.abs(timeAt(e.clientX) - cut)
        const duration = e.altKey ? raw : Math.round(raw * 10) / 10
        last = setTransition(base, clip.id, { ...settings, duration })
        const view = last
        inFrame(() => setDragView(view))
      },
      () => {
        endFrame()
        setDragView(null)
        if (last !== base) onCommit(last, base)
        onCut(clip.id)
      },
      scrollRef.current,
    )
  }

  /* Reordering channels by their grip. */

  const onReorderGrip = (
    event: ReactPointerEvent<HTMLElement>,
    channel: Channel,
    index: number,
  ) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    setReorder({ id: channel.id, index })
    let target = index
    capture(
      event,
      (e) => {
        const top = contentRef.current?.getBoundingClientRect().top ?? 0
        const y = e.clientY - top
        // Insertion point: before the first row whose middle is below the pointer.
        let slot = tracks.length
        for (let i = 0; i < tracks.length; i++) {
          if (y < tops.list[i] + ROW_H[tracks[i].kind] / 2) {
            slot = i
            break
          }
        }
        target = slot > index ? slot - 1 : slot
        setReorder({ id: channel.id, index: slot })
      },
      () => {
        setReorder(null)
        if (target !== index) onChannelReorder(channel.id, target)
      },
    )
  }

  /* Dropping media, frames and files. */

  /**
   * The picture clip under the pointer when an effect is dragged over the
   * middle of a visual row (its top and bottom edges still make a channel).
   */
  const effectClipAt = (e: DragEvent, channel: Channel, item: DragPayload): string | null => {
    if (item.type !== 'effect' || channel.kind !== 'visual') return null
    const zone = zoneAt(e.clientY, 'visual')
    if (zone.type !== 'into' || zone.channel.id !== channel.id) return null
    const t = timeAt(e.clientX)
    return clips.find((c) => c.trackId === channel.id && t >= c.start && t < clipEnd(c))?.id ?? null
  }

  const dropTime = (clientX: number, channelId: string) => {
    const t = timeAt(clientX)
    const under = clips.find((c) => c.trackId === channelId && t >= c.start && t < clipEnd(c))
    return under ? clipEnd(under) : t
  }
  const laneDrop = (channel: Channel | null) => ({
    onDragOver: (e: DragEvent) => {
      const item = dragged(e)
      if (!item || (item !== 'files' && item.type === 'transition')) return
      e.preventDefault()
      e.stopPropagation()
      e.dataTransfer.dropEffect = 'copy'
      const kind = kindOf(item)
      const onClip = channel && item !== 'files' ? effectClipAt(e, channel, item) : null
      setFxClip(onClip)
      if (onClip) {
        setDropTarget(null)
        setInsertHint(null)
        return
      }
      const zone = channel ? zoneAt(e.clientY, kind) : null
      if (
        zone?.type === 'new' &&
        kind &&
        item !== 'files' &&
        (item.type === 'media' || item.type === 'effect' || item.type === 'text')
      ) {
        const m = item.type === 'media' ? media.get(item.mediaId) : undefined
        const fx = item.type === 'effect' ? effectById(item.id) : undefined
        const tx = item.type === 'text' ? textPresetById(item.preset) : undefined
        const at = timeAt(e.clientX)
        setDropTarget(null)
        setInsertHint((h) =>
          h?.index === zone.index && h.kind === kind && Math.abs(h.start - at) < 0.5 / pps
            ? h
            : {
                index: zone.index,
                kind,
                start: at,
                duration: fx
                  ? DEFAULT_EFFECT_DURATION
                  : tx
                    ? DEFAULT_TEXT_DURATION
                    : m
                      ? m.kind === 'image'
                        ? DEFAULT_IMAGE_DURATION
                        : m.duration
                      : 3,
                name: fx?.name ?? tx?.sample.split('\n')[0] ?? m?.name ?? 'Text',
              },
        )
        return
      }
      setInsertHint(null)
      const ok = !channel || !kind || channel.kind === kind
      const at = channel ? dropTime(e.clientX, channel.id) : 0
      setDropTarget((d) =>
        d?.channelId === (channel?.id ?? null) && Math.abs(d.at - at) < 0.5 / pps && d.ok === ok
          ? d
          : { channelId: channel?.id ?? null, at, ok },
      )
    },
    onDragLeave: (e: DragEvent) => {
      if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
      setDropTarget((d) => (d?.channelId === (channel?.id ?? null) ? null : d))
      setFxClip(null)
    },
    onDrop: (e: DragEvent) => {
      const item = dragged(e)
      if (!item || (item !== 'files' && item.type === 'transition')) return
      e.preventDefault()
      e.stopPropagation()
      setDropTarget(null)
      setInsertHint(null)
      setFxClip(null)
      const onClip = channel && item !== 'files' ? effectClipAt(e, channel, item) : null
      if (onClip && channel && item !== 'files') {
        onDrop(item, { channelId: channel.id, at: timeAt(e.clientX), clipId: onClip })
        return
      }
      const payload: DropItem =
        item === 'files' ? { type: 'files', files: [...e.dataTransfer.files] } : item
      const zone = channel ? zoneAt(e.clientY, kindOf(item)) : null
      if (zone?.type === 'new') {
        onDrop(payload, { channelId: 'new', at: timeAt(e.clientX), index: zone.index })
        return
      }
      onDrop(
        payload,
        channel ? { channelId: channel.id, at: dropTime(e.clientX, channel.id) } : null,
      )
    },
  })
  useEffect(() => {
    const clear = () => {
      setDropTarget(null)
      setInsertHint(null)
      setFxClip(null)
    }
    window.addEventListener('dragend', clear)
    window.addEventListener('drop', clear)
    return () => {
      window.removeEventListener('dragend', clear)
      window.removeEventListener('drop', clear)
    }
  }, [])

  /* Ruler. */

  const step = tickStep(1, pps, 84)
  const ticks = useMemo(() => {
    const first = Math.max(0, Math.floor((view.left - 100) / pps / step) * step)
    const last = (view.left + view.width + 100) / pps
    const list: number[] = []
    for (let t = first; t <= last; t += step) list.push(Math.round(t * 1000) / 1000)
    return list
  }, [view, pps, step])
  const gridPx = step * pps

  /* Cuts between touching picture clips: transition markers. */
  const cuts = useMemo(
    () =>
      clips
        .filter((c) => c.kind !== 'audio' && c.kind !== 'effect')
        .flatMap((c) => {
          const next = nextClip(shown, c)
          return next ? [{ clip: c, at: clipEnd(c) }] : []
        }),
    [clips, shown],
  )

  /** Middle-button drag pans the timeline both ways, like a hand tool. */
  const pan = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 1) return
    const el = scrollRef.current
    if (!el) return
    event.preventDefault()
    event.stopPropagation()
    const start = { x: event.clientX, y: event.clientY, left: el.scrollLeft, top: el.scrollTop }
    setPanning(true)
    capture(
      event,
      (e) => {
        el.scrollLeft = start.left - (e.clientX - start.x)
        el.scrollTop = start.top - (e.clientY - start.y)
      },
      () => setPanning(false),
    )
  }

  const total = laneWidth / pps

  /**
   * The virtual channel where a drop would create one: a row as tall as a
   * real channel, outlined with a dashed border in the new channel's color,
   * holding a dashed ghost of what lands in it.
   */
  const newRow = (() => {
    if (!insertHint) return null
    const used = new Set(tracks.map((t) => t.color))
    const color = CHANNEL_COLORS.find((c) => !used.has(c)) ?? '#a855f7'
    const KindIcon =
      insertHint.kind === 'audio' ? Music : insertHint.kind === 'effect' ? WandSparkles : Video
    const label = `New ${{ audio: 'audio', visual: 'video', effect: 'effect' }[insertHint.kind]} channel`
    const index = insertHint.index
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: a drop target shown only during a drag; the footer buttons add channels for everyone
      <div
        className="flex"
        style={{ height: hintH }}
        onDragOver={(e) => {
          const item = dragged(e)
          if (!item || item === 'files' || item.type === 'transition') return
          e.preventDefault()
          e.stopPropagation()
          e.dataTransfer.dropEffect = 'copy'
          const at = timeAt(e.clientX)
          setInsertHint((h) => (h && Math.abs(h.start - at) >= 0.5 / pps ? { ...h, start: at } : h))
        }}
        onDrop={(e) => {
          const item = dragged(e)
          if (!item || item === 'files' || item.type === 'transition') return
          e.preventDefault()
          e.stopPropagation()
          setInsertHint(null)
          onDrop(item, { channelId: 'new', at: timeAt(e.clientX), index })
        }}
      >
        <div
          className="sticky left-0 z-20 shrink-0 bg-white p-1 dark:bg-[#150d2a]"
          style={{ width: LABEL_W }}
        >
          <div
            className="flex h-full items-center gap-2 rounded-lg border-2 border-dashed px-3 text-xs font-semibold"
            style={{ borderColor: color, background: `${color}1f`, color }}
          >
            <span
              className="grid size-6 place-items-center rounded-md text-white"
              style={{ background: color }}
            >
              <Plus className="size-4" aria-hidden="true" />
            </span>
            <KindIcon className="size-4" aria-hidden="true" />
            {label}
          </div>
        </div>
        <div className="pointer-events-none relative flex-1">
          <div
            className="absolute inset-1 rounded-lg border-2 border-dashed"
            style={{ borderColor: `${color}b3`, background: `${color}14` }}
          />
          <div
            className="absolute top-2 bottom-2 flex items-start overflow-hidden rounded-md border-2 border-dashed px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap text-white shadow-lg"
            style={{
              left: insertHint.start * pps,
              width: Math.max(8, insertHint.duration * pps),
              borderColor: color,
              background: `${color}73`,
            }}
          >
            {insertHint.name}
          </div>
        </div>
      </div>
    )
  })()

  return (
    <div className="flex flex-col gap-1.5 lg:min-h-0 lg:flex-1">
      <Navigator
        project={project}
        total={total}
        start={view.left / pps}
        span={view.width / pps}
        headRef={navHeadRef}
        onScroll={(t) => {
          const el = scrollRef.current
          if (el) el.scrollLeft = t * pps
        }}
        onSpan={(span, edge) => {
          const start = view.left / pps
          const end = start + view.width / pps
          zoomAround(
            view.width / span,
            edge === 'end' ? start : end,
            edge === 'end' ? 0 : view.width,
          )
        }}
      />
      {/* biome-ignore lint/a11y/noStaticElementInteractions: middle-button panning is a mouse shortcut; the overview bar and scrollbars do the same for everyone */}
      <div
        ref={scrollRef}
        id="timeline-lanes"
        onPointerDownCapture={pan}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setInsertHint(null)
        }}
        onMouseDown={(e) => e.button === 1 && e.preventDefault()}
        className={cn(
          // From lg up the lanes fill the Timeline pane; below, they stop at a share of the screen.
          'relative max-h-[min(46vh,520px)] overflow-auto overscroll-contain rounded-xl border border-zinc-200/70 bg-zinc-50/70 lg:max-h-none lg:min-h-0 lg:flex-1 dark:border-white/10 dark:bg-black/30',
          panning && 'cursor-grabbing [&_*]:!cursor-grabbing',
        )}
      >
        <div
          ref={contentRef}
          className="relative select-none"
          style={{ width: LABEL_W + laneWidth, height }}
        >
          {/* Ruler. */}
          <div className="sticky top-0 z-30 flex" style={{ height: RULER_H }}>
            <div
              className="sticky left-0 z-10 flex shrink-0 items-center border-r border-b border-zinc-200/70 bg-white/95 px-2 text-[10px] font-medium tracking-wider text-zinc-500 uppercase dark:border-white/10 dark:bg-[#170f2c] dark:text-zinc-400"
              style={{ width: LABEL_W }}
            >
              Channels · top is in front
            </div>
            <div
              className="relative flex-1 cursor-ew-resize border-b border-zinc-200/70 bg-white/90 dark:border-white/10 dark:bg-[#140c27]/95"
              onPointerDown={(e) => scrub(e)}
            >
              {ticks.map((t) => (
                <span
                  key={t}
                  className="absolute bottom-0 h-2 w-px bg-zinc-400/70"
                  style={{ left: t * pps }}
                >
                  <span className="absolute bottom-2.5 left-1 font-mono text-[10px] whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400">
                    {formatTime(t, { ms: step < 1 })}
                  </span>
                  <span
                    className="absolute bottom-0 h-1 w-px bg-zinc-400/50"
                    style={{ left: gridPx / 2 }}
                  />
                </span>
              ))}
            </div>
            <div
              ref={headRef}
              className="pointer-events-none absolute top-0 left-0 z-[5] h-full w-0"
            >
              <svg
                viewBox="0 0 20 28"
                className="absolute top-0 left-0 h-6 w-[17px] -translate-x-1/2 drop-shadow-[0_2px_6px_rgba(217,70,239,0.6)]"
                aria-hidden="true"
              >
                <path
                  d="M2 2h16v14l-8 10-8-10z"
                  className="fill-fuchsia-500"
                  stroke="white"
                  strokeWidth="2"
                />
              </svg>
            </div>
          </div>

          {insertHint?.index === 0 && newRow}
          {tracks.map((channel, index) => {
            const own = clips.filter((c) => c.trackId === channel.id)
            const rowH = ROW_H[channel.kind]
            const dropping = dropTarget?.channelId === channel.id
            const dimmed = channel.kind === 'audio' ? channel.muted : !channel.visible
            return (
              <Fragment key={channel.id}>
                <div className="flex" style={{ height: rowH }}>
                  <div className="sticky left-0 z-20 shrink-0" style={{ width: LABEL_W }}>
                    <ChannelLabel
                      channel={channel}
                      label={channelLabel(shown, channel)}
                      matte={stencils.has(channel.id)}
                      index={index}
                      count={tracks.length}
                      active={channel.id === activeTrack}
                      onActivate={() => onSelect(selection, channel.id)}
                      onChange={(patch) => onChannelChange(channel.id, patch)}
                      onMove={(d) => onChannelMove(channel.id, d)}
                      onRemove={() => onChannelRemove(channel.id)}
                      onDuplicate={() => onChannelDuplicate(channel.id)}
                      onGrip={(e) => onReorderGrip(e, channel, index)}
                    />
                  </div>
                  {/* biome-ignore lint/a11y/noStaticElementInteractions: double click on a text clip types into it; Enter does the same from the keyboard */}
                  <div
                    className={cn(
                      'relative isolate flex-1 border-b border-zinc-200/70 dark:border-white/10',
                      channel.id === activeTrack
                        ? 'bg-purple-500/[0.06]'
                        : index % 2
                          ? 'bg-zinc-900/[0.015]'
                          : '',
                      dropping &&
                        dropTarget?.ok &&
                        'bg-purple-500/15 outline-2 -outline-offset-2 outline-purple-500',
                      dropping &&
                        !dropTarget?.ok &&
                        'bg-amber-500/10 outline-2 -outline-offset-2 outline-amber-400',
                    )}
                    style={{
                      backgroundImage: `repeating-linear-gradient(to right, rgb(113 113 122 / 0.12) 0 1px, transparent 1px ${gridPx}px)`,
                    }}
                    onPointerDown={(e) => scrub(e, channel.id)}
                    onDoubleClick={(e) => {
                      const t = timeAt(e.clientX)
                      const hit = own.find(
                        (c) => c.kind === 'text' && t >= c.start && t < clipEnd(c),
                      )
                      if (hit) onEditText(hit.id)
                    }}
                    {...laneDrop(channel)}
                  >
                    {own.map((clip) => (
                      <ClipView
                        key={clip.id}
                        clip={clip}
                        color={channel.color}
                        selected={selection.includes(clip.id)}
                        dimmed={dimmed || clip.id === ghostId}
                        effectDrop={fxClip === clip.id}
                        pps={pps}
                        viewLeft={view.left}
                        viewWidth={view.width}
                        height={rowH}
                        item={media.get(clip.sourceId)}
                        peaks={
                          clip.kind === 'audio' ? sources.get(clip.sourceId)?.peaks : undefined
                        }
                        onGrip={stableGrip}
                      />
                    ))}
                    {keyClip?.trackId === channel.id && (
                      <TimelineKeys
                        clip={keyClip}
                        pps={pps}
                        height={rowH}
                        time={time}
                        onSeek={onSeek}
                        onChange={(update) =>
                          onCommit(mapClip(project, keyClip.id, update), project)
                        }
                      />
                    )}
                    {cuts
                      .filter((c) => c.clip.trackId === channel.id && c.clip.transition)
                      .map(({ clip, at }) => {
                        const d = clip.transition?.duration ?? 0
                        const w = d * pps
                        return (
                          <div
                            key={`band-${clip.id}`}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-1.5 z-[15] rounded-md border border-white/70 bg-[repeating-linear-gradient(135deg,rgb(255_255_255/0.22)_0_4px,transparent_4px_8px)] shadow-[0_0_0_1px_rgb(147_51_234/0.6)]"
                            style={{ left: (at - d / 2) * pps, width: w }}
                          >
                            {w > 70 && (
                              <span className="absolute bottom-0.5 left-1 font-mono text-[9px] font-semibold text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.8)]">
                                {d.toFixed(2)}s
                              </span>
                            )}
                            {(['start', 'end'] as const).map((side) => (
                              <span
                                key={side}
                                title="Drag to change the transition length"
                                onPointerDown={(e) => resizeTransition(e, clip)}
                                className={cn(
                                  'pointer-events-auto absolute inset-y-0 w-2.5 cursor-ew-resize touch-none rounded-sm bg-white/0 hover:bg-white/60',
                                  side === 'start' ? '-left-1.5' : '-right-1.5',
                                )}
                              >
                                <span className="absolute inset-y-2 left-1/2 w-0.5 -translate-x-1/2 rounded bg-white" />
                              </span>
                            ))}
                          </div>
                        )
                      })}
                    {cuts
                      .filter((c) => c.clip.trackId === channel.id)
                      .map(({ clip, at }) => {
                        const def = clip.transition ? transitionById(clip.transition.id) : undefined
                        return (
                          <button
                            key={clip.id}
                            type="button"
                            title={
                              def
                                ? `${def.name}, ${clip.transition?.duration}s`
                                : 'Add a transition'
                            }
                            aria-label={def ? `Transition: ${def.name}` : 'Add a transition'}
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => onCut(clip.id)}
                            onDragOver={(e) => {
                              const item = dragged(e)
                              if (item && item !== 'files' && item.type === 'transition') {
                                e.preventDefault()
                                e.stopPropagation()
                                setCutHover(clip.id)
                              }
                            }}
                            onDragLeave={() => setCutHover(null)}
                            onDrop={(e) => {
                              const item = dragged(e)
                              setCutHover(null)
                              if (item && item !== 'files' && item.type === 'transition') {
                                e.preventDefault()
                                e.stopPropagation()
                                onCutDrop(clip.id, item.id)
                              }
                            }}
                            className={cn(
                              'absolute z-20 grid size-6 -translate-x-1/2 place-items-center rounded-md border-[1.5px] border-white transition',
                              def
                                ? 'bg-purple-600 text-white shadow-md shadow-purple-900/50'
                                : 'bg-zinc-900/50 text-white opacity-0 hover:opacity-100 focus-visible:opacity-100',
                              cutHover === clip.id &&
                                'scale-125 opacity-100 ring-2 ring-fuchsia-400',
                            )}
                            style={{ left: at * pps, top: rowH / 2 - 12 }}
                          >
                            {def ? (
                              <svg
                                viewBox="0 0 24 24"
                                className="size-3"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path d="M3 5l9 7-9 7zM21 5l-9 7 9 7z" />
                              </svg>
                            ) : (
                              <Plus className="size-3.5" aria-hidden="true" />
                            )}
                          </button>
                        )
                      })}
                    {dropping && dropTarget && (
                      <span
                        className={cn(
                          'pointer-events-none absolute inset-y-1 z-20 w-0.5 rounded shadow-[0_0_10px_2px]',
                          dropTarget.ok
                            ? 'bg-purple-500 shadow-purple-500/50'
                            : 'bg-amber-400 shadow-amber-400/50',
                        )}
                        style={{ left: dropTarget.at * pps }}
                      >
                        <span
                          className={cn(
                            'absolute top-0 left-1.5 rounded px-1 font-mono text-[10px] whitespace-nowrap text-white',
                            dropTarget.ok ? 'bg-purple-600' : 'bg-amber-600',
                          )}
                        >
                          {dropTarget.ok
                            ? `Drop at ${formatTime(dropTarget.at)}`
                            : 'Goes on a new channel of its kind'}
                        </span>
                      </span>
                    )}
                  </div>
                </div>
                {insertHint && insertHint.index === index + 1 && newRow}
              </Fragment>
            )
          })}
          {insertHint && !tracks.length && insertHint.index > 0 && newRow}

          {/* Footer: drop for a new channel, or add an empty one. */}
          <div
            className="sticky bottom-0 z-30 flex border-t border-zinc-200/70 bg-zinc-50/90 backdrop-blur dark:border-white/10 dark:bg-[#120b24]/90"
            style={{ height: FOOTER_H }}
          >
            <div
              className="sticky left-0 z-20 flex shrink-0 gap-2 p-2"
              style={{ width: LABEL_W + Math.min(view.width, laneWidth) }}
            >
              {/* As wide as the channel labels above, buttons sharing it evenly. */}
              <div className="grid shrink-0 grid-cols-3 gap-1.5" style={{ width: LABEL_W - 12 }}>
                <button
                  type="button"
                  onClick={() => onAddChannel('visual')}
                  title="Add video channel"
                  aria-label="Add video channel"
                  className="flex items-center justify-center gap-0.5 rounded-lg border border-purple-300/70 px-1 text-xs font-semibold text-purple-700 transition hover:border-purple-400 hover:bg-purple-500/10 dark:border-purple-400/30 dark:text-purple-300 dark:hover:border-purple-400/60"
                >
                  <Video className="size-4" aria-hidden="true" />
                  <Plus className="size-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onAddChannel('audio')}
                  title="Add audio channel"
                  aria-label="Add audio channel"
                  className="flex items-center justify-center gap-0.5 rounded-lg border border-purple-300/70 px-1 text-xs font-semibold text-purple-700 transition hover:border-purple-400 hover:bg-purple-500/10 dark:border-purple-400/30 dark:text-purple-300 dark:hover:border-purple-400/60"
                >
                  <Music className="size-4" aria-hidden="true" />
                  <Plus className="size-3" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onAddChannel('effect')}
                  title="Add effect channel"
                  aria-label="Add effect channel"
                  className="flex items-center justify-center gap-0.5 rounded-lg border border-purple-300/70 px-1 text-xs font-semibold text-purple-700 transition hover:border-purple-400 hover:bg-purple-500/10 dark:border-purple-400/30 dark:text-purple-300 dark:hover:border-purple-400/60"
                >
                  <WandSparkles className="size-4" aria-hidden="true" />
                  <Plus className="size-3" aria-hidden="true" />
                </button>
              </div>
              <div
                {...laneDrop(null)}
                className={cn(
                  'flex flex-1 items-center justify-center rounded-xl border-2 border-dashed text-xs font-medium transition',
                  dropTarget?.channelId === null
                    ? 'border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-200'
                    : 'border-zinc-300/80 text-zinc-500 dark:border-white/15 dark:text-zinc-400',
                )}
              >
                {dropTarget?.channelId === null
                  ? 'Release for a new channel'
                  : 'Drop media here for a new channel'}
              </div>
            </div>
          </div>

          {reorder && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-0 z-40 h-0.5 rounded bg-purple-500 shadow-[0_0_8px_2px] shadow-purple-500/60"
              style={{
                top: reorder.index < tracks.length ? tops.list[reorder.index] : tops.end,
                width: LABEL_W + view.width,
              }}
            />
          )}

          {snappedAt !== null && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-0 z-30 w-0"
              style={{ left: LABEL_W + snappedAt * pps, height: rowsEnd }}
            >
              <span className="absolute inset-y-0 left-0 w-px -translate-x-1/2 border-l-[1.5px] border-dashed border-amber-300 shadow-[0_0_10px_2px] shadow-amber-300/50" />
              <span className="absolute top-8 left-1.5 rounded bg-amber-300 px-1 font-mono text-[10px] font-semibold whitespace-nowrap text-zinc-900 tabular-nums">
                snap {formatTime(snappedAt)}
              </span>
            </div>
          )}

          <div
            ref={lineRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 z-10 w-0"
            style={{ height: rowsEnd }}
          >
            <span className="absolute inset-y-0 left-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_12px_2px] shadow-fuchsia-500/70" />
          </div>
        </div>
      </div>
    </div>
  )
}

/** Narrowest window the overview lets you drag, in pixels. */
const NAV_MIN_PX = 16

/**
 * Overview of the whole project above the timeline: every clip as a thin
 * bar in its channel color, the visible part as a window. Drag the window
 * to scroll, click outside it to jump there, drag its edges to zoom.
 */
function Navigator({
  project,
  total,
  start,
  span,
  headRef,
  onScroll,
  onSpan,
}: {
  project: VProject
  total: number
  start: number
  span: number
  headRef: Ref<HTMLSpanElement>
  onScroll: (start: number) => void
  onSpan: (span: number, edge: 'start' | 'end') => void
}) {
  const barRef = useRef<HTMLDivElement>(null)
  const rows = project.tracks.length || 1
  const pct = (t: number) => `${(t / total) * 100}%`
  const secondsPerPx = () => total / (barRef.current?.clientWidth || 1)

  const drag = (event: ReactPointerEvent<HTMLElement>, mode: 'move' | 'start' | 'end') => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const x0 = event.clientX
    const s0 = start
    const e0 = start + span
    capture(
      event,
      (e) => {
        const dt = (e.clientX - x0) * secondsPerPx()
        const min = NAV_MIN_PX * secondsPerPx()
        if (mode === 'move') onScroll(clamp(s0 + dt, 0, Math.max(0, total - span)))
        else if (mode === 'end') onSpan(Math.max(min, e0 + dt - s0), 'end')
        else onSpan(Math.max(min, e0 - (s0 + dt)), 'start')
      },
      () => {},
    )
  }

  /** A press outside the window centers it there, then keeps following the pointer. */
  const jump = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    const bar = barRef.current
    if (!bar) return
    const at = (clientX: number) =>
      clamp(
        ((clientX - bar.getBoundingClientRect().left) / bar.clientWidth) * total - span / 2,
        0,
        Math.max(0, total - span),
      )
    onScroll(at(event.clientX))
    capture(
      event,
      (e) => onScroll(at(e.clientX)),
      () => {},
    )
  }

  return (
    <div className="flex shrink-0 items-center gap-3">
      {/* Lines the bar up with the lanes; the mouse hints live in the Shortcuts button. */}
      <span
        aria-hidden="true"
        className="hidden shrink-0 pl-2 text-[10px] font-medium tracking-wider text-zinc-500 uppercase sm:block dark:text-zinc-400"
        style={{ width: LABEL_W - 12 }}
      >
        Overview
      </span>
      <div
        ref={barRef}
        role="scrollbar"
        aria-label="Timeline overview"
        aria-controls="timeline-lanes"
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(start)}
        tabIndex={0}
        onPointerDown={jump}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowLeft' ? -span / 4 : e.key === 'ArrowRight' ? span / 4 : 0
          if (!step) return
          e.preventDefault()
          e.stopPropagation()
          onScroll(clamp(start + step, 0, Math.max(0, total - span)))
        }}
        className="relative h-5 flex-1 cursor-pointer touch-none overflow-hidden rounded-md border border-zinc-200/70 bg-zinc-900/[0.04] select-none focus-visible:ring-2 focus-visible:ring-purple-500 dark:border-white/10 dark:bg-white/[0.04]"
      >
        {project.clips.map((c) => {
          const row = project.tracks.findIndex((t) => t.id === c.trackId)
          const color = project.tracks[row]?.color ?? '#a855f7'
          return (
            <span
              key={c.id}
              aria-hidden="true"
              className="absolute rounded-[2px] opacity-80"
              style={{
                left: pct(c.start),
                width: pct(c.duration),
                top: `calc(${(row / rows) * 100}% + 3px)`,
                height: `max(2px, calc(${100 / rows}% - 4px))`,
                background: color,
              }}
            />
          )
        })}
        <span
          ref={headRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 -translate-x-1/2 bg-fuchsia-500"
        />
        <div
          aria-hidden="true"
          onPointerDown={(e) => drag(e, 'move')}
          className="group absolute inset-y-0 z-20 cursor-grab rounded-md border-2 border-purple-500 bg-purple-500/15 active:cursor-grabbing"
          style={{ left: pct(start), width: `max(${NAV_MIN_PX}px, ${pct(Math.min(span, total))})` }}
        >
          <span
            onPointerDown={(e) => drag(e, 'start')}
            title="Drag to zoom"
            className="absolute inset-y-0 -left-1 w-2 cursor-ew-resize"
          />
          <span
            onPointerDown={(e) => drag(e, 'end')}
            title="Drag to zoom"
            className="absolute inset-y-0 -right-1 w-2 cursor-ew-resize"
          />
        </div>
      </div>
    </div>
  )
}
