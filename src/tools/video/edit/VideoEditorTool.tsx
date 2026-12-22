import {
  Copy,
  Download,
  Expand,
  Grid3x3,
  Magnet,
  Maximize2,
  Minus,
  Pause,
  Play,
  Plus,
  Redo2,
  Scissors,
  Settings2,
  Shrink,
  SkipBack,
  Trash2,
  Type,
  Undo2,
  Volume2,
  WandSparkles,
} from 'lucide-react'
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react'
import { useDropZone } from '@/components/tool/FileDropArea'
import { ToolButton } from '@/components/ui/ToolButton'
import { FULLSCREEN_CLASS, useFullscreen } from '@/hooks/useFullscreen'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'
import { takeEditorFiles } from '@/lib/editorInbox'
import { takePendingFiles } from '@/lib/pendingFile'
import { installMatting, mattingModel, removeMatting } from '@/wasm/matting/client'
import { installWhisper, type TranscribeJob, transcribe } from '@/wasm/whisper/client'
import { PlaybackEngine, renderMix } from '../../audio/edit/engine'
import type { Project as AudioProject } from '../../audio/edit/project'
import type { Source } from '../../audio/edit/sources'
import { LevelMeter, TimeReadout } from '../../audio/edit/Transport'
import { type AutoCaptionOptions, AutoCaptionsDialog, type CaptionRun } from './AutoCaptionsDialog'
import { detectScreenColor, hexToRgb, type Rgb } from './background'
import {
  type Cue,
  captionLengths,
  parseSubtitles,
  splitSegments,
  subtitleFileName,
  toSrt,
} from './captions'
import { basicGroups } from './color'
import { EffectLibrary } from './EffectLibrary'
import { ExtractAudioDialog, ExtractFramesDialog, type Placement } from './ExtractDialogs'
import { effectById, MAX_CLIP_EFFECTS } from './effects'
import { canExportVideo, ExportError, type ExportProgress, exportVideo } from './export/exporter'
import { videoFileName } from './export/h264'
import type { FilterSettings } from './filters'
import { Inspector, type InspectorTab } from './Inspector'
import type { KeyControls } from './KeyframeControls'
import {
  animateAt,
  clearKeys,
  contentTimeIn,
  easeAtTime,
  editAt,
  type KeyTrack,
  keyTimes,
  mapClip,
  removeKeysAt,
  setEaseAt,
  stepKey,
  timelineTime,
  toggleKey,
  trackState,
} from './keyframes'
import {
  DEFAULT_PANES,
  loadPanes,
  MAIN_MIN,
  PANE_LIMITS,
  type PaneSide,
  type PaneSizes,
  PREVIEW_MIN,
  resizePane,
  SPLITTER_WIDTH,
  savePanes,
} from './layout'
import { MediaBin } from './MediaBin'
import { type BlendMode, defaultMask } from './mask'
import { MaskAnalyzer, useMaskVersion } from './matting'
import { loadMedia, type MediaItem, makeFilmstrip, mediaAccept, releaseMedia } from './media'
import { Preview } from './Preview'
import { borderPixels, grabFrame } from './pixels'
import {
  ADJUSTMENT_ID,
  addAdjustmentClip,
  addCaptionClips,
  addChannel,
  addClipEffect,
  addEffectClip,
  addMediaClip,
  addTextClip,
  audioView,
  type Channel,
  type ChannelKind,
  type ClipKind,
  type ClipPatch,
  channelKindOf,
  clipEnd,
  DEFAULT_IMAGE_DURATION,
  deleteClips,
  detachAudio,
  duplicateChannel,
  duplicateClips,
  emptyProject,
  historyReducer,
  maxTransition,
  moveChannel,
  nextClip,
  previousClip,
  projectDuration,
  removeChannel,
  reorderChannel,
  setChannelTransitions,
  setClipEffects,
  setClipSpeed,
  setTextData,
  setTransition,
  splitClips,
  uid,
  updateChannel,
  updateClip,
  type VClip,
  type VProject,
} from './project'
import type { InspectView } from './render/compositor'
import { textSize } from './render/textRaster'
import { ExportDialog, ProjectSettingsDialog, RatioIcon } from './SettingsDialogs'
import { ShortcutHelp } from './ShortcutHelp'
import { Splitter } from './Splitter'
import {
  defaultSettings,
  frameSize,
  type ProjectSettings,
  type SizePreset,
  sizePresets,
  type VideoQuality,
  videoBitrate,
} from './settings'
import { ensureStretched } from './stretchSources'
import { type CaptionTrack, type SavedStyle, TextLibrary } from './TextLibrary'
import {
  type DropItem,
  type DropTarget,
  MAX_PPS,
  MIN_PPS,
  Timeline,
  type TimelineHandle,
} from './Timeline'
import {
  DEFAULT_TEXT_DURATION,
  newTextData,
  placeOffset,
  type TextData,
  type TextPlace,
  type TextPreset,
  textPresetById,
  textPresets,
} from './text'
import { defaultTransition, type TransitionDefaults, type TransitionSettings } from './transitions'

const STYLES_KEY = 'webmedia-text-styles'

