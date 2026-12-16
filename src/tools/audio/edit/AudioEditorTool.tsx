import {
  Copy,
  FilePlus2,
  Keyboard,
  LoaderCircle,
  Magnet,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  SkipBack,
  Trash2,
  Undo2,
  Volume2,
  WrapText,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { FileDropArea } from '@/components/tool/FileDropArea'
import { Button } from '@/components/ui/Button'
import { Kbd, ToolButton } from '@/components/ui/ToolButton'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'
import { takeEditorFiles } from '@/lib/editorInbox'
import { takePendingFile } from '@/lib/pendingFile'
import { acceptAttribute } from '../split/useSplitSource'
import { ExportPanel } from './ExportPanel'
import { PlaybackEngine } from './engine'
import { Inspector } from './Inspector'
import {
  defaultExportSettings,
  type ExportSettings,
  type ExportStage,
  exportFileName,
  exportMix,
} from './mixdown'
import {
  addClip,
  addTrack,
  type Clip,
  deleteClips,
  duplicateClips,
  emptyProject,
  historyReducer,
  moveTrack,
  type Project,
  projectDuration,
  removeTrack,
  splitClips,
  type Track,
  uid,
  updateClip,
  updateTrack,
} from './project'
import { type LoadStage, loadSource, type Source, SourceError } from './sources'
import { MAX_PPS, MIN_PPS, Timeline, type TimelineHandle } from './Timeline'
import { LevelMeter, TimeReadout } from './Transport'

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

type Notice = { text: string; tone: 'info' | 'warn' }

export default function AudioEditorTool() {
  const [history, dispatch] = useReducer(historyReducer, {
    past: [],
    present: emptyProject(),
    future: [],
  })
  const project = history.present
  const historyRef = useRef(history)
  historyRef.current = history

  const sourcesRef = useRef(new Map<string, Source>())
  const [sourcesVersion, setSourcesVersion] = useState(0)
  /** Files waiting to be added, first one in progress. */
  const [loading, setLoading] = useState<string[]>([])
  const [loadStage, setLoadStage] = useState<{ stage: LoadStage; progress: number }>({
    stage: 'decoding',
    progress: 0,
  })
  const [pps, setPps] = useState(40)
  const [snap, setSnap] = useState(true)
  const [ripple, setRipple] = useState(false)
  const [masterVolume, setMasterVolume] = useState(1)
  const [notice, setNotice] = useState<Notice | null>(null)
  const timelineRef = useRef<TimelineHandle>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const [settings, setSettings] = useState<ExportSettings>(defaultExportSettings)
  const nameTouched = useRef(false)
  const [exportStage, setExportStage] = useState<ExportStage | null>(null)
  const [exportProgress, setExportProgress] = useState(0)
  const [lastExport, setLastExport] = useState<{ name: string; size: number } | null>(null)
  const exportAbort = useRef<AbortController | null>(null)

  const duration = projectDuration(project)
  const sources = sourcesRef.current
  const selectedClips = useMemo(
    () => project.clips.filter((c) => project.selection.includes(c.id)),
    [project.clips, project.selection],
  )

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 3500)
    return () => clearTimeout(timer)
  }, [notice])

  /* Edits. Slider drags are merged into one undo step. */

  const pendingBase = useRef<Project | null>(null)
  const pendingTimer = useRef(0)
  const flush = useCallback(() => {
    window.clearTimeout(pendingTimer.current)
    if (!pendingBase.current) return
    dispatch({ type: 'commit', project: historyRef.current.present, base: pendingBase.current })
    pendingBase.current = null
  }, [])
  const commit = useCallback(
    (next: Project) => {
      flush()
      dispatch({ type: 'commit', project: next })
    },
    [flush],
  )
  const liveEdit = useCallback(
    (update: (p: Project) => Project) => {
      pendingBase.current ??= historyRef.current.present
      const next = update(historyRef.current.present)
      historyRef.current = { ...historyRef.current, present: next }
      dispatch({ type: 'preview', project: next })
      window.clearTimeout(pendingTimer.current)
      pendingTimer.current = window.setTimeout(flush, 500)
    },
    [flush],
  )
  const undo = useCallback(() => {
    flush()
    dispatch({ type: 'undo' })
  }, [flush])
  const redo = useCallback(() => {
    flush()
    dispatch({ type: 'redo' })
  }, [flush])
  const select = useCallback(
    (selection: string[], activeTrack?: string | null) =>
      dispatch({ type: 'select', selection, activeTrack }),
    [],
  )

  /* Playback. */

  const engineRef = useRef<PlaybackEngine | null>(null)
  const engine = useCallback(() => {
    engineRef.current ??= new PlaybackEngine()
    return engineRef.current
  }, [])
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const playingRef = useRef(false)
  playingRef.current = playing
  const masterRef = useRef(masterVolume)
  masterRef.current = masterVolume

  useEffect(() => () => engineRef.current?.dispose(), [])

  const getTime = useCallback(() => engineRef.current?.time() ?? 0, [])
  const levels = useCallback(() => engineRef.current?.levels() ?? ([0, 0] as [number, number]), [])
  const now = useCallback(() => (playingRef.current ? getTime() : position), [getTime, position])

  const play = useCallback(
    (from?: number) => {
      const e = engine()
      e.onEnded = () => {
        setPlaying(false)
        setPosition(e.time())
      }
      e.play(historyRef.current.present, sourcesRef.current, from ?? position, masterRef.current)
      setPlaying(true)
    },
    [engine, position],
  )
  const pause = useCallback(() => {
    setPosition(engine().pause())
    setPlaying(false)
  }, [engine])
  const togglePlay = useCallback(() => {
    if (playingRef.current) pause()
    else if (historyRef.current.present.clips.length) play()
  }, [play, pause])
  const seek = useCallback(
    (t: number) => {
      const clamped = Math.max(0, t)
      setPosition(clamped)
      if (playingRef.current) play(clamped)
      else engineRef.current?.setPosition(clamped)
    },
    [play],
  )

  // Clip edits while playing: restart from where we are, once the edit settles.
  // biome-ignore lint/correctness/useExhaustiveDependencies: restart only when clips or sources change
  useEffect(() => {
    if (!playingRef.current) return
    const timer = setTimeout(() => {
      const e = engineRef.current
      if (e && playingRef.current) {
        e.play(historyRef.current.present, sourcesRef.current, e.time(), masterRef.current)
      }
    }, 120)
    return () => clearTimeout(timer)
  }, [project.clips, sourcesVersion])

  // Volume, pan, mute and solo apply live, without a restart.
  useEffect(() => {
    engineRef.current?.syncTracks(project.tracks, masterVolume)
  }, [project.tracks, masterVolume])

  /* Adding audio. */

  const addFiles = useCallback(
    async (files: File[], target: { trackId: string; at: number } | null = null) => {
      setLoading((l) => [...l, ...files.map((f) => f.name)])
      for (const file of files) {
        setLoadStage({ stage: 'decoding', progress: 0 })
        try {
          const source = await loadSource(uid('s'), file, {
            onStage: (stage) => setLoadStage({ stage, progress: 0 }),
            onProgress: (progress) => setLoadStage((s) => ({ ...s, progress })),
          })
          sourcesRef.current.set(source.id, source)
          setSourcesVersion((v) => v + 1)
          flush()
          dispatch({
            type: 'apply',
            update: (p) => {
              const onTrack = target && p.tracks.some((t) => t.id === target.trackId)
              const base = onTrack
                ? { project: p, trackId: target.trackId }
                : (() => {
                    const added = addTrack(p, source.name)
                    return { project: added.project, trackId: added.track.id }
                  })()
              return addClip(base.project, {
                trackId: base.trackId,
                sourceId: source.id,
                name: source.name,
                duration: source.duration,
                at: onTrack ? target.at : 0,
              })
            },
          })
          if (source.fromVideo) {
            setNotice({ text: `Audio extracted from ${file.name}.`, tone: 'info' })
          }
          if (!nameTouched.current) {
            nameTouched.current = true
            setSettings((s) => ({ ...s, fileName: `${source.name} (mix)` }))
          }
        } catch (error) {
          setNotice({
            text: error instanceof SourceError ? error.message : `Could not open ${file.name}.`,
            tone: 'warn',
          })
          console.warn('Audio editor: failed to load', file.name, error)
        } finally {
          setLoading((l) => {
            const i = l.indexOf(file.name)
            return i < 0 ? l : [...l.slice(0, i), ...l.slice(i + 1)]
          })
        }
      }
    },
    [flush],
  )

  // Files sent from other tools ("Add to editor") or dropped on the homepage.
  useEffect(() => {
    const files = takeEditorFiles()
    const pending = takePendingFile()
    if (pending) files.push(pending)
    if (files.length) void addFiles(files)
  }, [addFiles])

  // The first file sets the zoom so it fills the view.
  const fitted = useRef(false)
  useEffect(() => {
    if (fitted.current || project.clips.length === 0) return
    fitted.current = true
    requestAnimationFrame(() => timelineRef.current?.fit())
  }, [project.clips.length])

  /* Editing actions. */

  const split = useCallback(() => {
    const t = now()
    const p = historyRef.current.present
    let result = splitClips(p, t, p.selection)
    // Selected clips not under the playhead: split whatever is there instead.
    if (result.count === 0 && p.selection.length) result = splitClips(p, t)
    if (result.count === 0) {
      return setNotice({ text: 'No clip under the playhead to split.', tone: 'warn' })
    }
    commit(result.project)
  }, [now, commit])

  const remove = useCallback(
    (forceRipple = false) => {
      const p = historyRef.current.present
      if (p.selection.length === 0) return
      const closeGap = ripple || forceRipple
      commit(deleteClips(p, p.selection, closeGap))
      setNotice({
        text: `Deleted ${p.selection.length === 1 ? 'the clip' : `${p.selection.length} clips`}${closeGap ? ' and closed the gap' : ''}. ⌘Z to undo.`,
        tone: 'info',
      })
    },
    [ripple, commit],
  )

  const duplicate = useCallback(() => {
    const p = historyRef.current.present
    if (p.selection.length) commit(duplicateClips(p, p.selection))
  }, [commit])

  const changeTrack = useCallback(
    (id: string, patch: Partial<Omit<Track, 'id'>>) => {
      const sliding = 'volume' in patch || 'pan' in patch
      if (sliding) liveEdit((p) => updateTrack(p, id, patch))
      else commit(updateTrack(historyRef.current.present, id, patch))
    },
    [liveEdit, commit],
  )

  const changeClip = useCallback(
    (id: string, patch: Partial<Pick<Clip, 'name' | 'gain' | 'fadeIn' | 'fadeOut'>>) => {
      if ('name' in patch) commit(updateClip(historyRef.current.present, id, patch))
      else liveEdit((p) => updateClip(p, id, patch))
    },
    [liveEdit, commit],
  )

  const removeTrackById = useCallback(
    (id: string) => {
      const p = historyRef.current.present
      const count = p.clips.filter((c) => c.trackId === id).length
      commit(removeTrack(p, id))
      if (count) setNotice({ text: 'Track deleted. ⌘Z to undo.', tone: 'info' })
    },
    [commit],
  )

  /* Export. */

  async function runExport() {
    flush()
    if (playingRef.current) pause()
    const controller = new AbortController()
    exportAbort.current = controller
    setExportProgress(0)
    setLastExport(null)
    try {
      const blob = await exportMix(
        historyRef.current.present,
        sourcesRef.current,
        settings,
        masterVolume,
        {
          signal: controller.signal,
          onStage: setExportStage,
          onProgress: setExportProgress,
        },
      )
      controller.signal.throwIfAborted()
      const name = exportFileName(settings)
      downloadBlob(blob, name)
      setLastExport({ name, size: blob.size })
    } catch (error) {
      if (!controller.signal.aborted) {
        setNotice({ text: 'Export failed. Try another format or a shorter mix.', tone: 'warn' })
        console.warn('Audio editor: export failed', error)
      }
    } finally {
      setExportStage(null)
      exportAbort.current = null
    }
  }

  /* Keyboard shortcuts. */

  const started = project.tracks.length > 0 || loading.length > 0 || history.past.length > 0

  useEffect(() => {
    if (!started) return
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || event.altKey) return
      const key = event.key.toLowerCase()
      const p = historyRef.current.present
      if (event.metaKey || event.ctrlKey) {
        const actions: Record<string, () => void> = {
          z: event.shiftKey ? redo : undo,
          y: redo,
          d: duplicate,
          a: () => select(p.clips.map((c) => c.id)),
        }
        const action = actions[key]
        if (!action) return
        event.preventDefault()
        action()
        return
      }
      const nudge = event.shiftKey ? 1 : 0.1
      const actions: Record<string, () => void> = {
        ' ': togglePlay,
        enter: () => seek(0),
        home: () => seek(0),
        end: () => seek(projectDuration(p)),
        arrowleft: () => seek(now() - nudge),
        arrowright: () => seek(now() + nudge),
        s: split,
        delete: () => remove(event.shiftKey),
        backspace: () => remove(event.shiftKey),
        escape: () => select([]),
        n: () => setSnap((on) => !on),
        r: () => setRipple((on) => !on),
        m: () => {
          const track = p.tracks.find((t) => t.id === p.activeTrack)
          if (track) commit(updateTrack(p, track.id, { muted: !track.muted }))
        },
        '+': () => timelineRef.current?.zoomBy(1.5),
        '=': () => timelineRef.current?.zoomBy(1.5),
        '-': () => timelineRef.current?.zoomBy(1 / 1.5),
        '0': () => timelineRef.current?.fit(),
      }
      const action = actions[key]
      if (!action) return
      // Space on a focused button would also click it.
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [started, undo, redo, duplicate, select, togglePlay, seek, now, split, remove, commit])

  /* Render. */

  const hiddenInput = (
    <input
      ref={fileInput}
      type="file"
      multiple
      accept={acceptAttribute}
      className="sr-only"
      tabIndex={-1}
      onChange={(event) => {
        void addFiles([...(event.target.files ?? [])])
        event.target.value = ''
      }}
    />
  )

  if (!started) {
    return (
      <div className="space-y-4">
        <FileDropArea
          onFiles={(files) => void addFiles(files)}
          accept={acceptAttribute}
          title="Drop audio files to start a project"
          subtitle={
            <>
              Each file becomes its own track. MP3, M4A, WAV, FLAC, OGG, or a video (MP4, MOV,
              WebM…).
              <br />
              Audio is extracted from videos automatically.
            </>
          }
        />
        <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
          Runs on this device. Nothing is uploaded.
        </p>
      </div>
    )
  }

  const activeTrack = project.tracks.find((t) => t.id === project.activeTrack)
  const zoomLabel = pps >= 100 ? `${Math.round(pps)} px/s` : `${pps.toFixed(pps < 10 ? 1 : 0)} px/s`

  return (
    <div className="space-y-6">
      {hiddenInput}

      <section aria-label="Editor" className="glass space-y-4 rounded-3xl p-4 sm:p-6">
        {/* Toolbar. */}
        <div role="toolbar" aria-label="Edit" className="flex flex-wrap items-center gap-2">
          <Button onClick={() => fileInput.current?.click()}>
            <FilePlus2 className="size-4" aria-hidden="true" />
            Add audio
          </Button>
          <span className="mx-1 h-6 w-px bg-zinc-300 dark:bg-white/10" aria-hidden="true" />
          <ToolButton
            label="Undo"
            shortcut="⌘Z"
            disabled={history.past.length === 0}
            onClick={undo}
          >
            <Undo2 className="size-4" />
          </ToolButton>
          <ToolButton
            label="Redo"
            shortcut="⌘⇧Z"
            disabled={history.future.length === 0}
            onClick={redo}
          >
            <Redo2 className="size-4" />
          </ToolButton>
          <span className="mx-1 h-6 w-px bg-zinc-300 dark:bg-white/10" aria-hidden="true" />
          <Button
            variant="primary"
            onClick={split}
            disabled={project.clips.length === 0}
            title="Split at playhead (S)"
          >
            <Scissors className="size-4" aria-hidden="true" />
            Split
            <kbd className="hidden rounded bg-white/20 px-1.5 font-mono text-xs sm:inline">S</kbd>
          </Button>
          <ToolButton
            label={ripple ? 'Delete and close the gap' : 'Delete'}
            shortcut="Del"
            disabled={selectedClips.length === 0}
            onClick={() => remove()}
          >
            <Trash2 className="size-4" />
          </ToolButton>
          <ToolButton
            label="Duplicate"
            shortcut="⌘D"
            disabled={selectedClips.length === 0}
            onClick={duplicate}
          >
            <Copy className="size-4" />
          </ToolButton>
          <ToolButton
            label={`Ripple delete ${ripple ? 'on' : 'off'}: deleting a clip ${ripple ? 'slides later clips left' : 'leaves a gap'}`}
            shortcut="R"
            pressed={ripple}
            onClick={() => setRipple((on) => !on)}
          >
            <WrapText className="size-4" />
          </ToolButton>
          <ToolButton
            label={`Snapping ${snap ? 'on' : 'off'}. Hold Alt while dragging to bypass`}
            shortcut="N"
            pressed={snap}
            onClick={() => setSnap((on) => !on)}
          >
            <Magnet className="size-4" />
          </ToolButton>

          {loading.length > 0 && (
            <span className="flex max-w-72 items-center gap-1.5 rounded-full bg-purple-500/10 px-3 py-1 text-xs font-medium text-purple-700 dark:text-purple-200">
              <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
              <span className="truncate">
                {loadStage.stage === 'extracting'
                  ? `Extracting audio from ${loading[0]}${loadStage.progress > 0 ? ` ${Math.round(loadStage.progress * 100)}%` : ''}`
                  : `Adding ${loading[0]}`}
                {loading.length > 1 ? ` +${loading.length - 1}` : ''}
              </span>
            </span>
          )}

          <fieldset className="ml-auto flex items-center gap-1">
            <legend className="sr-only">Zoom</legend>
            <ToolButton
              label="Zoom out"
              shortcut="−"
              disabled={pps <= MIN_PPS}
              onClick={() => timelineRef.current?.zoomBy(1 / 1.5)}
            >
              <Minus className="size-4" />
            </ToolButton>
            <span className="hidden w-16 text-center font-mono text-[11px] text-zinc-500 tabular-nums sm:inline dark:text-zinc-400">
              {zoomLabel}
            </span>
            <ToolButton
              label="Zoom in"
              shortcut="+"
              disabled={pps >= MAX_PPS}
              onClick={() => timelineRef.current?.zoomBy(1.5)}
            >
              <Plus className="size-4" />
            </ToolButton>
            <ToolButton label="Fit project" shortcut="0" onClick={() => timelineRef.current?.fit()}>
              <Maximize2 className="size-4" />
            </ToolButton>
          </fieldset>
        </div>

        <Timeline
          ref={timelineRef}
          project={project}
          sources={sources}
          pps={pps}
          onPps={setPps}
          playing={playing}
          getTime={getTime}
          time={position}
          snap={snap}
          onSeek={seek}
          onSelect={select}
          onPreview={(p) => dispatch({ type: 'preview', project: p })}
          onCommit={(p, base) => {
            flush()
            dispatch({ type: 'commit', project: p, base })
          }}
          onTrackChange={changeTrack}
          onTrackMove={(id, d) => commit(moveTrack(historyRef.current.present, id, d))}
          onTrackRemove={removeTrackById}
          onAddTrack={() => commit(addTrack(historyRef.current.present).project)}
          onBrowse={() => fileInput.current?.click()}
          onDropFiles={(files, target) => void addFiles(files, target)}
        />

        {/* Transport. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-2">
            <ToolButton label="Go to start" shortcut="Home" onClick={() => seek(0)}>
              <SkipBack className="size-4" />
            </ToolButton>
            <button
              type="button"
              onClick={togglePlay}
              disabled={project.clips.length === 0}
              className="btn-glow grid size-12 place-items-center rounded-full disabled:opacity-50"
            >
              {playing ? (
                <Pause className="size-5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="size-5 translate-x-0.5 fill-current" aria-hidden="true" />
              )}
              <span className="sr-only">{playing ? 'Pause' : 'Play'} (Space)</span>
            </button>
          </div>
          <TimeReadout playing={playing} getTime={getTime} time={position} duration={duration} />
          <p
            role="status"
            className={cn(
              'min-w-0 flex-1 truncate text-sm font-medium',
              notice?.tone === 'warn'
                ? 'text-amber-600 dark:text-amber-300'
                : 'text-emerald-600 dark:text-emerald-400',
            )}
          >
            {notice?.text}
          </p>
          <label className="flex items-center gap-2" title="Master volume (double-click to reset)">
            <Volume2 className="size-4 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
            <span className="sr-only">Master volume</span>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={masterVolume}
              onChange={(e) => setMasterVolume(Number(e.target.value))}
              onDoubleClick={() => setMasterVolume(1)}
              className="h-1 w-24 cursor-pointer accent-purple-500"
            />
          </label>
          <LevelMeter playing={playing} levels={levels} />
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
            <Kbd>Del</Kbd> delete (<Kbd>Shift</Kbd> ripple)
          </span>
          <span>
            <Kbd>⌘D</Kbd> duplicate
          </span>
          <span>
            <Kbd>←</Kbd>
            <Kbd>→</Kbd> nudge
          </span>
          <span>
            <Kbd>M</Kbd> mute track
          </span>
          <span>
            <Kbd>⌘Z</Kbd> undo
          </span>
          <span>
            <Kbd>⌘</Kbd>+scroll zoom
          </span>
          <span>
            <Kbd>Alt</Kbd> no snap
          </span>
        </p>
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Inspector
          clips={selectedClips}
          track={activeTrack}
          sourceName={(clip) => sources.get(clip.sourceId)?.name}
          onChange={changeClip}
          onPlay={(clip) => play(clip.start)}
          onSplit={split}
          onDuplicate={duplicate}
          onDelete={() => remove()}
        />
        <ExportPanel
          settings={settings}
          onChange={(patch) => {
            if ('fileName' in patch) nameTouched.current = true
            setSettings((s) => ({ ...s, ...patch }))
          }}
          duration={duration}
          running={exportStage}
          progress={exportProgress}
          lastExport={lastExport}
          onExport={() => void runExport()}
          onStop={() => exportAbort.current?.abort()}
        />
      </div>
    </div>
  )
}
