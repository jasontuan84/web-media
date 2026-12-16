import {
  ArrowLeftToLine,
  ArrowRightToLine,
  CircleAlert,
  Columns3,
  Combine,
  Download,
  FileArchive,
  Keyboard,
  ListRestart,
  Magnet,
  Minus,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Scissors,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { DropOverlay, FileDropArea, useWindowFileDrop } from '@/components/tool/FileDropArea'
import { Button } from '@/components/ui/Button'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'
import { takePendingFile } from '@/lib/pendingFile'
import { player, usePlaybackTime, usePlayerState } from '@/lib/player'
import { zipFiles } from '@/lib/zip'
import { useFFmpeg } from '@/wasm'
import { formatOrder, formats, isLossy } from '../convert/formats'
import { ClipTimeline, clipLabel } from './ClipTimeline'
import {
  type Clip,
  historyReducer,
  initialTimeline,
  mergeWithNext,
  moveCut,
  setRemoved,
  splitAt,
  splitEvenly,
  splitRange,
  type Timeline,
  toPart,
} from './clips'
import { LengthPicker } from './LengthPicker'
import { PartRow } from './PartRow'
import { SourceCard } from './SourceCard'
import { clampRange, formatTime, partFileName, type SplitTarget, targetFormat } from './split'
import { TimeField } from './TimeField'
import { useSplitExport } from './useSplitExport'
import { acceptAttribute, PLAYER_ID, useSplitSource } from './useSplitSource'

const CLIP_COLORS = [
  '#a855f7',
  '#ec4899',
  '#6366f1',
  '#d946ef',
  '#8b5cf6',
  '#f472b6',
  '#818cf8',
  '#c084fc',
]
const ZOOMS = [1, 2, 4, 8, 16, 32]
const zoomIn = (z: number) => ZOOMS[Math.min(ZOOMS.indexOf(z) + 1, ZOOMS.length - 1)]
const zoomOut = (z: number) => ZOOMS[Math.max(ZOOMS.indexOf(z) - 1, 0)]

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

export default function AudioSplitTool() {
  const { stage, progress, error, pendingFile, source, load, reset } = useSplitSource()
  const exporter = useSplitExport(source)
  const { status: engineStatus, load: warmUp } = useFFmpeg()
  const replaceInput = useRef<HTMLInputElement>(null)

  const [history, dispatch] = useReducer(historyReducer, {
    past: [],
    present: initialTimeline(0),
    future: [],
  })
  const { clips, selected } = history.present
  const [draft, setDraft] = useState({ start: 0, end: 0 })
  const [rangeActive, setRangeActive] = useState(false)
  /** When set, End follows Start + this length. Editing End by hand clears it. */
  const [rangeLength, setRangeLength] = useState<number | null>(null)
  const [cursor, setCursor] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [snap, setSnap] = useState(true)
  const [target, setTarget] = useState<SplitTarget>('source')
  const [evenOpen, setEvenOpen] = useState(false)
  const [evenCount, setEvenCount] = useState(4)
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'warn' } | null>(null)
  const [zipping, setZipping] = useState(false)

  const duration = source?.duration ?? 0
  const { id: activeId, playing: playerPlaying } = usePlayerState()
  const active = activeId === PLAYER_ID
  const playing = active && playerPlaying
  const liveTime = usePlaybackTime(PLAYER_ID, cursor)
  const time = active ? liveTime : cursor

  // Fresh timeline for every new file.
  useEffect(() => {
    if (!source) return
    dispatch({ type: 'reset', timeline: initialTimeline(source.duration) })
    setDraft(clampRange(0, Math.min(source.duration, 10), source.duration))
    setRangeLength(null)
    setCursor(0)
    setZoom(1)
    setNotice(null)
  }, [source])

  // Remember where playback stopped.
  useEffect(() => {
    if (active && !playerPlaying) setCursor(player.time())
  }, [active, playerPlaying])

  useEffect(() => {
    warmUp().catch(() => undefined)
    const file = takePendingFile()
    if (file) load(file)
  }, [warmUp, load])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 3000)
    return () => clearTimeout(timer)
  }, [notice])

  const pick = useCallback((files: File[]) => files[0] && load(files[0]), [load])
  const dragging = useWindowFileDrop(pick, !exporter.running)

  /* Playback. */

  const seek = useCallback(
    (t: number) => {
      if (!source) return
      const clamped = Math.min(Math.max(t, 0), source.duration)
      setCursor(clamped)
      player.seekTo(PLAYER_ID, source.url, clamped)
    },
    [source],
  )

  const togglePlay = useCallback(() => {
    if (!source) return
    if (playing) return player.pause()
    const from = time >= source.duration - 0.05 ? 0 : time
    player.seekTo(PLAYER_ID, source.url, from)
    player.toggle(PLAYER_ID, source.url)
  }, [source, playing, time])

  const playClip = useCallback(
    (clip: Clip) => {
      if (!source) return
      if (playing && time >= clip.start && time < clip.end) return player.pause()
      player.playRange(PLAYER_ID, source.url, clip.start, clip.end)
    },
    [source, playing, time],
  )

  /* Editing. Every change goes through history, so it can be undone. */

  const commit = (timeline: Timeline) => dispatch({ type: 'commit', timeline })
  const select = useCallback((index: number | null) => dispatch({ type: 'select', index }), [])

  const split = useCallback(() => {
    const next = splitAt(history.present, time)
    if (next) return dispatch({ type: 'commit', timeline: next })
    setNotice({
      text: 'Too close to the edge of a clip. Move the playhead a little.',
      tone: 'warn',
    })
  }, [history.present, time])

  const toggleRemoved = useCallback(
    (index: number | null) => {
      if (index === null || !clips[index]) return
      dispatch({
        type: 'commit',
        timeline: setRemoved(history.present, index, !clips[index].removed),
      })
    },
    [history.present, clips],
  )

  /** The Delete key only deletes; restoring is a button or undo. */
  const deleteSelected = useCallback(() => {
    if (selected === null || !clips[selected] || clips[selected].removed) return
    dispatch({ type: 'commit', timeline: setRemoved(history.present, selected, true) })
  }, [history.present, clips, selected])

  const setRangeStart = useCallback(
    (t: number) =>
      setDraft((d) =>
        rangeLength !== null
          ? clampRange(t, t + rangeLength, duration)
          : clampRange(t, Math.max(d.end, t + 0.1), duration),
      ),
    [rangeLength, duration],
  )
  const setRangeEnd = useCallback(
    (t: number) => {
      setRangeLength(null)
      setDraft((d) => clampRange(Math.min(d.start, t - 0.1), t, duration))
    },
    [duration],
  )
  const pickLength = (seconds: number) => {
    setRangeLength(seconds)
    setDraft((d) => clampRange(d.start, d.start + seconds, duration))
  }
  /** The picked length does not fit before the end of the file. */
  const rangeTrimmed = rangeLength !== null && draft.end - draft.start < rangeLength - 0.0005

  const applyRange = () => {
    const next = splitRange(history.present, draft.start, draft.end)
    if (!next) return setNotice({ text: 'The range is too short.', tone: 'warn' })
    commit(next)
    seek(Math.min(draft.start, draft.end))
    setNotice({ text: `Clip ${clipLabel(next.selected ?? 0)} is ready.`, tone: 'info' })
    // Line up the next range right after this one, same length.
    const length = rangeLength ?? Math.abs(draft.end - draft.start)
    const end = Math.max(draft.start, draft.end)
    if (end < duration - 0.1) setDraft(clampRange(end, end + length, duration))
  }

  /** Back to one untouched clip. Undoable, so no confirmation. */
  const pristine = clips.length === 1 && !clips[0]?.removed
  const resetAll = () => {
    if (pristine) return
    commit(initialTimeline(duration))
    setNotice({ text: 'All splits cleared. Press ⌘Z to undo.', tone: 'info' })
  }

  const applyEven = () => {
    const next = splitEvenly(duration, evenCount)
    setEvenOpen(false)
    if (!next) return setNotice({ text: 'Those clips would be too short.', tone: 'warn' })
    commit(next)
    setNotice({ text: `Split into ${evenCount} equal clips.`, tone: 'info' })
  }

  /* Export. */

  const kept = useMemo(() => clips.filter((c) => !c.removed).map(toPart), [clips])
  const format = source ? targetFormat(target, source.format) : undefined
  const nameOf = (clip: Clip) => {
    const index = kept.findIndex((p) => p.start === clip.start && p.end === clip.end)
    return source && format && index >= 0
      ? partFileName(source.file.name, index, kept.length, format)
      : undefined
  }
  const exportedCount = kept.filter((p) => exporter.get(p, target)).length
  const pendingCount = kept.length - exportedCount

  async function downloadAll() {
    if (!source || !format) return
    const files = kept.flatMap((part, i) => {
      const result = exporter.get(part, target)
      return result
        ? [{ name: partFileName(source.file.name, i, kept.length, format), blob: result.blob }]
        : []
    })
    if (files.length === 1) return downloadBlob(files[0].blob, files[0].name)
    setZipping(true)
    try {
      const base = source.file.name.replace(/\.[^.]+$/, '')
      downloadBlob(await zipFiles(files), `${base} - parts.zip`)
    } finally {
      setZipping(false)
    }
  }

  /* Keyboard shortcuts. */

  useEffect(() => {
    if (!source) return
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.altKey) return
      const key = event.key.toLowerCase()
      if (event.metaKey || event.ctrlKey) {
        const redo = (key === 'z' && event.shiftKey) || key === 'y'
        if (key !== 'z' && key !== 'y') return
        event.preventDefault()
        dispatch({ type: redo ? 'redo' : 'undo' })
        return
      }
      const nudge = event.shiftKey ? 1 : 0.1
      const actions: Record<string, () => void> = {
        ' ': togglePlay,
        arrowleft: () => seek(time - nudge),
        arrowright: () => seek(time + nudge),
        home: () => seek(0),
        end: () => seek(source.duration),
        '+': () => setZoom(zoomIn),
        '=': () => setZoom(zoomIn),
        '-': () => setZoom(zoomOut),
        s: split,
        delete: deleteSelected,
        backspace: deleteSelected,
        escape: () => select(null),
        n: () => setSnap((on) => !on),
        i: () => setRangeStart(time),
        o: () => setRangeEnd(time),
      }
      const action = actions[key]
      if (!action) return
      // Space on a focused button would also click it.
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [source, togglePlay, seek, time, split, deleteSelected, select, setRangeStart, setRangeEnd])

  /* Render. */

  const hiddenInput = (
    <input
      ref={replaceInput}
      type="file"
      accept={acceptAttribute}
      className="sr-only"
      tabIndex={-1}
      onChange={(event) => {
        pick([...(event.target.files ?? [])])
        event.target.value = ''
      }}
    />
  )

  if (!pendingFile) {
    return (
      <div className="space-y-4">
        <DropOverlay visible={dragging} label="Drop to open" />
        <FileDropArea
          onFiles={pick}
          accept={acceptAttribute}
          multiple={false}
          title="Drop an audio or video file"
          subtitle={
            <>
              MP3, M4A, WAV, FLAC, or a video (MP4, MOV, WebM…).
              <br />
              Audio is extracted from videos automatically.
            </>
          }
        />
        <EngineNote status={engineStatus} />
      </div>
    )
  }

  const targetOptions: SegmentOption<SplitTarget>[] = source
    ? [
        {
          value: 'source',
          label: 'Original',
          hint: `${formats[source.format].label} · ${isLossy(source.format) ? 'no re-encode' : 'lossless'}`,
        },
        ...formatOrder
          .filter((f) => f !== source.format)
          .map((f) => ({ value: f as SplitTarget, label: formats[f].label, hint: 'Re-encode' })),
      ]
    : []

  const current = selected !== null ? clips[selected] : undefined

  return (
    <div className="space-y-6">
      <DropOverlay visible={dragging} label="Drop to open another file" />
      {hiddenInput}

      <SourceCard
        stage={stage}
        progress={progress}
        file={pendingFile}
        source={source}
        onReplace={() => replaceInput.current?.click()}
      />

      {stage === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
          <p className="flex-1">{error}</p>
          <Button size="sm" onClick={reset}>
            Choose another file
          </Button>
        </div>
      )}

      {source && (
        <>
          <section aria-label="Editor" className="glass space-y-4 rounded-3xl p-4 sm:p-6">
            {/* Toolbar. */}
            <div role="toolbar" aria-label="Edit" className="flex flex-wrap items-center gap-2">
              <ToolButton
                label="Undo"
                shortcut="⌘Z"
                disabled={history.past.length === 0}
                onClick={() => dispatch({ type: 'undo' })}
              >
                <Undo2 className="size-4" />
              </ToolButton>
              <ToolButton
                label="Redo"
                shortcut="⌘⇧Z"
                disabled={history.future.length === 0}
                onClick={() => dispatch({ type: 'redo' })}
              >
                <Redo2 className="size-4" />
              </ToolButton>
              <span className="mx-1 h-6 w-px bg-zinc-300 dark:bg-white/10" aria-hidden="true" />
              <Button variant="primary" onClick={split} title="Split at playhead (S)">
                <Scissors className="size-4" aria-hidden="true" />
                Split
                <kbd className="hidden rounded bg-white/20 px-1.5 font-mono text-xs sm:inline">
                  S
                </kbd>
              </Button>
              <Button
                onClick={() => toggleRemoved(selected)}
                disabled={!current}
                title={current ? undefined : 'Select a clip first'}
              >
                {current?.removed ? (
                  <RotateCcw className="size-4" aria-hidden="true" />
                ) : (
                  <Trash2 className="size-4" aria-hidden="true" />
                )}
                {current?.removed ? 'Restore' : 'Delete'}
              </Button>
              <div className="relative">
                <Button
                  variant="ghost"
                  aria-expanded={evenOpen}
                  onClick={() => setEvenOpen((o) => !o)}
                >
                  <Columns3 className="size-4" aria-hidden="true" />
                  Split evenly
                </Button>
                {evenOpen && (
                  <div className="glass absolute top-full left-0 z-50 mt-2 flex items-center gap-2 rounded-2xl p-3 shadow-xl">
                    <label htmlFor="even-count" className="text-sm whitespace-nowrap">
                      Into
                    </label>
                    <input
                      id="even-count"
                      type="number"
                      min={2}
                      max={100}
                      value={evenCount}
                      // biome-ignore lint/a11y/noAutofocus: the popover exists to type this number
                      autoFocus
                      onChange={(e) =>
                        setEvenCount(Math.max(2, Math.min(100, Number(e.target.value) || 2)))
                      }
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') applyEven()
                        if (e.key === 'Escape') setEvenOpen(false)
                      }}
                      className="h-9 w-16 rounded-xl border border-zinc-200 bg-white/60 px-2 text-center text-sm tabular-nums outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/20 dark:border-white/10 dark:bg-white/[0.04]"
                    />
                    <span className="text-sm">equal clips</span>
                    <Button size="sm" variant="primary" onClick={applyEven}>
                      Apply
                    </Button>
                  </div>
                )}
              </div>

              <Button
                variant="ghost"
                onClick={resetAll}
                disabled={pristine}
                title="Remove all splits and restore deleted clips"
              >
                <ListRestart className="size-4" aria-hidden="true" />
                Reset
              </Button>

              <button
                type="button"
                aria-pressed={snap}
                onClick={() => setSnap((on) => !on)}
                title={`Snapping ${snap ? 'on' : 'off'} (N). Hold Alt while dragging to bypass.`}
                className={cn(
                  'ml-auto grid size-10 place-items-center rounded-xl transition',
                  snap
                    ? 'bg-amber-300/20 text-amber-600 ring-1 ring-amber-400/60 dark:text-amber-300'
                    : 'glass text-zinc-500 hover:text-purple-700 dark:text-zinc-400 dark:hover:text-purple-200',
                )}
              >
                <Magnet className="size-4" aria-hidden="true" />
                <span className="sr-only">Snap to splits</span>
              </button>
              <fieldset className="flex items-center gap-1">
                <legend className="sr-only">Zoom</legend>
                <ToolButton
                  label="Zoom out"
                  shortcut="−"
                  disabled={zoom === ZOOMS[0]}
                  onClick={() => setZoom(zoomOut)}
                >
                  <Minus className="size-4" />
                </ToolButton>
                <span className="w-10 text-center font-mono text-sm tabular-nums">{zoom}×</span>
                <ToolButton
                  label="Zoom in"
                  shortcut="+"
                  disabled={zoom === ZOOMS.at(-1)}
                  onClick={() => setZoom(zoomIn)}
                >
                  <Plus className="size-4" />
                </ToolButton>
              </fieldset>
            </div>

            <ClipTimeline
              peaks={source.peaks}
              duration={duration}
              time={time}
              playing={playing}
              onSeek={seek}
              clips={clips}
              colors={CLIP_COLORS}
              selected={selected}
              onSelect={select}
              onCutDrag={(index, t, done) =>
                dispatch({
                  type: done ? 'commit' : 'preview',
                  timeline: moveCut(history.present, index, t),
                })
              }
              zoom={zoom}
              snap={snap}
              preview={rangeActive ? draft : null}
            />

            {/* Transport. */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <div className="flex items-center gap-2">
                <ToolButton label="Back 5 seconds" onClick={() => seek(time - 5)}>
                  <RotateCcw className="size-4" />
                </ToolButton>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="btn-glow grid size-12 place-items-center rounded-full"
                >
                  {playing ? (
                    <Pause className="size-5 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="size-5 translate-x-0.5 fill-current" aria-hidden="true" />
                  )}
                  <span className="sr-only">{playing ? 'Pause' : 'Play'} (Space)</span>
                </button>
                <ToolButton label="Forward 5 seconds" onClick={() => seek(time + 5)}>
                  <RotateCw className="size-4" />
                </ToolButton>
              </div>
              <p className="font-mono tabular-nums">
                <span className="text-xl font-semibold">{formatTime(time)}</span>
                <span className="text-zinc-500 dark:text-zinc-400"> / {formatTime(duration)}</span>
              </p>
              <p
                role="status"
                className={cn(
                  'ml-auto text-sm font-medium',
                  notice?.tone === 'warn'
                    ? 'text-amber-600 dark:text-amber-300'
                    : 'text-emerald-600 dark:text-emerald-400',
                )}
              >
                {notice?.text}
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              {/* Selected clip. */}
              <div className="rounded-2xl border border-zinc-200/70 bg-white/40 p-4 dark:border-white/10 dark:bg-white/[0.03]">
                <h3 className="mb-3 text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                  Selected clip
                </h3>
                {current && selected !== null ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      className={cn(
                        'grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold text-white',
                        current.removed && 'line-through',
                      )}
                      style={{
                        background: current.removed
                          ? 'rgb(113 113 122)'
                          : CLIP_COLORS[selected % CLIP_COLORS.length],
                      }}
                    >
                      {clipLabel(selected)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-mono text-sm tabular-nums">
                        {formatTime(current.start)} → {formatTime(current.end)}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        {current.removed
                          ? 'Deleted, not exported'
                          : `${formatTime(current.end - current.start)} long · drag the white handles to adjust`}
                      </p>
                    </div>
                    <div className="flex gap-1">
                      <ToolButton
                        label="Play clip"
                        disabled={current.removed}
                        onClick={() => playClip(current)}
                      >
                        <Play className="size-4" />
                      </ToolButton>
                      <ToolButton
                        label="Join with next clip"
                        disabled={selected >= clips.length - 1}
                        onClick={() => commit(mergeWithNext(history.present, selected))}
                      >
                        <Combine className="size-4" />
                      </ToolButton>
                      <ToolButton
                        label={current.removed ? 'Restore clip' : 'Delete clip'}
                        shortcut="Del"
                        onClick={() => toggleRemoved(selected)}
                      >
                        {current.removed ? (
                          <RotateCcw className="size-4" />
                        ) : (
                          <Trash2 className="size-4" />
                        )}
                      </ToolButton>
                    </div>
                  </div>
                ) : (
                  <p className="flex items-start gap-2 text-sm text-zinc-500 dark:text-zinc-400">
                    <MousePointerClick
                      className="mt-0.5 size-4 shrink-0 text-purple-500"
                      aria-hidden="true"
                    />
                    {clips.length === 1
                      ? 'Move the playhead (click the ruler, drag the pink head, or press Play) and press Split. Each split creates a new clip.'
                      : 'Click a clip on the timeline to select it, then play, adjust, join or delete it.'}
                  </p>
                )}
              </div>

              {/* Cut a range. Hover and focus only preview the range on the ruler. */}
              {/* biome-ignore lint/a11y/noStaticElementInteractions: decorative preview, focus covers keyboard users */}
              <div
                className="rounded-2xl border border-zinc-200/70 bg-white/40 p-4 dark:border-white/10 dark:bg-white/[0.03]"
                onFocus={() => setRangeActive(true)}
                onBlur={() => setRangeActive(false)}
                onMouseEnter={() => setRangeActive(true)}
                onMouseLeave={(e) => {
                  if (!e.currentTarget.contains(document.activeElement)) setRangeActive(false)
                }}
              >
                <h3 className="mb-3 text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                  Cut a range
                </h3>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex items-end gap-1">
                    <TimeField label="Start" value={draft.start} onChange={setRangeStart} />
                    <ToolButton
                      label="Start at playhead"
                      shortcut="I"
                      onClick={() => setRangeStart(time)}
                    >
                      <ArrowLeftToLine className="size-4" />
                    </ToolButton>
                  </div>
                  <div className="flex items-end gap-1">
                    <TimeField label="End" value={draft.end} onChange={setRangeEnd} />
                    <ToolButton
                      label="End at playhead"
                      shortcut="O"
                      onClick={() => setRangeEnd(time)}
                    >
                      <ArrowRightToLine className="size-4" />
                    </ToolButton>
                  </div>
                  <Button variant="primary" onClick={applyRange}>
                    <Scissors className="size-4" aria-hidden="true" />
                    Apply
                  </Button>
                </div>
                <div className="mt-3">
                  <LengthPicker value={rangeLength} onPick={pickLength} />
                </div>
                <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
                  Cuts at Start and End (
                  {formatTime(draft.end - draft.start, { ms: draft.end - draft.start < 10 })}) and
                  selects the clip in between.
                  {rangeTrimmed && (
                    <span className="text-amber-600 dark:text-amber-300">
                      {' '}
                      Shortened: the file ends at {formatTime(duration)}.
                    </span>
                  )}
                </p>
              </div>
            </div>

            <p className="hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500 sm:flex dark:text-zinc-400">
              <Keyboard className="size-3.5" aria-hidden="true" />
              <span>
                <Kbd>Space</Kbd> play
              </span>
              <span>
                <Kbd>S</Kbd> split
              </span>
              <span>
                <Kbd>Del</Kbd> delete clip
              </span>
              <span>
                <Kbd>←</Kbd>
                <Kbd>→</Kbd> nudge (<Kbd>Shift</Kbd> 1s)
              </span>
              <span>
                <Kbd>⌘Z</Kbd> undo
              </span>
              <span>
                <Kbd>N</Kbd> snap (<Kbd>Alt</Kbd> bypass)
              </span>
              <span>
                <Kbd>+</Kbd>
                <Kbd>−</Kbd> zoom
              </span>
            </p>
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
            <section aria-label="Clips" className="space-y-3">
              <h2 className="text-xl font-bold tracking-tight">
                Clips{' '}
                <span className="text-base font-medium text-zinc-500 dark:text-zinc-400">
                  {kept.length} of {clips.length} to export
                </span>
              </h2>
              <ul className="space-y-2">
                {clips.map((clip, i) => {
                  const part = toPart(clip)
                  const result = clip.removed ? undefined : exporter.get(part, target)
                  const name = nameOf(clip)
                  return (
                    <PartRow
                      key={part.id}
                      part={part}
                      label={clipLabel(i)}
                      color={CLIP_COLORS[i % CLIP_COLORS.length]}
                      fileName={name}
                      removed={clip.removed}
                      selected={i === selected}
                      playing={playing && time >= clip.start && time < clip.end}
                      exportProgress={exporter.progressOf(part, target)}
                      failed={exporter.hasFailed(part, target)}
                      exported={result?.blob}
                      onSelect={() => {
                        select(i)
                        seek(clip.start)
                      }}
                      onToggleRemoved={() => toggleRemoved(i)}
                      onPlay={() => playClip(clip)}
                      onDownload={() => result && name && downloadBlob(result.blob, name)}
                    />
                  )
                })}
              </ul>
            </section>

            <aside className="glass space-y-5 rounded-3xl p-5 sm:p-6 lg:sticky lg:top-24">
              <Segmented
                label="Export as"
                size="card"
                columns={2}
                value={target}
                options={targetOptions}
                onChange={setTarget}
                disabled={exporter.running}
              />
              <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                {target === 'source'
                  ? isLossy(source.format)
                    ? 'Cuts without re-encoding: instant and no quality loss. Cuts snap to the nearest audio frame (about 25 ms).'
                    : 'Lossless and cut to the exact sample.'
                  : 'Re-encodes each clip with the converter’s standard quality.'}
              </p>

              <div className="space-y-3 border-t border-zinc-200/70 pt-5 dark:border-white/10">
                {exporter.running ? (
                  <div className="flex gap-2">
                    <Button variant="primary" size="lg" className="flex-1" disabled>
                      Exporting {Math.min(exportedCount + 1, kept.length)} of {kept.length}…
                    </Button>
                    <Button size="lg" className="px-4" onClick={exporter.stop}>
                      <Square className="size-4 fill-current" aria-hidden="true" />
                      <span className="sr-only">Stop</span>
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="primary"
                    size="lg"
                    className="w-full"
                    disabled={pendingCount === 0}
                    onClick={() => exporter.exportAll(kept, target)}
                  >
                    {kept.length === 0
                      ? 'Nothing to export'
                      : pendingCount === 0
                        ? 'All clips exported'
                        : `Export ${pendingCount} ${pendingCount === 1 ? 'clip' : 'clips'}`}
                  </Button>
                )}
                <Button
                  size="lg"
                  className="w-full"
                  onClick={downloadAll}
                  disabled={exportedCount === 0 || exporter.running || zipping}
                  title={exportedCount === 0 ? 'Available after export' : undefined}
                >
                  {exportedCount > 1 ? (
                    <FileArchive className="size-5" aria-hidden="true" />
                  ) : (
                    <Download className="size-5" aria-hidden="true" />
                  )}
                  {zipping
                    ? 'Zipping…'
                    : exportedCount > 1
                      ? `Download all ${exportedCount} (.zip)`
                      : 'Download'}
                </Button>
                <EngineNote status={engineStatus} />
              </div>
            </aside>
          </div>
        </>
      )}
    </div>
  )
}

