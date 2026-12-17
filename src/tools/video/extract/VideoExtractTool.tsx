import { CircleAlert, CircleCheck, Images, LoaderCircle, RotateCcw, Square } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { FileDropArea } from '@/components/tool/FileDropArea'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'
import { formatBytes, formatDuration } from '@/lib/format'
import { takePendingFile } from '@/lib/pendingFile'
import { player, usePlayerState } from '@/lib/player'
import { zipFiles } from '@/lib/zip'
import { useFFmpeg } from '@/wasm'
import { AudioCard } from './AudioCard'
import { markSimilar } from './dedupe'
import { FrameGrid, type TileSize } from './FrameGrid'
import { FrameLightbox } from './FrameLightbox'
import { convertImage, type ImageFormat, imageFormats } from './images'
import {
  baseName,
  defaultFrameSettings,
  type FrameSettings,
  frameAt,
  frameFileName,
  MAX_FRAMES,
} from './keyframes'
import { ModeCard } from './ModeCard'
import { SaveBar } from './SaveBar'
import { type AudioTarget, useAudioTrack } from './useAudioTrack'
import { type Frame, useFrames } from './useFrames'
import { acceptAttribute, useVideoSource } from './useVideoSource'
import { VideoPreview } from './VideoPreview'

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))

export default function VideoExtractTool() {
  const video = useVideoSource()
  const { source } = video
  const [settings, setSettings] = useState<FrameSettings>(defaultFrameSettings)
  const [runKey, setRunKey] = useState(0)
  const audio = useAudioTrack(source)
  const extraction = useFrames(source, settings, runKey)
  const { load: warmUp } = useFFmpeg()

  const [audioTarget, setAudioTarget] = useState<AudioTarget>('source')
  const [savingAudio, setSavingAudio] = useState(false)
  const [hideSimilar, setHideSimilar] = useState(true)
  const [tileSize, setTileSize] = useState<TileSize>('M')
  const [imageFormat, setImageFormat] = useState<ImageFormat>('jpg')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [anchor, setAnchor] = useState<number | null>(null)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [savingImages, setSavingImages] = useState(false)
  const [time, setTime] = useState(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const replaceInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    warmUp().catch(() => undefined)
    const file = takePendingFile()
    if (file) video.load(file)
  }, [warmUp, video.load])

  // A new video or a new way of picking frames starts a fresh selection.
  // biome-ignore lint/correctness/useExhaustiveDependencies: these values are reset triggers
  useEffect(() => {
    setSelected(new Set())
    setAnchor(null)
    setLightbox(null)
    setTime(0)
  }, [source, settings, runKey])

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new video resets the audio format
  useEffect(() => setAudioTarget('source'), [source])

  /* Frames shown, after hiding near-duplicates. */

  const { frames } = extraction
  const hidden = useMemo(() => markSimilar(frames.map((f) => f.hash)), [frames])
  const hiddenCount = hidden.filter(Boolean).length
  const visible = useMemo(
    () => (hideSimilar ? frames.filter((_, i) => !hidden[i]) : frames),
    [frames, hidden, hideSimilar],
  )
  const visibleTimes = useMemo(() => visible.map((f) => f.time), [visible])
  const currentIndex = frameAt(visibleTimes, time)
  const currentId = currentIndex >= 0 ? visible[currentIndex].id : null

  /* Only one thing plays at a time: the video or the extracted audio. */

  const { playing: audioPlaying } = usePlayerState()
  useEffect(() => {
    if (audioPlaying) videoRef.current?.pause()
  }, [audioPlaying])

  const seek = useCallback((frame: Frame) => {
    const el = videoRef.current
    if (el) el.currentTime = frame.time
    setTime(frame.time)
  }, [])

  /* Selection. */

  const toggle = useCallback(
    (id: number, range = false) => {
      setSelected((current) => {
        const next = new Set(current)
        if (range && anchor !== null) {
          const a = visible.findIndex((f) => f.id === anchor)
          const b = visible.findIndex((f) => f.id === id)
          if (a >= 0 && b >= 0) {
            for (const f of visible.slice(Math.min(a, b), Math.max(a, b) + 1)) next.add(f.id)
            return next
          }
        }
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      })
      if (!range) setAnchor(id)
    },
    [anchor, visible],
  )

  const chosen = useMemo(() => visible.filter((f) => selected.has(f.id)), [visible, selected])
  const allSelected = visible.length > 0 && chosen.length === visible.length
  const selectAll = useCallback(() => setSelected(new Set(visible.map((f) => f.id))), [visible])
  const clear = useCallback(() => setSelected(new Set()), [])
  const chosenBytes =
    chosen.reduce((sum, f) => sum + f.blob.size, 0) * imageFormats[imageFormat].sizeFactor

  useEffect(() => {
    if (!source) return
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || lightbox !== null) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a' && visible.length) {
        event.preventDefault()
        selectAll()
      } else if (event.key === 'Escape' && selected.size) clear()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [source, lightbox, visible.length, selected.size, selectAll, clear])

  /* Saving. */

  const saveFrame = async (frame: Frame) => {
    if (!source) return
    const blob = await convertImage(frame.blob, imageFormat)
    downloadBlob(
      blob,
      frameFileName(source.file.name, frame.time, imageFormats[imageFormat].extension),
    )
  }

  const saveImages = async () => {
    if (!source || chosen.length === 0) return
    if (chosen.length === 1) return saveFrame(chosen[0])
    setSavingImages(true)
    try {
      const extension = imageFormats[imageFormat].extension
      const files = []
      for (const frame of chosen) {
        files.push({
          name: frameFileName(source.file.name, frame.time, extension),
          blob: await convertImage(frame.blob, imageFormat),
        })
      }
      downloadBlob(await zipFiles(files), `${baseName(source.file.name)} - frames.zip`)
    } finally {
      setSavingImages(false)
    }
  }

  const saveAudio = async () => {
    setSavingAudio(true)
    try {
      const blob = await audio.exportAudio(audioTarget)
      if (blob) downloadBlob(blob, audio.fileName(audioTarget))
    } catch (err) {
      console.warn('Video extract: audio export failed', err)
    } finally {
      setSavingAudio(false)
    }
  }

  /* Render. */

  const pick = useCallback((files: File[]) => files[0] && video.load(files[0]), [video.load])

  if (!video.file) {
    return (
      <FileDropArea
        onFiles={pick}
        accept={acceptAttribute}
        multiple={false}
        title="Drop a video"
        subtitle={
          <>
            MP4, MOV, WebM, MKV and more.
            <br />
            The audio and keyframes are extracted right in your browser.
          </>
        }
      />
    )
  }

  const v = source?.probe.video
  const meta = source
    ? [
        v?.width && v.height ? `${v.width}×${v.height}` : null,
        v?.codec.toUpperCase(),
        source.fps ? `${Math.round(source.fps * 100) / 100} fps` : null,
        formatDuration(source.duration),
        formatBytes(source.file.size),
      ].filter((m): m is string => !!m)
    : []

  const { status, progress } = extraction
  const running = status === 'running'
  const skeletons = running ? Math.max(0, Math.min(6, MAX_FRAMES - frames.length)) : 0

  return (
    <div className="space-y-5">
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

      {video.stage === 'error' && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
        >
          <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
          <p className="flex-1">{video.error}</p>
          <Button size="sm" onClick={() => replaceInput.current?.click()}>
            Choose another video
          </Button>
        </div>
      )}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_23rem]">
        {video.previewUrl ? (
          <VideoPreview
            key={video.previewUrl}
            url={video.previewUrl}
            videoRef={videoRef}
            duration={source?.duration ?? 0}
            time={time}
            frameTimes={visibleTimes}
            current={currentIndex}
            onTime={setTime}
            onPlay={() => player.pause()}
            fileName={video.file.name}
            meta={meta}
            onReplace={() => replaceInput.current?.click()}
            onDropFiles={pick}
          />
        ) : (
          <div className="glass aspect-video rounded-3xl" />
        )}
        <div className="flex min-w-0 flex-col gap-5">
          <AudioCard
            source={source}
            status={audio.status}
            progress={audio.progress}
            track={audio.track}
            target={audioTarget}
            onTarget={setAudioTarget}
            onSave={saveAudio}
            saving={savingAudio || audio.exporting !== null}
            fileName={audio.fileName(audioTarget)}
          />
          <ModeCard
            settings={settings}
            onChange={setSettings}
            hideSimilar={hideSimilar}
            onHideSimilar={setHideSimilar}
            hiddenCount={hiddenCount}
          />
        </div>
      </div>

      <section aria-label="Frames" className="glass space-y-4 rounded-3xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold">
            <Images className="size-4 text-fuchsia-500" aria-hidden="true" />
            Frames
            <span className="font-medium text-zinc-500 dark:text-zinc-400">{visible.length}</span>
          </h2>
          <Button
            size="sm"
            onClick={allSelected ? clear : selectAll}
            disabled={visible.length === 0}
          >
            {allSelected ? 'Clear selection' : 'Select all'}
          </Button>
          <p className="hidden text-xs text-zinc-500 md:block dark:text-zinc-400">
            Shift+click selects a range · ⌘A all · Enter or double-click opens
          </p>
          <fieldset className="ml-auto flex gap-1 rounded-xl bg-zinc-900/5 p-1 dark:bg-black/25">
            <legend className="sr-only">Thumbnail size</legend>
            {(['S', 'M', 'L'] as const).map((s) => (
              <label
                key={s}
                className={cn(
                  'grid h-8 min-w-9 cursor-pointer place-items-center rounded-lg text-xs font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                  tileSize === s
                    ? 'bg-purple-600 text-white'
                    : 'text-zinc-600 hover:text-purple-700 dark:text-zinc-300',
                )}
              >
                <input
                  type="radio"
                  name="tile-size"
                  checked={tileSize === s}
                  onChange={() => setTileSize(s)}
                  className="sr-only"
                />
                <span aria-hidden="true">{s}</span>
                <span className="sr-only">
                  {{ S: 'Small', M: 'Medium', L: 'Large' }[s]} thumbnails
                </span>
              </label>
            ))}
          </fieldset>
        </div>

        <FramesStatus
          status={status}
          count={frames.length}
          hidden={hideSimilar ? hiddenCount : 0}
          done={progress.done}
          total={progress.total}
          ratio={progress.ratio}
          waiting={!source && video.stage === 'reading'}
          onCancel={extraction.cancel}
          onRerun={() => setRunKey((k) => k + 1)}
          onInterval={() => setSettings({ mode: 'interval', interval: 10 })}
        />

        {(visible.length > 0 || skeletons > 0) && (
          <FrameGrid
            frames={visible}
            selected={selected}
            currentId={currentId}
            size={tileSize}
            skeletons={skeletons}
            onToggle={toggle}
            onSeek={seek}
            onOpen={(id) => setLightbox(visible.findIndex((f) => f.id === id))}
          />
        )}

        <SaveBar
          count={chosen.length}
          bytes={chosenBytes}
          format={imageFormat}
          onFormat={setImageFormat}
          onClear={clear}
          onSave={saveImages}
          saving={savingImages}
        />
      </section>

      <FrameLightbox
        frames={visible}
        index={lightbox}
        selected={selected}
        onIndex={(i) => {
          setLightbox(i)
          if (i !== null && visible[i]) seek(visible[i])
        }}
        onToggle={(id) => toggle(id)}
        onSave={saveFrame}
      />
    </div>
  )
}

