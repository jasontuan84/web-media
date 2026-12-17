import { AudioLines, Camera, Check, Images, LoaderCircle, Square } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import type { ProbeInfo } from '@/lib/probe'
import { formatTime } from '../../audio/split/split'
import {
  type FrameMode,
  type FrameSettings,
  frameFileName,
  intervalOptions,
} from '../extract/keyframes'
import { useFrames } from '../extract/useFrames'
import type { VideoSource } from '../extract/useVideoSource'
import { Modal } from './Modal'
import type { MediaItem } from './media'
import { type Channel, DEFAULT_IMAGE_DURATION } from './project'

export type Placement =
  | { kind: 'bin' }
  | { kind: 'channel'; channelId: string | 'new'; at: 'playhead' | 'end'; seconds: number }

const fieldClass =
  'w-full rounded-lg border border-zinc-200 bg-white/70 px-2.5 py-1.5 text-sm dark:border-white/10 dark:bg-white/[0.04]'

function ChannelSelect({
  channels,
  value,
  onChange,
  newLabel,
}: {
  channels: Channel[]
  value: string
  onChange: (v: string) => void
  newLabel: string
}) {
  return (
    <select
      aria-label="Channel"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={fieldClass}
    >
      <option value="new">{newLabel}</option>
      {channels.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  )
}

/* Audio from video. */

export function ExtractAudioDialog({
  item,
  channels,
  onClose,
  onConfirm,
}: {
  item: MediaItem
  channels: Channel[]
  onClose: () => void
  onConfirm: (options: {
    channelId: string | 'new'
    at: 'playhead' | 'start'
    muteVideo: boolean
  }) => void
}) {
  const audioChannels = channels.filter((c) => c.kind === 'audio')
  const [channelId, setChannelId] = useState('new')
  const [at, setAt] = useState<'playhead' | 'start'>('playhead')
  const [muteVideo, setMuteVideo] = useState(true)
  return (
    <Modal
      title="Audio from video"
      subtitle={`${item.name} · ${formatTime(item.duration)}`}
      onClose={onClose}
      className="w-[min(480px,94vw)]"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onConfirm({ channelId, at, muteVideo })}>
            <AudioLines className="size-4" aria-hidden="true" />
            Add audio
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="space-y-1.5">
          <span className="block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
            Channel
          </span>
          <ChannelSelect
            channels={audioChannels}
            value={channelId}
            onChange={setChannelId}
            newLabel="New audio channel"
          />
        </div>
        <Segmented
          label="Place"
          value={at}
          onChange={setAt}
          columns={2}
          options={[
            { value: 'playhead', label: 'At the playhead' },
            { value: 'start', label: 'At the start' },
          ]}
        />
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={muteVideo}
            onChange={(e) => setMuteVideo(e.target.checked)}
            className="mt-0.5 size-4 accent-purple-500"
          />
          <span>
            Silence this video's own sound on the timeline
            <span className="block text-xs text-zinc-500 dark:text-zinc-400">
              So the sound is not heard twice. Each clip can be changed later in its Audio tab.
            </span>
          </span>
        </label>
      </div>
    </Modal>
  )
}

/* Frames from video. */

interface Pick {
  key: string
  time: number
  url: string
  blob: Blob
}