function loadStyles(): SavedStyle[] {
  try {
    const list = JSON.parse(localStorage.getItem(STYLES_KEY) ?? '[]')
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function saveStyles(list: SavedStyle[]) {
  try {
    localStorage.setItem(STYLES_KEY, JSON.stringify(list))
  } catch {
    // Storage full or private mode: the styles last for this visit.
  }
}

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

type Notice = { text: string; tone: 'info' | 'warn' }

/**
 * What the audio engine plays: the sounding clips, plus a silent marker
 * that spans the whole video, so playback runs to the last picture even
 * where nothing makes sound.
 */
function playbackView(p: VProject, sources: Map<string, Source>): AudioProject {
  const view = audioView(p, (id) => sources.has(id))
  const end = projectDuration(p)
  const track = p.tracks[0]
  if (!track || end <= 0) return view
  const marker = {
    id: '__end',
    trackId: track.id,
    sourceId: '__none',
    name: '',
    start: 0,
    offset: 0,
    duration: end,
    gain: 0,
    fadeIn: 0,
    fadeOut: 0,
  }
  return { ...view, clips: [...view.clips, marker] }
}

const channelKindFor = (kind: ClipKind): ChannelKind => channelKindOf(kind)

export default function VideoEditorTool() {
  const fullscreen = useFullscreen()
  const [history, dispatch] = useReducer(historyReducer, {
    past: [],
    present: emptyProject(),
    future: [],
  })
  const project = history.present
  const historyRef = useRef(history)
  historyRef.current = history

  const [media, setMedia] = useState(() => new Map<string, MediaItem>())
  const mediaRef = useRef(media)
  mediaRef.current = media
  const sourcesRef = useRef(new Map<string, Source>())
  const [sourcesVersion, setSourcesVersion] = useState(0)
  const [loading, setLoading] = useState<string[]>([])

  const [settings, setSettings] = useState<ProjectSettings>(defaultSettings)
  const [title, setTitle] = useState('My video')
  const titleTouched = useRef(false)
  const [pps, setPps] = useState(60)
  const [snap, setSnap] = useState(true)
  const [showGuides, setShowGuides] = useState(false)
  const [masterVolume, setMasterVolume] = useState(1)
  const [tab, setTab] = useState<InspectorTab>('transform')
  const [filterHover, setFilterHover] = useState<FilterSettings | null>(null)
  const [blendHover, setBlendHover] = useState<BlendMode | null>(null)
  const [cutId, setCutId] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [dialog, setDialog] = useState<
    | { kind: 'settings' }
    | { kind: 'export' }
    | { kind: 'audio'; item: MediaItem }
    | { kind: 'frames'; item: MediaItem }
    | { kind: 'captions' }
    | null
  >(null)
  const timelineRef = useRef<TimelineHandle>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const captionInput = useRef<HTMLInputElement>(null)

  const frame = frameSize(settings.ratio, settings.size)
  const duration = projectDuration(project)
  const selected = useMemo(
    () => project.clips.filter((c) => project.selection.includes(c.id)),
    [project.clips, project.selection],
  )
  const clip = selected[0] ?? null

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(timer)
  }, [notice])

  // Free every object URL and bitmap when leaving the editor.
  useEffect(() => () => mediaRef.current.forEach(releaseMedia), [])

  /* Edits. Slider drags are merged into one undo step. */

  const pendingBase = useRef<VProject | null>(null)
  const pendingTimer = useRef(0)
  const flush = useCallback(() => {
    window.clearTimeout(pendingTimer.current)
    if (!pendingBase.current) return
    dispatch({ type: 'commit', project: historyRef.current.present, base: pendingBase.current })
    pendingBase.current = null
  }, [])
  const commit = useCallback(
    (next: VProject) => {
      flush()
      if (next !== historyRef.current.present) dispatch({ type: 'commit', project: next })
    },
    [flush],
  )
  const liveEdit = useCallback(
    (update: (p: VProject) => VProject) => {
      pendingBase.current ??= historyRef.current.present
      const next = update(historyRef.current.present)
      historyRef.current = { ...historyRef.current, present: next }
      dispatch({ type: 'preview', project: next })
      window.clearTimeout(pendingTimer.current)
      pendingTimer.current = window.setTimeout(flush, 500)
    },
    [flush],
  )
  const edit = useCallback(
    (update: (p: VProject) => VProject, live = false) =>
      live ? liveEdit(update) : commit(update(historyRef.current.present)),
    [liveEdit, commit],
  )
  const undo = useCallback(() => {
    flush()
    dispatch({ type: 'undo' })
  }, [flush])
  const redo = useCallback(() => {
    flush()
    dispatch({ type: 'redo' })
  }, [flush])
  const select = useCallback((selection: string[], activeTrack?: string | null) => {
    setCutId(null)
    dispatch({ type: 'select', selection, activeTrack })
  }, [])

  /* Playback: the audio engine is the clock; the preview follows it. */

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
      e.play(
        playbackView(historyRef.current.present, sourcesRef.current),
        sourcesRef.current,
        from ?? position,
        masterRef.current,
      )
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
        e.play(
          playbackView(historyRef.current.present, sourcesRef.current),
          sourcesRef.current,
          e.time(),
          masterRef.current,
        )
      }
    }, 120)
    return () => clearTimeout(timer)
  }, [project.clips, sourcesVersion])

  // Clips at another speed that keep their pitch: make their stretched sound in the background.
  // biome-ignore lint/correctness/useExhaustiveDependencies: new sources can need stretching too
  useEffect(() => {
    void ensureStretched(project, sourcesRef.current, () => setSourcesVersion((v) => v + 1))
  }, [project.clips, sourcesVersion])

  useEffect(() => {
    engineRef.current?.syncTracks(project.tracks, masterVolume)
  }, [project.tracks, masterVolume])

  /* AI background masks, made in the background for clips set to "AI". */

  const allMediaRef = useRef(new Map<string, MediaItem>())
  const nowRef = useRef(now)
  nowRef.current = now
  const [analyzer] = useState(
    () =>
      new MaskAnalyzer(() => ({
        project: historyRef.current.present,
        media: allMediaRef.current,
        playhead: nowRef.current(),
      })),
  )
  useEffect(() => {
    analyzer.activate()
    return () => analyzer.dispose()
  }, [analyzer])

  /* Media. */

  /** Puts a media item on the timeline: on `target` if it fits, else a fitting channel. */
  const place = useCallback(
    (p: VProject, item: MediaItem, target: DropTarget | null, duration?: number) => {
      const kind = channelKindFor(item.kind)
      let project = p
      // channelId 'new' asks for a channel of its own.
      let channel: Channel | undefined =
        target?.channelId === 'new'
          ? undefined
          : (target && p.tracks.find((t) => t.id === target.channelId && t.kind === kind)) ||
            p.tracks.find((t) => t.id === p.activeTrack && t.kind === kind) ||
            p.tracks.find((t) => t.kind === kind)
      if (!channel) {
        const added = addChannel(project, kind)
        project = added.project
        channel = added.channel
        // Dropped between two channels: the new one goes right there.
        if (target?.channelId === 'new' && target.index !== undefined) {
          project = reorderChannel(project, channel.id, target.index)
        }
      }
      return addMediaClip(project, {
        channelId: channel.id,
        mediaId: item.id,
        name: item.name,
        kind: item.kind,
        duration: duration ?? (item.kind === 'image' ? DEFAULT_IMAGE_DURATION : item.duration),
        at:
          target && (target.channelId === channel.id || target.channelId === 'new')
            ? target.at
            : now(),
      })
    },
    [now],
  )

  const addItem = useCallback((item: MediaItem) => {
    setMedia((m) => new Map(m).set(item.id, item))
  }, [])

  /** Reads files into the bin. Only a drop on the timeline (`target`) also places them. */
  const addFiles = useCallback(
    async (files: File[], target: DropTarget | null = null) => {
      setLoading((l) => [...l, ...files.map((f) => f.name)])
      const added: MediaItem[] = []
      for (const file of files) {
        try {
          const id = uid('m')
          const item = await loadMedia(id, file, {
            onSource: (source) => {
              sourcesRef.current.set(id, source)
              setSourcesVersion((v) => v + 1)
            },
          })
          addItem(item)
          added.push(item)
          if (item.kind === 'video') {
            void makeFilmstrip(item.url, item.duration)
              .then((filmstrip) => {
                if (!mediaRef.current.has(item.id)) {
                  for (const u of filmstrip) URL.revokeObjectURL(u)
                  return
                }
                setMedia((m) => {
                  const current = m.get(item.id)
                  return current ? new Map(m).set(item.id, { ...current, filmstrip }) : m
                })
              })
              .catch(() => {})
          }
          if (!titleTouched.current && item.kind === 'video') {
            titleTouched.current = true
            setTitle(item.name)
          }
        } catch (error) {
          setNotice({
            text: error instanceof Error ? error.message : `Could not open ${file.name}.`,
            tone: 'warn',
          })
          console.warn('Video editor: failed to load', file.name, error)
        } finally {
          setLoading((l) => {
            const i = l.indexOf(file.name)
            return i < 0 ? l : [...l.slice(0, i), ...l.slice(i + 1)]
          })
        }
      }
      const p = historyRef.current.present
      // Only a drop on the timeline places media; everything else just fills the bin,
      // and the user decides what goes on a channel.
      if (added.length && target) {
        flush()
        let next = p
        let cursor = target
        for (const item of added) {
          next = place(next, item, cursor)
          const placed = next.clips.find((c) => c.id === next.selection[0])
          if (placed) cursor = { channelId: placed.trackId, at: clipEnd(placed) }
        }
        commit(next)
      }
      return added
    },
    [addItem, flush, place, commit],
  )

  // Files sent from other tools or dropped on the homepage.
  useEffect(() => {
    const files = takeEditorFiles()
    files.push(...takePendingFiles())
    if (files.length) void addFiles(files)
  }, [addFiles])

  const pageDrop = useDropZone((files) => void addFiles(files))

  const removeMedia = useCallback(
    (item: MediaItem) => {
      const p = historyRef.current.present
      const used = p.clips.filter((c) => c.sourceId === item.id).map((c) => c.id)
      if (used.length) commit(deleteClips(p, used))
      // Undo can bring clips back, so the media stays loaded while its clips can return.
      if (
        !used.length &&
        !historyRef.current.past.some((h) => h.clips.some((c) => c.sourceId === item.id))
      ) {
        releaseMedia(item)
        sourcesRef.current.delete(item.id)
        analyzer.forget(item.id)
      }
      setMedia((m) => {
        const next = new Map(m)
        next.delete(item.id)
        return next
      })
      if (used.length)
        setNotice({
          text: `Removed ${item.name} and its ${used.length} clip(s). ⌘Z brings the clips back.`,
          tone: 'info',
        })
    },
    [commit, analyzer],
  )
  // Removed media whose clips came back with undo: keep it drawable.
  const removedMedia = useRef(new Map<string, MediaItem>())
  const allMedia = useMemo(() => {
    const merged = new Map(media)
    for (const c of project.clips) {
      if (!merged.has(c.sourceId)) {
        const kept = removedMedia.current.get(c.sourceId)
        if (kept) merged.set(c.sourceId, kept)
      }
    }
    return merged
  }, [media, project.clips])
  useEffect(() => {
    for (const [id, item] of media) removedMedia.current.set(id, item)
  }, [media])

  /* Background removal. */

  allMediaRef.current = allMedia
  const maskVersion = useMaskVersion(analyzer)
  const matting = mattingModel.useState()
  useEffect(() => {
    void mattingModel.check()
  }, [])
  // Make missing AI masks whenever clips, media (loaded later) or the model change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: allMedia is a trigger: masks wait for media to load
  useEffect(() => {
    if (matting.status !== 'ready') return
    if (project.clips.some((c) => c.background?.mode === 'ai')) void analyzer.run()
  }, [analyzer, matting.status, project.clips, allMedia])

  const [bgView, setBgView] = useState<InspectView>('result')
  const [checker, setChecker] = useState(false)
  const [picking, setPicking] = useState<string | null>(null)
  const [holdOriginal, setHoldOriginal] = useState(false)
  /** What the eyedropper is for when Adjust started it: the hint and what to do with the color. */
  const pickFor = useRef<{ hint: string; done: (rgb: Rgb) => void } | null>(null)
  const stopPicking = useCallback(() => {
    pickFor.current = null
    setPicking(null)
  }, [])
  /** Before / After on the preview; holding the backslash key shows Before whole. */
  const [compare, setCompare] = useState<{ split: number } | null>(null)
  const removingBg = tab === 'background' && !!clip && clip.background?.mode !== 'off'
  const inspect =
    removingBg && clip ? { clipId: clip.id, view: holdOriginal ? 'original' : bgView } : null
  // The eyedropper belongs to one clip and this tab.
  useEffect(() => {
    if (picking && (picking !== clip?.id || (tab !== 'background' && tab !== 'adjust')))
      stopPicking()
  }, [picking, clip?.id, tab, stopPicking])
  // Hold \ to compare with the original.
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === '\\' && !isTyping(e.target)) setHoldOriginal(true)
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === '\\') setHoldOriginal(false)
    }
    const blur = () => setHoldOriginal(false)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    window.addEventListener('blur', blur)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
      window.removeEventListener('blur', blur)
    }
  }, [])

  // Cheap to count; re-read on every render (masks arriving re-render via maskVersion).
  const maskTotals = analyzer.progress()
  const previewStatus =
    matting.status === 'ready' && maskTotals.total > 0 && maskTotals.done < maskTotals.total
      ? `Removing background · ${Math.floor((maskTotals.done / maskTotals.total) * 100)}%`
      : null

  const bgInput = useRef<HTMLInputElement>(null)
  /** Puts a new background on a channel right under the selected clip, for its whole length. */
  async function addBackground(files: File[]) {
    if (!clip || !files.length) return
    const [item] = await addFiles(files.slice(0, 1))
    if (!item || item.kind === 'audio') return
    const p = historyRef.current.present
    const index = p.tracks.findIndex((t) => t.id === clip.trackId)
    flush()
    const next = place(
      p,
      item,
      { channelId: 'new', at: clip.start, index: index + 1 },
      item.kind === 'image' ? clip.duration : Math.min(item.duration, clip.duration),
    )
    commit({ ...next, selection: [clip.id], activeTrack: clip.trackId })
    setNotice({ text: `${item.name} placed under ${clip.name} as its background.`, tone: 'info' })
  }

  const removeBg = clip
    ? (() => {
        const tracks = project.tracks
        const at = tracks.findIndex((t) => t.id === clip.trackId)
        const below = new Set(
          tracks
            .slice(at + 1)
            .filter((t) => t.kind === 'visual' && t.visible)
            .map((t) => t.id),
        )
        const nothingBelow =
          settings.background.kind !== 'blur' &&
          !project.clips.some(
            (c) =>
              below.has(c.trackId) &&
              c.kind !== 'audio' &&
              c.start < clipEnd(clip) &&
              clipEnd(c) > clip.start,
          )
        const siblings = project.clips.filter(
          (c) => c.sourceId === clip.sourceId && c.id !== clip.id,
        ).length
        void maskVersion
        return {
          model: mattingModel.info,
          modelState: matting,
          onInstall: () => installMatting(),
          onCancelDownload: mattingModel.cancel,
          onRemoveModel: () => {
            void removeMatting()
            setNotice({ text: 'AI model removed from this browser.', tone: 'info' })
          },
          progress: analyzer.progressOf(clip),
          error: analyzer.error,
          view: bgView,
          onView: setBgView,
          checker,
          onChecker: setChecker,
          picking: picking === clip.id,
          onPicking: (on: boolean) => {
            pickFor.current = null
            setPicking(on ? clip.id : null)
          },
          onAuto: async () => {
            const item = allMedia.get(clip.sourceId)
            if (!item?.width) return null
            const t = now()
            const inside = t >= clip.start && t < clipEnd(clip)
            const source = await grabFrame(
              item,
              clip.kind === 'image' ? 0 : clip.offset + (inside ? t - clip.start : 0),
            )
            return source ? detectScreenColor(borderPixels(source, item)) : null
          },
          onApplyToMedia: () => {
            edit((p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.sourceId === clip.sourceId ? { ...c, background: clip.background } : c,
              ),
            }))
            setNotice({
              text: `Background removal applied to ${siblings} more clip(s).`,
              tone: 'info',
            })
          },
          siblings,
          nothingBelow,
          onAddBackground: () => bgInput.current?.click(),
        }
      })()
    : null

  /* Effects. */

  const [sideTab, setSideTab] = useState<'media' | 'text' | 'effects'>('media')

  /* Pane sizes: Library and Inspector widths, Timeline height, set by the splitters. */

  const [panes, setPanes] = useState<PaneSizes>(loadPanes)
  const panesRef = useRef(panes)
  const resizeSide = (side: PaneSide, size: number, total?: number) => {
    const next = resizePane(panesRef.current, side, size, total)
    panesRef.current = next
    setPanes(next)
  }
  const splitter = (side: PaneSide, label: string) => (
    <Splitter
      side={side}
      label={label}
      size={panes[side]}
      min={PANE_LIMITS[side].min}
      max={PANE_LIMITS[side].max}
      onResize={(size, total) => resizeSide(side, size, total)}
      onCommit={() => savePanes(panesRef.current)}
      onReset={() => {
        resizeSide(side, DEFAULT_PANES[side])
        savePanes(panesRef.current)
      }}
    />
  )
  const [fxHover, setFxHover] = useState<string | null>(null)

  /** Puts an effect on one picture clip. */
  const applyClipEffect = useCallback(
    (clipId: string, effectId: string) => {
      const p = historyRef.current.present
      const target = p.clips.find((c) => c.id === clipId)
      if (!target) return
      if ((target.effects?.length ?? 0) >= MAX_CLIP_EFFECTS) {
        setNotice({
          text: `${target.name} already has ${MAX_CLIP_EFFECTS} effects. Remove one in the Effects tab first.`,
          tone: 'warn',
        })
        return
      }
      flush()
      commit({
        ...addClipEffect(p, clipId, effectId),
        selection: [clipId],
        activeTrack: target.trackId,
      })
      setTab('effect')
      setNotice({
        text: `${effectById(effectId)?.name} added to ${target.name} only.`,
        tone: 'info',
      })
    },
    [commit, flush],
  )

  /**
   * Adds an effect segment: on `target` (an effect channel, a new channel at
   * an index, or a clip for a clip effect), or at the playhead on the effect
   * channel just above the selected clip, made if needed.
   */
  const dropEffect = useCallback(
    (effectId: string, target: DropTarget | null) => {
      const adjustment = effectId === ADJUSTMENT_ID
      if (target?.clipId) {
        if (adjustment) {
          // On one clip, an adjustment layer is just that clip's own Adjust.
          select([target.clipId])
          setTab('adjust')
        } else applyClipEffect(target.clipId, effectId)
        return
      }
      let p = historyRef.current.present
      let channelId: string | undefined
      let at = target?.at ?? now()
      if (target && target.channelId !== 'new') {
        channelId = p.tracks.find((t) => t.id === target.channelId && t.kind === 'effect')?.id
      }
      if (!channelId && !target) {
        // At the playhead: the effect channel right above the selected clip's channel, if free there.
        const sel = p.clips.find((c) => c.id === p.selection[0])
        const index = sel ? p.tracks.findIndex((t) => t.id === sel.trackId) : 0
        const above = p.tracks[index - 1]
        const free =
          above?.kind === 'effect' &&
          !p.clips.some((c) => c.trackId === above.id && at >= c.start && at < clipEnd(c))
        if (free) channelId = above.id
        else {
          const added = addChannel(p, 'effect')
          p = reorderChannel(added.project, added.channel.id, Math.max(0, index))
          channelId = added.channel.id
        }
        at = now()
      }
      if (!channelId) {
        const added = addChannel(p, 'effect')
        p = added.project
        if (target?.channelId === 'new' && target.index !== undefined) {
          p = reorderChannel(p, added.channel.id, target.index)
        }
        channelId = added.channel.id
      }
      flush()
      commit(
        adjustment
          ? addAdjustmentClip(p, { channelId, at })
          : addEffectClip(p, { channelId, effectId, at }),
      )
      setTab(adjustment ? 'adjust' : 'effect')
    },
    [applyClipEffect, commit, flush, now, select],
  )

  /* Text. */

  const [textView, setTextView] = useState<'styles' | 'captions'>('styles')
  const [textHover, setTextHover] = useState<{ data: TextData; place: TextPlace } | null>(null)
  const [animTry, setAnimTry] = useState<{ clipId: string; text: TextData } | null>(null)
  const [editingText, setEditingText] = useState<string | null>(null)
  const [savedStyles, setSavedStyles] = useState<SavedStyle[]>(loadStyles)
  const frameRef = useRef(frame)
  frameRef.current = frame

  // Typing ends: the edit becomes one undo step.
  useEffect(() => {
    if (!editingText) flush()
  }, [editingText, flush])
  // A try-out belongs to the clip it was started on.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the clip and tab are triggers
  useEffect(() => setAnimTry(null), [clip?.id, tab])
  // biome-ignore lint/correctness/useExhaustiveDependencies: the clip and tab are triggers
  useEffect(() => setBlendHover(null), [clip?.id, tab])

  /**
   * Adds a text in a style: on `target` (a channel, or a new channel at an
   * index), or at the playhead on a free text channel, made if needed.
   * Started from a button or the T key, it opens for typing.
   */
  const addText = useCallback(
    (preset: TextPreset, target: DropTarget | null, type = false) => {
      flush()
      let p = historyRef.current.present
      const at = target?.at ?? now()
      const data = newTextData(preset)
      let channelId: string | undefined
      if (target && target.channelId !== 'new') {
        channelId = p.tracks.find((t) => t.id === target.channelId && t.kind === 'visual')?.id
      }
      if (!channelId && !target) {
        // A channel holding only text, free at the playhead.
        channelId = p.tracks.find((t) => {
          const own = p.clips.filter((c) => c.trackId === t.id)
          return (
            t.kind === 'visual' &&
            own.length > 0 &&
            own.every((c) => c.kind === 'text' && !c.text?.linked) &&
            !own.some((c) => at < clipEnd(c) && at + DEFAULT_TEXT_DURATION > c.start)
          )
        })?.id
      }
      if (!channelId) {
        const added = addChannel(p, 'visual', 'Text')
        p = reorderChannel(
          added.project,
          added.channel.id,
          target?.channelId === 'new' && target.index !== undefined ? target.index : 0,
        )
        channelId = added.channel.id
      }
      const offset = placeOffset(preset.place, frameRef.current, textSize(data, frameRef.current))
      const next = addTextClip(p, {
        channelId,
        data,
        at,
        duration: DEFAULT_TEXT_DURATION,
        ...offset,
      })
      commit(next)
      setTab('text')
      setTextHover(null)
      const added = next.selection[0]
      if (type && added) {
        // Type into it where it shows: the playhead goes to its start.
        const c = next.clips.find((x) => x.id === added)
        if (c && (now() < c.start || now() >= clipEnd(c))) seek(c.start)
        setEditingText(added)
      }
    },
    [commit, flush, now, seek],
  )

  /** Lays cues on a new "Captions" channel at the top, in a caption style. */
  const placeCaptions = useCallback(
    (cues: Cue[], presetId: string) => {
      flush()
      const preset = textPresetById(presetId) ?? textPresets[0]
      const template: TextData = { ...newTextData(preset, ''), linked: true }
      const sample = newTextData(preset)
      const offset = placeOffset(preset.place, frameRef.current, textSize(sample, frameRef.current))
      const added = addChannel(historyRef.current.present, 'visual', 'Captions')
      const p = reorderChannel(added.project, added.channel.id, 0)
      const result = addCaptionClips(p, added.channel.id, cues, template, offset)
      if (!result.added) return 0
      commit({ ...result.project, activeTrack: added.channel.id })
      setSideTab('text')
      setTextView('captions')
      return result.added
    },
    [commit, flush],
  )

  async function importSubtitles(files: File[]) {
    const file = files[0]
    if (!file) return
    const cues = parseSubtitles(await file.text())
    if (!cues.length) {
      setNotice({
        text: `No captions found in ${file.name}. Use an SRT or VTT file.`,
        tone: 'warn',
      })
      return
    }
    const added = placeCaptions(cues, 'caption-box')
    setNotice({ text: `${added} caption(s) imported from ${file.name}.`, tone: 'info' })
  }

  const captionTracks = useMemo<CaptionTrack[]>(
    () =>
      project.tracks
        .map((t) => ({
          id: t.id,
          name: t.name,
          clips: project.clips
            .filter((c) => c.trackId === t.id && c.kind === 'text' && c.text?.linked)
            .sort((a, b) => a.start - b.start),
        }))
        .filter((t) => t.clips.length > 0),
    [project.tracks, project.clips],
  )

  const cuesOf = (channelId: string): Cue[] =>
    historyRef.current.present.clips
      .filter((c) => c.trackId === channelId && c.kind === 'text' && c.text)
      .sort((a, b) => a.start - b.start)
      .map((c) => ({ start: c.start, end: clipEnd(c), text: c.text?.content ?? '' }))

  function exportSubtitles(channelId: string) {
    const cues = cuesOf(channelId)
    if (!cues.length) return
    downloadBlob(new Blob([toSrt(cues)], { type: 'application/x-subrip' }), subtitleFileName(title))
  }

  /** Listens to the sound (whole mix or one clip) and writes captions with Whisper. */
  function runAutoCaptions(options: AutoCaptionOptions, on: CaptionRun) {
    let stopped = false
    let job: TranscribeJob | null = null
    const abortIfStopped = () => {
      if (stopped) throw new DOMException('Stopped', 'AbortError')
    }
    const done = (async () => {
      on.onStage('audio')
      const p = historyRef.current.present
      await ensureStretched(p, sourcesRef.current, () => {})
      let view = audioView(p, (id) => sourcesRef.current.has(id))
      if (options.source === 'clip' && clip) {
        view = { ...view, clips: view.clips.filter((c) => c.id === clip.id) }
      }
      if (!view.clips.length)
        throw new Error('There is no sound to listen to. Add a video or audio clip first.')
      const mix = await renderMix(view, sourcesRef.current, 16_000, 1)
      abortIfStopped()
      const mono = new Float32Array(new ArrayBuffer(mix.length * 4))
      const channels = Array.from({ length: mix.numberOfChannels }, (_, i) => mix.getChannelData(i))
      for (let i = 0; i < mix.length; i++) {
        let sum = 0
        for (const ch of channels) sum += ch[i]
        mono[i] = sum / channels.length
      }
      on.onStage('model')
      await installWhisper(options.size)
      abortIfStopped()
      on.onStage('listening')
      job = transcribe(mono, {
        language: options.language,
        onProgress: on.onProgress,
        onSegments: on.onSegments,
      })
      const result = await job.promise
      const cues = splitSegments(result.segments, captionLengths[options.length])
      if (!cues.length)
        throw new Error('No speech was heard. Check the language, or try the Accurate model.')
      return placeCaptions(cues, options.preset)
    })()
    return {
      done,
      stop: () => {
        stopped = true
        job?.stop()
      },
    }
  }

  const palette = useMemo(() => {
    const colors = new Set<string>()
    for (const c of project.clips) {
      const s = c.text?.style
      if (!s) continue
      colors.add(s.fill.color)
      if (s.fill.kind === 'gradient') colors.add(s.fill.color2)
      if (s.stroke.on) colors.add(s.stroke.color)
      if (s.box.on) colors.add(s.box.color)
    }
    return [...colors].slice(0, 8)
  }, [project.clips])

  const onTimelineDrop = useCallback(
    (item: DropItem, target: DropTarget | null) => {
      if (item.type === 'text') {
        const preset = textPresetById(item.preset) ?? savedStyles.find((s) => s.id === item.preset)
        if (preset) addText(preset, target)
        return
      }
      if (item.type === 'effect') {
        dropEffect(item.id, target)
        return
      }
      if (item.type === 'files') {
        void addFiles(item.files, target ?? { channelId: 'new', at: now() })
        return
      }
      if (item.type !== 'media') return
      const m = mediaRef.current.get(item.mediaId)
      if (!m) return
      let p = historyRef.current.present
      let to = target
      if (!to) {
        const added = addChannel(p, channelKindFor(m.kind))
        p = added.project
        to = { channelId: added.channel.id, at: now() }
      }
      commit(place(p, m, to))
    },
    [addFiles, now, place, commit, dropEffect, addText, savedStyles],
  )

  /* Extract dialogs. */

  function extractAudio(
    item: MediaItem,
    o: { channelId: string | 'new'; at: 'playhead' | 'start'; muteVideo: boolean },
  ) {
    let p = historyRef.current.present
    let channelId = o.channelId
    if (channelId === 'new') {
      const added = addChannel(p, 'audio', `${item.name} audio`)
      p = added.project
      channelId = added.channel.id
    }
    p = addMediaClip(p, {
      channelId,
      mediaId: item.id,
      name: `${item.name} audio`,
      kind: 'audio',
      duration: sourcesRef.current.get(item.id)?.duration ?? item.duration,
      at: o.at === 'start' ? 0 : now(),
    })
    if (o.muteVideo) {
      p = {
        ...p,
        clips: p.clips.map((c) =>
          c.sourceId === item.id && c.kind === 'video' ? { ...c, detachAudio: true } : c,
        ),
      }
    }
    commit(p)
    setDialog(null)
    setNotice({ text: `Audio of ${item.name} added to a channel.`, tone: 'info' })
  }

  async function extractFrames(files: File[], placement: Placement) {
    setDialog(null)
    const items = await addFiles(files)
    if (placement.kind === 'bin' || !items.length) {
      setNotice({ text: `${items.length} frame(s) added to Media.`, tone: 'info' })
      return
    }
    let p = historyRef.current.present
    let channelId = placement.channelId
    if (channelId === 'new') {
      const added = addChannel(p, 'visual', 'Frames')
      p = added.project
      channelId = added.channel.id
    }
    let at =
      placement.at === 'end'
        ? Math.max(0, ...p.clips.filter((c) => c.trackId === channelId).map(clipEnd))
        : now()
    for (const item of items) {
      p = addMediaClip(p, {
        channelId,
        mediaId: item.id,
        name: item.name,
        kind: 'image',
        duration: placement.seconds,
        at,
      })
      const placed = p.clips.find((c) => c.id === p.selection[0])
      if (placed) at = clipEnd(placed)
    }
    commit(p)
    setNotice({ text: `${items.length} frame(s) placed on the timeline.`, tone: 'info' })
  }

  /* Editing actions. */

  const split = useCallback(() => {
    const t = now()
    const p = historyRef.current.present
    let result = splitClips(p, t, p.selection)
    if (result.count === 0 && p.selection.length) result = splitClips(p, t)
    if (result.count === 0)
      return setNotice({ text: 'No clip under the playhead to split.', tone: 'warn' })
    commit(result.project)
  }, [now, commit])

  const remove = useCallback(
    (ripple = false) => {
      const p = historyRef.current.present
      if (!p.selection.length) return
      commit(deleteClips(p, p.selection, ripple))
      setNotice({
        text: `Deleted ${p.selection.length === 1 ? 'the clip' : `${p.selection.length} clips`}${ripple ? ' and closed the gap' : ''}. ⌘Z to undo.`,
        tone: 'info',
      })
    },
    [commit],
  )

  const duplicate = useCallback(() => {
    const p = historyRef.current.present
    if (p.selection.length) commit(duplicateClips(p, p.selection))
  }, [commit])

  const changeChannel = useCallback(
    (id: string, patch: Partial<Omit<Channel, 'id' | 'kind'>>, live = false) =>
      edit((p) => updateChannel(p, id, patch), live || 'volume' in patch || 'pan' in patch),
    [edit],
  )

  const removeChannelById = useCallback(
    (id: string) => {
      const p = historyRef.current.present
      const count = p.clips.filter((c) => c.trackId === id).length
      commit(removeChannel(p, id))
      if (count) setNotice({ text: 'Channel deleted. ⌘Z to undo.', tone: 'info' })
    },
    [commit],
  )

  const duplicateChannelById = useCallback(
    (id: string) => {
      const p = historyRef.current.present
      const next = duplicateChannel(p, id)
      if (next === p) return
      commit(next)
      if (next.tracks.length - p.tracks.length > 1)
        setNotice({
          text: 'Copied with the channel above it, the stencil of its track matte.',
          tone: 'info',
        })
    },
    [commit],
  )

  /* Transitions: the cut being edited is the marker clicked, or the one next to the selected clip. */

  const cut = useMemo(() => {
    const byId = (id: string | null) => project.clips.find((c) => c.id === id)
    let from: VClip | undefined = byId(cutId)
    if (!from && clip && clip.kind !== 'audio')
      from = nextClip(project, clip) ? clip : previousClip(project, clip)
    const next = from && nextClip(project, from)
    return from && next ? { clip: from, next, max: maxTransition(project, from) } : null
  }, [project, cutId, clip])

  const [transitionDefaults, setTransitionDefaults] = useState<TransitionDefaults>({
    duration: defaultTransition.duration,
    easing: defaultTransition.easing,
  })
  const applyTransition = useCallback(
    (clipId: string, settings: TransitionSettings | null, live = false) => {
      if (settings) setTransitionDefaults({ duration: settings.duration, easing: settings.easing })
      if (live) {
        liveEdit((p) => setTransition(p, clipId, settings))
        return
      }
      const p = historyRef.current.present
      const next = setTransition(p, clipId, settings)
      if (next === p && settings)
        setNotice({ text: 'These clips are too short for a transition.', tone: 'warn' })
      commit(next)
    },
    [commit, liveEdit],
  )

  /* Export. */

  const [exportRun, setExportRun] = useState<ExportProgress | null>(null)
  const [exportResult, setExportResult] = useState<{ name: string; size: number } | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const exportAbort = useRef<AbortController | null>(null)

  async function runExport(size: SizePreset, quality: VideoQuality, subtitles = false) {
    flush()
    if (playingRef.current) pause()
    const controller = new AbortController()
    exportAbort.current = controller
    setExportResult(null)
    setExportError(null)
    setExportRun({ stage: 'audio', frame: 0, frames: 0, fps: 0 })
    try {
      if (historyRef.current.present.clips.some((c) => c.background?.mode === 'ai')) {
        if (mattingModel.getState().status !== 'ready') await installMatting()
        await analyzer.complete((m) =>
          setExportRun({ stage: 'masks', frame: m.done, frames: m.total, fps: 0 }),
        )
        controller.signal.throwIfAborted()
      }
      // Sound that keeps its pitch at another speed must be ready before the mix.
      await ensureStretched(historyRef.current.present, sourcesRef.current, () => {})
      const target = { ...settings, size }
      const blob = await exportVideo({
        project: historyRef.current.present,
        media: allMedia,
        sources: sourcesRef.current,
        settings: target,
        size,
        bitrate: videoBitrate(target, quality),
        title,
        signal: controller.signal,
        onProgress: setExportRun,
        maskOf: analyzer.maskOf,
      })
      const name = videoFileName(title)
      downloadBlob(blob, name)
      // The captions file follows the video, so the browser keeps both downloads.
      if (subtitles && captionTracks[0]) exportSubtitles(captionTracks[0].id)
      setExportResult({ name, size: blob.size })
    } catch (error) {
      if (!controller.signal.aborted) {
        setExportError(
          error instanceof ExportError || (error instanceof Error && error.message.includes('AI'))
            ? error.message
            : 'Export failed. Try HD, or a shorter video.',
        )
        console.warn('Video editor: export failed', error)
      }
    } finally {
      setExportRun(null)
      exportAbort.current = null
    }
  }

  /* Keyframes, at the playhead. */

  const shownClip = useMemo(() => (clip ? animateAt(clip, position) : null), [clip, position])
  const keyControls = useMemo((): KeyControls | null => {
    if (!clip || clip.kind === 'audio') return null
    const ct = contentTimeIn(clip, position)
    const inside = position >= clip.start - 1e-6 && position <= clipEnd(clip) + 1e-6
    const change = (update: (c: VClip) => VClip) =>
      commit(mapClip(historyRef.current.present, clip.id, update))
    // Tracks that can hold a keyframe now: mask ones need a shape mask (and an outline for the path).
    const usable = (track: KeyTrack) => {
      if (!track.startsWith('mask.')) return true
      if (clip.mask?.kind !== 'shape') return false
      if (track === 'mask.path') return (clip.mask.shape.path?.length ?? 0) >= 3
      return true
    }
    return {
      inside,
      state: (track) => trackState(clip, track, ct),
      toggle: (track) => usable(track) && change((c) => toggleKey(c, track, ct)),
      toggleAll: (tracks) => {
        const here = tracks.filter((t) => trackState(clip, t, ct) === 'on')
        const list = here.length ? here : tracks.filter(usable)
        change((c) => list.reduce((acc, t) => toggleKey(acc, t, ct), c))
      },
      step: (dir, tracks) => {
        const next = stepKey(clip, ct, dir, tracks)
        if (next !== null) seek(timelineTime(clip, next))
      },
      canStep: (dir, tracks) => stepKey(clip, ct, dir, tracks) !== null,
      count: (tracks) => keyTimes(clip, tracks).length,
      ease: easeAtTime(clip, ct),
      setEase: (ease) => change((c) => setEaseAt(c, ct, ease)),
      removeHere: () => change((c) => removeKeysAt(c, ct)),
      clear: (tracks) => change((c) => clearKeys(c, ct, tracks)),
    }
  }, [clip, position, commit, seek])

  /** Shift+K: keyframes for every value of the open tab (mask tab: the mask's). */
  const toggleTabKeys = useCallback(() => {
    if (!keyControls?.inside || !clip) return
    const pen = clip.mask?.shape.shape === 'pen'
    const tracks: KeyTrack[] =
      tab === 'adjust'
        ? basicGroups
            .filter((g) => g.id !== 'detail')
            .flatMap((g) => g.keys.map((k): KeyTrack => `color.${k}`))
        : tab === 'mask'
          ? pen
            ? ['mask.path', 'mask.feather', 'mask.expand']
            : ['mask.position', 'mask.size', 'mask.rotation', 'mask.feather', 'mask.expand']
          : ['position', 'scale', 'rotation', 'opacity']
    keyControls.toggleAll(tracks)
  }, [keyControls, clip, tab])

  /* Keyboard. */

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (dialog || isTyping(event.target) || event.altKey) return
      const key = event.key.toLowerCase()
      const p = historyRef.current.present
      if (event.metaKey || event.ctrlKey) {
        const actions: Record<string, () => void> = {
          z: event.shiftKey ? redo : undo,
          y: redo,
          d: () => {
            if (!event.shiftKey) duplicate()
            else if (p.activeTrack) duplicateChannelById(p.activeTrack)
          },
          a: () => select(p.clips.map((c) => c.id)),
          e: () => setDialog({ kind: 'export' }),
        }
        const action = actions[key]
        if (!action) return
        event.preventDefault()
        action()
        return
      }
      if (key === 'k' && event.shiftKey) {
        event.preventDefault()
        toggleTabKeys()
        return
      }
      const nudge = event.shiftKey ? 1 : 1 / settings.fps
      const active = p.tracks.find((t) => t.id === p.activeTrack)
      const actions: Record<string, () => void> = {
        ' ': togglePlay,
        k: togglePlay,
        home: () => seek(0),
        end: () => seek(projectDuration(p)),
        arrowleft: () => seek(now() - nudge),
        arrowright: () => seek(now() + nudge),
        s: split,
        delete: () => remove(event.shiftKey),
        backspace: () => remove(event.shiftKey),
        escape: () => select([]),
        t: () => addText(textPresets[0], null, true),
        enter: () => {
          const c = p.clips.find((x) => x.id === p.selection[0])
          if (c?.kind === 'text') setEditingText(c.id)
        },
        n: () => setSnap((on) => !on),
        g: () => setShowGuides((on) => !on),
        m: () => active && changeChannel(active.id, { muted: !active.muted }),
        h: () =>
          active &&
          active.kind !== 'audio' &&
          changeChannel(active.id, { visible: !active.visible }),
        '+': () => timelineRef.current?.zoomBy(1.5),
        '=': () => timelineRef.current?.zoomBy(1.5),
        '-': () => timelineRef.current?.zoomBy(1 / 1.5),
        '0': () => timelineRef.current?.fit(),
      }
      const action = actions[key]
      if (!action) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    toggleTabKeys,
    dialog,
    undo,
    redo,
    duplicate,
    duplicateChannelById,
    select,
    togglePlay,
    seek,
    now,
    split,
    remove,
    changeChannel,
    settings.fps,
    addText,
  ])

  /* Render. */

  const channel = project.tracks.find((t) => t.id === (clip?.trackId ?? project.activeTrack))
  const sizeTag = sizePresets.find((p) => p.value === settings.size)?.tag
  const zoomLabel = `${Math.round(pps)} px/s`
  const exportable = canExportVideo()

  return (
    <div
      {...pageDrop.props}
      className={cn(
        // From lg up the editor fills the workspace: top bar, panes, then the Timeline.
        'relative flex flex-col gap-3 lg:h-[var(--workspace-h,860px)] lg:gap-0',
        // Full screen: the editor covers the page; below lg it scrolls inside.
        fullscreen.on && cn(FULLSCREEN_CLASS, 'max-lg:overflow-y-auto'),
        pageDrop.over && 'rounded-2xl outline-2 outline-offset-4 outline-purple-500 outline-dashed',
      )}
      style={
        {
          // The row above keeps MAIN_MIN plus the top bar (44) and its gap and splitter (16).
          '--timeline-h': `min(${panes.timeline}px, calc(100% - ${MAIN_MIN + 60}px))`,
        } as CSSProperties
      }
    >
      <input
        ref={bgInput}
        type="file"
        accept="image/*,video/*"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          void addBackground([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        accept={mediaAccept}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          void addFiles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />

      <input
        ref={captionInput}
        type="file"
        accept=".srt,.vtt,text/vtt,application/x-subrip"
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => {
          void importSubtitles([...(event.target.files ?? [])])
          event.target.value = ''
        }}
      />

      {/* Top bar. */}
      <div className="glass flex shrink-0 flex-wrap items-center gap-1.5 rounded-xl px-2 py-1.5 lg:mb-2 lg:h-11 lg:flex-nowrap">
        <input
          aria-label="Project name"
          value={title}
          onChange={(e) => {
            titleTouched.current = true
            setTitle(e.target.value)
          }}
          className="w-48 min-w-0 rounded-md bg-transparent px-2 py-1 text-sm font-semibold outline-none hover:bg-zinc-900/5 focus:bg-zinc-900/5 dark:hover:bg-white/5 dark:focus:bg-white/5"
        />
        <button
          type="button"
          onClick={() => setDialog({ kind: 'settings' })}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200/80 px-2.5 text-xs font-semibold whitespace-nowrap hover:border-purple-400 dark:border-white/10"
          title="Project settings"
        >
          <RatioIcon ratio={settings.ratio} className="size-4 text-purple-500" />
          {settings.ratio} · {sizeTag} {frame.width}×{frame.height} · {settings.fps} fps
          <Settings2 className="size-3.5 text-zinc-400" aria-hidden="true" />
        </button>
        <span className="mx-1 h-5 w-px bg-zinc-300 dark:bg-white/10" aria-hidden="true" />
        <ToolButton
          size="sm"
          label="Undo"
          shortcut="⌘Z"
          disabled={history.past.length === 0}
          onClick={undo}
        >
          <Undo2 className="size-3.5" />
        </ToolButton>
        <ToolButton
          size="sm"
          label="Redo"
          shortcut="⌘⇧Z"
          disabled={history.future.length === 0}
          onClick={redo}
        >
          <Redo2 className="size-3.5" />
        </ToolButton>
        <p
          role="status"
          className={cn(
            'min-w-0 flex-1 truncate px-2 text-xs font-medium',
            notice?.tone === 'warn'
              ? 'text-amber-600 dark:text-amber-300'
              : 'text-emerald-600 dark:text-emerald-400',
          )}
        >
          {notice?.text}
        </p>
        <button
          type="button"
          disabled={!exportable || project.clips.length === 0}
          title={
            exportable
              ? 'Export MP4 (⌘E)'
              : 'This browser cannot encode video. Try Chrome, Edge or Safari.'
          }
          onClick={() => setDialog({ kind: 'export' })}
          className="btn-glow flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold disabled:opacity-50"
        >
          <Download className="size-3.5" aria-hidden="true" />
          Export
        </button>
        <ToolButton
          size="sm"
          label={fullscreen.on ? 'Leave full screen' : 'Full screen'}
          shortcut={fullscreen.on ? 'Esc' : undefined}
          onClick={fullscreen.toggle}
        >
          {fullscreen.on ? <Shrink className="size-3.5" /> : <Expand className="size-3.5" />}
        </ToolButton>
      </div>

      {/* Media · Preview · Inspector, with a splitter between each pair. */}
      <div
        className="grid gap-3 lg:min-h-0 lg:flex-1 lg:grid-cols-[var(--pane-left)_8px_minmax(0,1fr)_8px_var(--pane-right)] lg:gap-0"
        style={
          {
            '--pane-left': `${panes.left}px`,
            // On a narrow screen the Inspector gives way so the Preview keeps its minimum.
            '--pane-right': `min(${panes.right}px, max(${PANE_LIMITS.right.min}px, calc(100% - ${panes.left + 2 * SPLITTER_WIDTH + PREVIEW_MIN}px)))`,
          } as CSSProperties
        }
      >
        <aside aria-label="Library" className="glass flex min-h-0 flex-col rounded-2xl">
          <div
            role="tablist"
            aria-label="Library"
            className="m-2 mb-0 grid grid-cols-3 gap-0.5 rounded-lg bg-zinc-900/5 p-0.5 dark:bg-white/5"
          >
            {(
              [
                ['media', 'Media'],
                ['text', 'Text'],
                ['effects', 'Effects'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={sideTab === id}
                onClick={() => setSideTab(id)}
                className={cn(
                  'flex h-7 items-center justify-center gap-1 rounded-md text-[11px] font-semibold transition',
                  sideTab === id
                    ? 'bg-white text-purple-700 shadow dark:bg-white/15 dark:text-purple-200'
                    : 'text-zinc-500 hover:text-purple-600 dark:text-zinc-400',
                )}
              >
                {id === 'effects' && <WandSparkles className="size-3.5" aria-hidden="true" />}
                {id === 'text' && <Type className="size-3.5" aria-hidden="true" />}
                {label}
                {id === 'media' && media.size > 0 && (
                  <span className="opacity-60">{media.size}</span>
                )}
              </button>
            ))}
          </div>
          {sideTab === 'media' ? (
            <MediaBin
              items={[...media.values()]}
              loading={loading}
              onBrowse={() => fileInput.current?.click()}
              onPlace={(item) => commit(place(historyRef.current.present, item, null))}
              onRemove={removeMedia}
              onExtractAudio={(item) => setDialog({ kind: 'audio', item })}
              onExtractFrames={(item) => setDialog({ kind: 'frames', item })}
            />
          ) : sideTab === 'text' ? (
            <TextLibrary
              saved={savedStyles}
              onDeleteSaved={(id) => {
                const next = savedStyles.filter((s) => s.id !== id)
                setSavedStyles(next)
                saveStyles(next)
              }}
              onAdd={(preset) => addText(preset, null, true)}
              onHover={(preset) =>
                setTextHover(preset ? { data: newTextData(preset), place: preset.place } : null)
              }
              tracks={captionTracks}
              time={position}
              onImport={() => captionInput.current?.click()}
              onAuto={() => setDialog({ kind: 'captions' })}
              onExport={exportSubtitles}
              onSeekTo={(c) => {
                seek(c.start)
                select([c.id], c.trackId)
              }}
              onEditCaption={(id, content, live) =>
                edit((p) => {
                  const c = p.clips.find((x) => x.id === id)
                  return c?.text ? setTextData(p, id, { ...c.text, content }) : p
                }, live)
              }
              view={textView}
              onView={setTextView}
            />
          ) : (
            <EffectLibrary
              onAdd={(id) => dropEffect(id, null)}
              onApplyToClip={
                clip && clip.kind !== 'audio' && clip.kind !== 'effect'
                  ? (id) => applyClipEffect(clip.id, id)
                  : undefined
              }
              onHover={setFxHover}
            />
          )}
        </aside>
        {splitter('left', 'Resize the library')}
        <section
          aria-label="Preview"
          className="glass flex min-h-[50vh] flex-col rounded-2xl p-2 lg:min-h-0"
        >
          <div className="min-h-0 flex-1">
            <Preview
              project={project}
              media={allMedia}
              settings={settings}
              frame={frame}
              playing={playing}
              getTime={getTime}
              time={position}
              showGuides={showGuides}
              filterOverride={clip && filterHover ? { clipId: clip.id, filter: filterHover } : null}
              onSelect={(id) =>
                select(
                  id ? [id] : [],
                  id ? project.clips.find((c) => c.id === id)?.trackId : undefined,
                )
              }
              onPreview={(p) => dispatch({ type: 'preview', project: p })}
              onCommit={(p, base) => {
                flush()
                dispatch({ type: 'commit', project: p, base })
              }}
              maskOf={analyzer.maskOf}
              maskVersion={maskVersion}
              inspect={inspect}
              checker={removingBg && checker}
              picking={picking}
              onPicked={(color, live) => {
                if (pickFor.current) {
                  if (!live) pickFor.current.done(hexToRgb(color))
                  return
                }
                const target = historyRef.current.present.clips.find((c) => c.id === picking)
                if (!target) return
                const background = {
                  ...target.background,
                  mode: 'chroma' as const,
                  chroma: { ...target.background.chroma, color },
                }
                edit((p) => updateClip(p, target.id, { background }), live)
              }}
              onPickEnd={stopPicking}
              status={previewStatus}
              effectPreview={fxHover}
              textPreview={textHover}
              blendPreview={clip && blendHover ? { clipId: clip.id, blend: blendHover } : null}
              maskEdit={tab === 'mask'}
              compare={holdOriginal && !removingBg ? { split: 1 } : compare}
              onCompareSplit={(split) => setCompare({ split })}
              scopes={tab === 'adjust' && !!clip}
              pickHint={pickFor.current?.hint}
              animTry={animTry}
              editing={editingText}
              onEditText={setEditingText}
              onTextInput={(content) => {
                const id = editingText
                if (!id) return
                liveEdit((p) => {
                  const c = p.clips.find((x) => x.id === id)
                  return c?.text ? setTextData(p, id, { ...c.text, content }) : p
                })
              }}
            />
          </div>
          {/* Transport. */}
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <ToolButton size="sm" label="Go to start" shortcut="Home" onClick={() => seek(0)}>
              <SkipBack className="size-3.5" />
            </ToolButton>
            <button
              type="button"
              onClick={togglePlay}
              disabled={project.clips.length === 0}
              className="btn-glow grid size-8 place-items-center rounded-full disabled:opacity-50 pointer-coarse:size-11"
            >
              {playing ? (
                <Pause className="size-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="size-4 translate-x-px fill-current" aria-hidden="true" />
              )}
              <span className="sr-only">{playing ? 'Pause' : 'Play'} (Space)</span>
            </button>
            <TimeReadout
              compact
              playing={playing}
              getTime={getTime}
              time={position}
              duration={duration}
            />
            <span className="flex-1" />
            <ToolButton
              size="sm"
              label={`Guides and safe area ${showGuides ? 'on' : 'off'}`}
              shortcut="G"
              pressed={showGuides}
              onClick={() => setShowGuides((v) => !v)}
            >
              <Grid3x3 className="size-3.5" />
            </ToolButton>
            <label
              className="flex items-center gap-2"
              title="Master volume (double click to reset)"
            >
              <Volume2 className="size-3.5 text-zinc-500 dark:text-zinc-400" aria-hidden="true" />
              <span className="sr-only">Master volume</span>
              <input
                type="range"
                min={0}
                max={1.5}
                step={0.01}
                value={masterVolume}
                onChange={(e) => setMasterVolume(Number(e.target.value))}
                onDoubleClick={() => setMasterVolume(1)}
                className="h-1 w-20 cursor-pointer accent-purple-500"
              />
            </label>
            <LevelMeter playing={playing} levels={levels} />
          </div>
        </section>
        {splitter('right', 'Resize the inspector')}
        <Inspector
          tab={tab}
          onTab={setTab}
          clip={shownClip}
          many={selected.length}
          channel={channel}
          item={clip ? allMedia.get(clip.sourceId) : undefined}
          frame={frame}
          cut={cut}
          onClip={(patch: ClipPatch, live) => {
            if (!clip) return
            // Transform and mask go through keyframes: animated values get one at the playhead.
            const { transform, mask, color, ...rest } = patch
            edit((p) => {
              let q = p
              if (transform || mask || color) {
                q = editAt(
                  q,
                  clip.id,
                  {
                    ...(transform && { transform }),
                    ...(mask && { mask }),
                    ...(color && { color }),
                  },
                  position,
                )
              }
              return Object.keys(rest).length ? updateClip(q, clip.id, rest) : q
            }, live)
          }}
          keys={keyControls}
          onSpeed={(speed, live) => clip && edit((p) => setClipSpeed(p, clip.id, speed), live)}
          adjust={{
            picking: !!picking && !!pickFor.current,
            onPick: (hint, done) => {
              if (!clip || clip.kind === 'effect') return
              if (picking && pickFor.current) {
                stopPicking()
                return
              }
              pickFor.current = { hint, done }
              setPicking(clip.id)
            },
            compare: !!compare,
            onCompare: () => setCompare((c) => (c ? null : { split: 0.5 })),
            onApplyToChannel: () => {
              if (!clip) return
              edit((p) => ({
                ...p,
                clips: p.clips.map((c) =>
                  c.trackId === clip.trackId && c.kind === clip.kind
                    ? { ...c, color: clip.color }
                    : c,
                ),
              }))
              setNotice({ text: 'Adjust applied to every clip on the channel.', tone: 'info' })
            },
          }}
          onChannel={(patch, live) => channel && changeChannel(channel.id, patch, live)}
          onFilterHover={setFilterHover}
          onFilterAll={() => {
            if (!clip) return
            edit((p) => ({
              ...p,
              clips: p.clips.map((c) =>
                c.trackId === clip.trackId && c.kind !== 'audio' && c.kind !== 'effect'
                  ? { ...c, filter: clip.filter }
                  : c,
              ),
            }))
            setNotice({ text: 'Filter applied to every clip on the channel.', tone: 'info' })
          }}
          onDetach={() => {
            if (!clip) return
            const result = detachAudio(historyRef.current.present, clip.id)
            commit(result.project)
            if (result.audioClipId)
              setNotice({ text: 'Audio detached to its own channel.', tone: 'info' })
          }}
          onTransition={(s, live) => cut && applyTransition(cut.clip.id, s, live)}
          transitionDefaults={transitionDefaults}
          onTransitionDefaults={setTransitionDefaults}
          removeBg={removeBg ?? undefined}
          onEffects={(list, live) => clip && edit((p) => setClipEffects(p, clip.id, list), live)}
          onEffectsToChannel={() => {
            if (!clip) return
            edit((p) =>
              p.clips
                .filter(
                  (c) => c.trackId === clip.trackId && c.kind !== 'audio' && c.kind !== 'effect',
                )
                .reduce((q, c) => setClipEffects(q, c.id, clip.effects), p),
            )
            setNotice({ text: 'Effects applied to every clip on the channel.', tone: 'info' })
          }}
          layer={{
            media: [...media.values()].filter((m) => m.kind !== 'audio'),
            channelAbove: (() => {
              if (!clip) return null
              const i = project.tracks.findIndex((t) => t.id === clip.trackId)
              const above = project.tracks[i - 1]
              return above?.kind === 'visual' ? above.name : null
            })(),
            onBlendHover: setBlendHover,
            onLayerToChannel: () => {
              if (!clip) return
              edit((p) => ({
                ...p,
                clips: p.clips.map((c) =>
                  c.trackId === clip.trackId && c.kind !== 'audio' && c.kind !== 'effect'
                    ? {
                        ...c,
                        blend: clip.blend,
                        transform: { ...c.transform, opacity: clip.transform.opacity },
                      }
                    : c,
                ),
              }))
              setNotice({
                text: 'Opacity and blend applied to every clip on the channel.',
                tone: 'info',
              })
            },
          }}
          text={{
            onFillBelow: () => {
              if (!clip) return
              const p = historyRef.current.present
              const i = p.tracks.findIndex((t) => t.id === clip.trackId)
              const below = p.tracks[i + 1]
              const targets =
                below?.kind === 'visual'
                  ? p.clips.filter(
                      (c) =>
                        c.trackId === below.id &&
                        c.kind !== 'text' &&
                        c.start < clipEnd(clip) &&
                        clipEnd(c) > clip.start,
                    )
                  : []
              if (!targets.length) {
                setNotice({
                  text: 'Put a video or image on the channel right under this text first.',
                  tone: 'warn',
                })
                return
              }
              commit({
                ...p,
                clips: p.clips.map((c) =>
                  targets.some((x) => x.id === c.id)
                    ? {
                        ...c,
                        mask: {
                          ...(c.mask ?? defaultMask),
                          kind: 'channel',
                          channelUse: 'alpha',
                          invert: false,
                        },
                      }
                    : c,
                ),
              })
              setNotice({
                text: 'The video now shows through the text. Undo or the Mask tab turns it off.',
                tone: 'info',
              })
            },
            palette,
            onChange: (data, live) => clip && edit((p) => setTextData(p, clip.id, data), live),
            onTry: (data) => setAnimTry(data && clip ? { clipId: clip.id, text: data } : null),
            onApplyToChannel: () => {
              const source = clip?.text
              if (!clip || !source) return
              edit((p) =>
                p.clips
                  .filter((c) => c.trackId === clip.trackId && c.kind === 'text' && c.text)
                  .reduce(
                    (q, c) =>
                      c.text
                        ? setTextData(q, c.id, {
                            ...c.text,
                            style: source.style,
                            animation: source.animation,
                          })
                        : q,
                    p,
                  ),
              )
              setNotice({ text: 'Style applied to every text on the channel.', tone: 'info' })
            },
            onSaveStyle: () => {
              const source = clip?.text
              if (!source) return
              const name = source.content.split('\n')[0].slice(0, 24) || 'My style'
              const style: SavedStyle = {
                id: uid('style'),
                name,
                group: 'My styles',
                sample: source.content.slice(0, 60) || 'Your text',
                style: source.style,
                animation: source.animation,
                place: 'center',
              }
              const next = [style, ...savedStyles].slice(0, 40)
              setSavedStyles(next)
              saveStyles(next)
              setNotice({ text: `Saved “${name}” under My styles in the Text tab.`, tone: 'info' })
            },
          }}
          onTransitionAll={(s) => {
            if (!cut) return
            commit(setChannelTransitions(historyRef.current.present, cut.clip.trackId, s))
            setNotice({ text: 'Transition applied to every cut on the channel.', tone: 'info' })
          }}
        />
      </div>

      {/* Timeline, sized by the splitter above it. */}
      {splitter('timeline', 'Resize the timeline')}
      <section
        aria-label="Timeline"
        className="glass flex flex-col gap-2 rounded-2xl p-2 lg:h-[var(--timeline-h)] lg:shrink-0"
      >
        <div role="toolbar" aria-label="Edit" className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={split}
            disabled={project.clips.length === 0}
            title="Split at playhead (S)"
            className="btn-glow flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold disabled:opacity-50 pointer-coarse:h-10"
          >
            <Scissors className="size-3.5" aria-hidden="true" />
            Split
            <kbd className="hidden rounded bg-white/20 px-1 font-mono text-[10px] sm:inline">S</kbd>
          </button>
          <ToolButton
            size="sm"
            label="Delete"
            shortcut="Del"
            disabled={selected.length === 0}
            onClick={() => remove()}
          >
            <Trash2 className="size-3.5" />
          </ToolButton>
          <ToolButton
            size="sm"
            label="Duplicate"
            shortcut="⌘D"
            disabled={selected.length === 0}
            onClick={duplicate}
          >
            <Copy className="size-3.5" />
          </ToolButton>
          <ToolButton
            size="sm"
            label={`Snapping ${snap ? 'on' : 'off'}. Hold Alt while dragging to bypass`}
            shortcut="N"
            pressed={snap}
            onClick={() => setSnap((on) => !on)}
          >
            <Magnet className="size-3.5" />
          </ToolButton>
          <ShortcutHelp />
          <fieldset className="ml-auto flex items-center gap-1">
            <legend className="sr-only">Zoom</legend>
            <ToolButton
              size="sm"
              label="Zoom out"
              shortcut="−"
              disabled={pps <= MIN_PPS}
              onClick={() => timelineRef.current?.zoomBy(1 / 1.5)}
            >
              <Minus className="size-3.5" />
            </ToolButton>
            <input
              type="range"
              aria-label="Timeline zoom"
              min={Math.log(MIN_PPS)}
              max={Math.log(MAX_PPS)}
              step={0.01}
              value={Math.log(pps)}
              onChange={(e) => setPps(Math.exp(Number(e.target.value)))}
              className="hidden h-1 w-20 accent-purple-500 sm:block"
            />
            <span className="hidden w-14 text-center font-mono text-[10px] text-zinc-500 tabular-nums md:inline dark:text-zinc-400">
              {zoomLabel}
            </span>
            <ToolButton
              size="sm"
              label="Zoom in"
              shortcut="+"
              disabled={pps >= MAX_PPS}
              onClick={() => timelineRef.current?.zoomBy(1.5)}
            >
              <Plus className="size-3.5" />
            </ToolButton>
            <ToolButton
              size="sm"
              label="Fit project"
              shortcut="0"
              onClick={() => timelineRef.current?.fit()}
            >
              <Maximize2 className="size-3.5" />
            </ToolButton>
          </fieldset>
        </div>
        <Timeline
          ref={timelineRef}
          project={project}
          media={allMedia}
          sources={sourcesRef.current}
          pps={pps}
          onPps={setPps}
          playing={playing}
          getTime={getTime}
          time={position}
          snap={snap}
          onSeek={seek}
          onSelect={select}
          onCommit={(p, base) => {
            flush()
            dispatch({ type: 'commit', project: p, base })
          }}
          onChannelChange={(id, patch) => changeChannel(id, patch)}
          onChannelMove={(id, d) => commit(moveChannel(historyRef.current.present, id, d))}
          onChannelReorder={(id, index) =>
            commit(reorderChannel(historyRef.current.present, id, index))
          }
          onChannelRemove={removeChannelById}
          onChannelDuplicate={duplicateChannelById}
          onAddChannel={(kind) => commit(addChannel(historyRef.current.present, kind).project)}
          onDrop={onTimelineDrop}
          onCut={(clipId) => {
            const c = project.clips.find((x) => x.id === clipId)
            dispatch({ type: 'select', selection: [clipId], activeTrack: c?.trackId })
            setCutId(clipId)
            setTab('transition')
          }}
          onEditText={(id) => {
            const c = project.clips.find((x) => x.id === id)
            if (!c) return
            select([id], c.trackId)
            if (now() < c.start || now() >= clipEnd(c)) seek(c.start)
            setTab('text')
            setEditingText(id)
          }}
          onCutDrop={(clipId, id) => {
            const c = project.clips.find((x) => x.id === clipId)
            applyTransition(clipId, {
              ...(c?.transition ?? { ...defaultTransition, ...transitionDefaults }),
              id,
            })
            dispatch({ type: 'select', selection: [clipId], activeTrack: c?.trackId })
            setCutId(clipId)
            setTab('transition')
          }}
        />
      </section>

      {dialog?.kind === 'settings' && (
        <ProjectSettingsDialog
          settings={settings}
          onClose={() => setDialog(null)}
          onSave={(s) => {
            setSettings(s)
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === 'export' && (
        <ExportDialog
          settings={settings}
          duration={duration}
          title={title}
          onTitle={(t) => {
            titleTouched.current = true
            setTitle(t)
          }}
          running={exportRun}
          result={exportResult}
          error={exportError}
          onClose={() => setDialog(null)}
          hasCaptions={captionTracks.length > 0}
          onExport={(size, quality, subtitles) => void runExport(size, quality, subtitles)}
          onStop={() => exportAbort.current?.abort()}
        />
      )}
      {dialog?.kind === 'captions' && (
        <AutoCaptionsDialog
          clipName={
            clip && (clip.kind === 'audio' || (clip.kind === 'video' && !clip.detachAudio))
              ? clip.name
              : null
          }
          run={runAutoCaptions}
          onClose={() => setDialog(null)}
          onDone={(added) => {
            setDialog(null)
            setNotice({ text: `${added} caption(s) added on a Captions channel.`, tone: 'info' })
          }}
          onImport={() => captionInput.current?.click()}
        />
      )}
      {dialog?.kind === 'audio' && (
        <ExtractAudioDialog
          item={dialog.item}
          channels={project.tracks}
          onClose={() => setDialog(null)}
          onConfirm={(o) => extractAudio(dialog.item, o)}
        />
      )}
      {dialog?.kind === 'frames' && (
        <ExtractFramesDialog
          item={dialog.item}
          channels={project.tracks}
          onClose={() => setDialog(null)}
          onConfirm={(files, placement) => void extractFrames(files, placement)}
        />
      )}
    </div>
  )
}