function FramesStatus({
  status,
  count,
  hidden,
  done,
  total,
  ratio,
  waiting,
  onCancel,
  onRerun,
  onInterval,
}: {
  status: ReturnType<typeof useFrames>['status']
  count: number
  hidden: number
  done: number
  total: number
  ratio: number
  waiting: boolean
  onCancel: () => void
  onRerun: () => void
  onInterval: () => void
}) {
  if (waiting) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        Reading the video…
      </p>
    )
  }
  if (status === 'running') {
    return (
      <div role="status" className="flex flex-wrap items-center gap-3">
        <LoaderCircle className="size-4 animate-spin text-purple-500" aria-hidden="true" />
        <p className="text-sm">
          Extracting frames: <strong>{count}</strong> found
          {total > 1 && (
            <span className="text-zinc-500 dark:text-zinc-400">
              {' '}
              · part {Math.min(done + 1, total)} of {total}
            </span>
          )}
        </p>
        <div className="h-1.5 min-w-24 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
          <div
            className="h-full rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-500 transition-[width]"
            style={{ width: `${Math.max(ratio, 0.03) * 100}%` }}
          />
        </div>
        <Button size="sm" variant="ghost" onClick={onCancel}>
          <Square className="size-3.5 fill-current" aria-hidden="true" />
          Stop
        </Button>
      </div>
    )
  }
  if (status === 'capped') {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center gap-3 rounded-2xl bg-amber-400/10 p-3 text-sm text-amber-800 dark:text-amber-200"
      >
        <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
        <p className="flex-1">
          This video has more than {MAX_FRAMES} frames to show, so extraction stopped there. Pick
          frames every 10 seconds to cover the whole video.
        </p>
        <Button size="sm" onClick={onInterval}>
          Every 10 seconds
        </Button>
      </div>
    )
  }
  if (status === 'cancelled') {
    return (
      <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
        <p className="text-zinc-600 dark:text-zinc-300">
          Stopped. {count} {count === 1 ? 'frame' : 'frames'} kept.
        </p>
        <Button size="sm" variant="ghost" onClick={onRerun}>
          <RotateCcw className="size-3.5" aria-hidden="true" />
          Start again
        </Button>
      </div>
    )
  }
  if (status === 'error') {
    return (
      <div
        role="alert"
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300"
      >
        <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
        <p className="flex-1">
          Could not extract frames. This video may use a codec the browser engine cannot decode.
        </p>
        <Button size="sm" onClick={onRerun}>
          Try again
        </Button>
      </div>
    )
  }
  if (status === 'done') {
    return (
      <p
        role="status"
        className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"
      >
        <CircleCheck className="size-4" aria-hidden="true" />
        {count === 0
          ? 'No frames found with this option. Try another one.'
          : `${count} ${count === 1 ? 'frame' : 'frames'} extracted${hidden ? `, ${hidden} near-duplicates hidden` : ''}.`}
      </p>
    )
  }
  return null
}