/** Square icon button with a tooltip that names its shortcut. */
function ToolButton({
  label,
  shortcut,
  disabled,
  onClick,
  children,
}: {
  label: string
  shortcut?: string
  disabled?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={shortcut ? `${label} (${shortcut})` : label}
      className="glass grid size-10 shrink-0 place-items-center rounded-xl text-zinc-700 transition hover:bg-white/90 hover:text-purple-700 disabled:pointer-events-none disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-purple-200"
    >
      {children}
      <span className="sr-only">{label}</span>
    </button>
  )
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="mx-0.5 inline-grid min-w-5 place-items-center rounded-md border border-zinc-300 bg-white/70 px-1 font-mono text-[10px] text-zinc-700 dark:border-white/15 dark:bg-white/10 dark:text-zinc-200">
      {children}
    </kbd>
  )
}

function EngineNote({ status }: { status: string }) {
  return (
    <p className="flex items-center justify-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
      <span
        className={cn(
          'size-1.5 rounded-full',
          status === 'ready' && 'bg-emerald-500',
          status === 'loading' && 'animate-pulse bg-amber-400',
          status === 'error' && 'bg-red-500',
          status === 'idle' && 'bg-zinc-400',
        )}
        aria-hidden="true"
      />
      {status === 'loading'
        ? 'Preparing the audio engine (one-time download)…'
        : status === 'error'
          ? 'The audio engine failed to load. Check your connection.'
          : 'Runs on this device. Nothing is uploaded.'}
    </p>
  )
}