export function ExtractFramesDialog({
  item,
  channels,
  onClose,
  onConfirm,
}: {
  item: MediaItem
  channels: Channel[]
  onClose: () => void
  onConfirm: (files: File[], placement: Placement) => void
}) {
  const [mode, setMode] = useState<FrameMode>('keyframes')
  const [interval, setInterval] = useState(5)
  const settings: FrameSettings = useMemo(() => ({ mode, interval }), [mode, interval])
  const source: VideoSource = useMemo(
    () => ({
      file: item.file,
      extension: item.file.name.split('.').pop()?.toLowerCase() || 'mp4',
      url: item.url,
      duration: item.duration,
      probe: { video: { width: item.width, height: item.height } } as unknown as ProbeInfo,
    }),
    [item],
  )
  const { frames, status, progress, cancel } = useFrames(source, settings)

  // Frames captured by hand at the player's time.
  const [captured, setCaptured] = useState<Pick[]>([])
  const capturedRef = useRef(captured)
  capturedRef.current = captured
  useEffect(
    () => () => {
      for (const c of capturedRef.current) URL.revokeObjectURL(c.url)
    },
    [],
  )
  const videoRef = useRef<HTMLVideoElement>(null)
  const [time, setTime] = useState(0)

  async function capture() {
    const video = videoRef.current
    if (!video?.videoWidth) return
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    canvas.getContext('2d')?.drawImage(video, 0, 0)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.92))
    if (!blob) return
    const pick: Pick = {
      key: `c${Date.now()}`,
      time: video.currentTime,
      url: URL.createObjectURL(blob),
      blob,
    }
    setCaptured((c) => [...c, pick])
    setOrder((o) => [...o, pick.key])
  }

  const all: Pick[] = useMemo(
    () =>
      [
        ...frames.map((f) => ({ key: `f${f.id}`, time: f.time, url: f.thumbUrl, blob: f.blob })),
        ...captured,
      ].sort((a, b) => a.time - b.time),
    [frames, captured],
  )
  const byKey = useMemo(() => new Map(all.map((p) => [p.key, p])), [all])
  /** Picked frames, in the order they were picked: that is their order on the channel. */
  const [order, setOrder] = useState<string[]>([])
  const picked = order.filter((k) => byKey.has(k))
  const toggle = (key: string) =>
    setOrder((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]))

  const [target, setTarget] = useState<'channel' | 'bin'>('channel')
  const visual = channels.filter((c) => c.kind === 'visual')
  const [channelId, setChannelId] = useState('new')
  const [at, setAt] = useState<'playhead' | 'end'>('playhead')
  const [seconds, setSeconds] = useState(DEFAULT_IMAGE_DURATION)

  function confirm() {
    const files = picked.map((key) => {
      const p = byKey.get(key) as Pick
      return new File([p.blob], frameFileName(item.file.name, p.time, 'webp'), {
        type: 'image/webp',
      })
    })
    onConfirm(
      files,
      target === 'bin' ? { kind: 'bin' } : { kind: 'channel', channelId, at, seconds },
    )
  }

  const running = status === 'running'

  return (
    <Modal
      title="Frames from video"
      subtitle={`${item.name} · pick frames in the order they should play`}
      onClose={onClose}
      className="w-[min(1100px,96vw)]"
      footer={
        <>
          <span className="mr-auto text-sm text-zinc-500 dark:text-zinc-400">
            {picked.length
              ? `${picked.length} picked · ${formatTime(picked.length * seconds)} on the timeline`
              : 'Click frames to pick them'}
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" disabled={picked.length === 0} onClick={confirm}>
            <Images className="size-4" aria-hidden="true" />
            {target === 'bin' ? 'Add to media' : `Place ${picked.length || ''} on channel`}
          </Button>
        </>
      }
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Segmented
                label="Find frames"
                value={mode}
                onChange={setMode}
                columns={3}
                options={[
                  { value: 'keyframes', label: 'Keyframes' },
                  { value: 'scene', label: 'Scene changes' },
                  { value: 'interval', label: 'Every…' },
                ]}
              />
            </div>
            {mode === 'interval' && (
              <select
                aria-label="Interval"
                value={interval}
                onChange={(e) => setInterval(Number(e.target.value))}
                className={cn(fieldClass, 'w-28')}
              >
                {intervalOptions.map((s) => (
                  <option key={s} value={s}>
                    {s} s
                  </option>
                ))}
              </select>
            )}
            {running && (
              <Button variant="ghost" size="sm" onClick={cancel}>
                <Square className="size-3.5 fill-current" aria-hidden="true" />
                Stop
              </Button>
            )}
          </div>
          <p
            className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400"
            role="status"
          >
            {running && <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />}
            {running
              ? `Finding frames… ${Math.round(progress.ratio * 100)}%`
              : status === 'error'
                ? 'Could not read frames from this video. Capture them by hand below.'
                : `${all.length} frames${status === 'capped' ? ' (limit reached)' : ''}`}
          </p>
          <ul className="grid max-h-[46vh] [scrollbar-width:thin] grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-5">
            {all.map((p) => {
              const index = picked.indexOf(p.key)
              return (
                <li key={p.key}>
                  <button
                    type="button"
                    aria-pressed={index >= 0}
                    onClick={() => toggle(p.key)}
                    onDoubleClick={() => {
                      if (videoRef.current) videoRef.current.currentTime = p.time
                    }}
                    title="Click to pick; double click to open in the player"
                    className={cn(
                      'relative block w-full overflow-hidden rounded-lg border-2 transition',
                      index >= 0
                        ? 'border-purple-500 shadow-lg shadow-purple-500/30'
                        : 'border-transparent hover:border-purple-300',
                    )}
                  >
                    <img
                      src={p.url}
                      alt={`Frame at ${formatTime(p.time)}`}
                      className="aspect-video w-full bg-black object-cover"
                    />
                    <span className="absolute bottom-1 left-1 rounded bg-black/60 px-1 font-mono text-[10px] text-white">
                      {formatTime(p.time, { ms: true })}
                    </span>
                    {index >= 0 && (
                      <span className="absolute top-1 right-1 grid size-5 place-items-center rounded-full bg-purple-600 text-[10px] font-bold text-white">
                        {index + 1}
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={all.length === 0}
              onClick={() => setOrder(all.map((p) => p.key))}
            >
              <Check className="size-4" aria-hidden="true" />
              Pick all
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={picked.length === 0}
              onClick={() => setOrder([])}
            >
              Clear picks
            </Button>
          </div>
        </div>

        <div className="space-y-5">
          <div className="space-y-2">
            <video
              ref={videoRef}
              src={item.url}
              muted
              playsInline
              preload="auto"
              onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
              onSeeked={(e) => setTime(e.currentTarget.currentTime)}
              className="aspect-video w-full rounded-xl bg-black object-contain"
            />
            <input
              type="range"
              aria-label="Player time"
              min={0}
              max={item.duration}
              step={0.01}
              value={time}
              onChange={(e) => {
                if (videoRef.current) videoRef.current.currentTime = Number(e.target.value)
              }}
              className="h-1 w-full accent-purple-500"
            />
            <div className="flex items-center gap-2">
              <label className="flex flex-1 items-center gap-2 text-xs">
                <span className="text-zinc-500">At</span>
                <input
                  type="number"
                  min={0}
                  max={item.duration}
                  step={0.1}
                  value={Math.round(time * 100) / 100}
                  onChange={(e) => {
                    const v = e.target.valueAsNumber
                    if (videoRef.current && Number.isFinite(v))
                      videoRef.current.currentTime = Math.min(item.duration, Math.max(0, v))
                  }}
                  className={cn(fieldClass, 'font-mono')}
                />
                <span className="text-zinc-500">s</span>
              </label>
              <Button size="sm" onClick={() => void capture()}>
                <Camera className="size-4" aria-hidden="true" />
                Capture
              </Button>
            </div>
          </div>

          <Segmented
            label="Send picks to"
            value={target}
            onChange={setTarget}
            columns={2}
            options={[
              { value: 'channel', label: 'A channel' },
              { value: 'bin', label: 'Media only' },
            ]}
          />
          {target === 'channel' ? (
            <div className="space-y-3">
              <ChannelSelect
                channels={visual}
                value={channelId}
                onChange={setChannelId}
                newLabel="New video channel"
              />
              <Segmented
                label="Start"
                value={at}
                onChange={setAt}
                columns={2}
                options={[
                  { value: 'playhead', label: 'At playhead' },
                  { value: 'end', label: 'After last clip' },
                ]}
              />
              <label className="block">
                <span className="mb-1 flex justify-between text-xs">
                  <span>Each image lasts</span>
                  <span className="font-mono">{seconds.toFixed(1)} s</span>
                </span>
                <input
                  type="range"
                  min={0.2}
                  max={10}
                  step={0.1}
                  value={seconds}
                  onChange={(e) => setSeconds(Number(e.target.value))}
                  className="h-1 w-full accent-purple-500"
                />
              </label>
            </div>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              The picks go to Media as images; drag them onto any channel from there.
            </p>
          )}
        </div>
      </div>
    </Modal>
  )
}
