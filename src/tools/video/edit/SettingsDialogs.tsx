import { CircleCheck, Download, LoaderCircle, Square } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { Segmented } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { formatBytes, formatDuration } from '@/lib/format'
import type { ExportProgress } from './export/exporter'
import {
  audioBitrates,
  estimateBytes,
  frameRates,
  frameSize,
  type ProjectSettings,
  type Ratio,
  ratios,
  type SizePreset,
  sampleRates,
  sizePresets,
  type VideoQuality,
  videoBitrate,
} from './settings'

/** A frame of the ratio's shape, as the icon of a ratio card. */
export function RatioIcon({ ratio, className }: { ratio: Ratio; className?: string }) {
  const r = ratios.find((x) => x.value === ratio) ?? ratios[0]
  const k = 22 / Math.max(r.w, r.h)
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect
        x={12 - (r.w * k) / 2}
        y={12 - (r.h * k) / 2}
        width={r.w * k}
        height={r.h * k}
        rx="2"
        fill="currentColor"
        fillOpacity="0.15"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  )
}

function Label({ children }: { children: string }) {
  return (
    <p className="mb-2 text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
      {children}
    </p>
  )
}

export function ProjectSettingsDialog({
  settings,
  onClose,
  onSave,
}: {
  settings: ProjectSettings
  onClose: () => void
  onSave: (settings: ProjectSettings) => void
}) {
  const [s, setS] = useState(settings)
  const size = frameSize(s.ratio, s.size)
  return (
    <Modal
      title="Project settings"
      subtitle="Frame shape, size, speed, background and sound of the whole video."
      onClose={onClose}
      className="w-[min(760px,94vw)]"
      footer={
        <>
          <span className="mr-auto font-mono text-sm text-zinc-500 dark:text-zinc-400">
            {size.width}×{size.height} · {s.fps} fps · {s.audio.bitrate} kbps
          </span>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onSave(s)}>
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-6">
        <fieldset>
          <legend className="sr-only">Aspect ratio</legend>
          <Label>Aspect ratio</Label>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {ratios.map((r) => {
              const active = s.ratio === r.value
              return (
                <button
                  key={r.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setS({ ...s, ratio: r.value })}
                  className={cn(
                    'relative flex flex-col items-center gap-1 rounded-2xl border px-2 py-3 text-center transition',
                    active
                      ? 'border-glow border-2 shadow-lg shadow-purple-500/20'
                      : 'border-zinc-200/80 hover:border-purple-300 dark:border-white/10',
                  )}
                >
                  {r.value === '9:16' && (
                    <span className="absolute -top-2 rounded-full bg-gradient-to-r from-fuchsia-500 to-purple-600 px-1.5 text-[9px] font-bold text-white">
                      DEFAULT
                    </span>
                  )}
                  <RatioIcon
                    ratio={r.value}
                    className={cn('size-10', active ? 'text-purple-500' : 'text-zinc-400')}
                  />
                  <span className="text-sm font-bold">{r.value}</span>
                  <span className="text-[10px] leading-tight text-zinc-500 dark:text-zinc-400">
                    {r.use}
                  </span>
                </button>
              )
            })}
          </div>
        </fieldset>
        <div className="grid gap-6 sm:grid-cols-2">
          <Segmented
            label="Frame size"
            value={s.size}
            onChange={(size) => setS({ ...s, size })}
            columns={2}
            size="card"
            options={sizePresets.map((p) => {
              const f = frameSize(s.ratio, p.value)
              return { value: p.value, label: p.label, hint: `${f.width}×${f.height}` }
            })}
          />
          <Segmented
            label="Frame rate"
            value={s.fps}
            onChange={(fps) => setS({ ...s, fps })}
            columns={4}
            size="card"
            options={frameRates.map((f) => ({ value: f, label: String(f), hint: 'fps' }))}
          />
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <Segmented
              label="Background"
              value={s.background.kind}
              onChange={(kind) => setS({ ...s, background: { ...s.background, kind } })}
              columns={3}
              options={[
                { value: 'blur', label: 'Blur' },
                { value: 'black', label: 'Black' },
                { value: 'color', label: 'Color' },
              ]}
            />
            {s.background.kind === 'color' && (
              <label className="mt-2 flex items-center gap-2 text-sm">
                <input
                  type="color"
                  value={s.background.color}
                  onChange={(e) =>
                    setS({ ...s, background: { ...s.background, color: e.target.value } })
                  }
                  className="h-8 w-12 cursor-pointer rounded border-0 bg-transparent"
                />
                Fill color behind the pictures
              </label>
            )}
            <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
              Shows where a picture does not cover the frame. Blur uses the bottom picture.
            </p>
          </div>
          <div className="space-y-4">
            <Segmented
              label="Audio bitrate (AAC)"
              value={s.audio.bitrate}
              onChange={(bitrate) => setS({ ...s, audio: { ...s.audio, bitrate } })}
              columns={4}
              options={audioBitrates.map((b) => ({ value: b, label: String(b), hint: 'kbps' }))}
              size="card"
            />
            <Segmented
              label="Sample rate"
              value={s.audio.sampleRate}
              onChange={(sampleRate) => setS({ ...s, audio: { ...s.audio, sampleRate } })}
              columns={2}
              options={sampleRates.map((r) => ({ value: r, label: `${r / 1000} kHz` }))}
            />
          </div>
        </div>
      </div>
    </Modal>
  )
}

const stageText = {
  masks: 'Removing backgrounds (AI)',
  audio: 'Mixing the sound',
  video: 'Rendering frames',
  mux: 'Writing the MP4',
}

export function ExportDialog({
  settings,
  duration,
  title,
  onTitle,
  running,
  result,
  error,
  onClose,
  onExport,
  onStop,
  hasCaptions = false,
}: {
  settings: ProjectSettings
  duration: number
  title: string
  onTitle: (title: string) => void
  running: ExportProgress | null
  result: { name: string; size: number } | null
  error: string | null
  onClose: () => void
  onExport: (size: SizePreset, quality: VideoQuality, subtitles: boolean) => void
  onStop: () => void
  /** Captions in the project: offer an .srt next to the video. */
  hasCaptions?: boolean
}) {
  const [size, setSize] = useState<SizePreset>(settings.size)
  const [subtitles, setSubtitles] = useState(true)
  const [quality, setQuality] = useState<VideoQuality>('high')
  const bps = videoBitrate({ ...settings, size }, quality)
  const frame = frameSize(settings.ratio, size)
  const estimate = estimateBytes(duration, bps, settings.audio.bitrate)
  const ratio = running
    ? running.stage === 'video' || running.stage === 'masks'
      ? running.frame / Math.max(1, running.frames)
      : running.stage === 'mux'
        ? 1
        : 0
    : 0
  const remaining =
    running?.stage === 'video' && running.fps > 0
      ? (running.frames - running.frame) / running.fps
      : null

  return (
    <Modal
      title="Export video"
      subtitle={`MP4 (H.264 + AAC) · ${formatDuration(duration)} · rendered on this device`}
      onClose={running ? onStop : onClose}
      className="w-[min(620px,94vw)]"
      footer={
        running ? (
          <Button onClick={onStop}>
            <Square className="size-3.5 fill-current" aria-hidden="true" />
            Stop
          </Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Close
            </Button>
            <Button
              variant="primary"
              disabled={duration <= 0}
              onClick={() => onExport(size, quality, hasCaptions && subtitles)}
            >
              <Download className="size-4" aria-hidden="true" />
              Export {sizePresets.find((p) => p.value === size)?.tag}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-6">
        <label className="block space-y-1.5">
          <span className="text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
            File name
          </span>
          <span className="flex items-center rounded-xl border border-zinc-200 bg-white/70 pr-3 dark:border-white/10 dark:bg-white/[0.04]">
            <input
              value={title}
              disabled={!!running}
              onChange={(e) => onTitle(e.target.value)}
              className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none"
            />
            <span className="text-sm text-zinc-400">.mp4</span>
          </span>
        </label>
        <Segmented
          label="Resolution"
          value={size}
          onChange={setSize}
          disabled={!!running}
          columns={2}
          size="card"
          options={sizePresets.map((p) => {
            const f = frameSize(settings.ratio, p.value)
            return { value: p.value, label: p.label, hint: `${f.width}×${f.height}` }
          })}
        />
        <Segmented
          label="Quality"
          value={quality}
          onChange={setQuality}
          disabled={!!running}
          columns={3}
          size="card"
          options={(['standard', 'high', 'max'] as const).map((q) => ({
            value: q,
            label: q[0].toUpperCase() + q.slice(1),
            hint: `${(videoBitrate({ ...settings, size }, q) / 1e6).toFixed(1)} Mbps`,
          }))}
        />
        {hasCaptions && (
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={subtitles}
              disabled={!!running}
              onChange={(e) => setSubtitles(e.target.checked)}
              className="size-4 accent-purple-500"
            />
            Also save subtitles (.srt)
            <span className="text-zinc-500 dark:text-zinc-400">
              for YouTube and players that turn captions on and off
            </span>
          </label>
        )}
        <p className="rounded-xl bg-zinc-900/5 px-4 py-3 text-sm dark:bg-white/5">
          {frame.width}×{frame.height} · {settings.fps} fps · {settings.audio.bitrate} kbps audio ·{' '}
          <b>about {formatBytes(estimate)}</b>
        </p>

        {running && (
          <div className="space-y-2" role="status">
            <div className="flex justify-between text-sm">
              <span className="flex items-center gap-2 font-medium">
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                {stageText[running.stage]}
                {(running.stage === 'video' || running.stage === 'masks') &&
                  ` ${running.frame}/${running.frames}`}
              </span>
              <span className="font-mono text-zinc-500 tabular-nums">
                {remaining !== null
                  ? `${formatDuration(remaining)} left · ${running.fps.toFixed(0)} fps`
                  : ''}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-zinc-900/10 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 to-purple-600 transition-[width]"
                style={{ width: `${Math.round(ratio * 100)}%` }}
              />
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Keep this tab open and visible: the browser slows down background tabs.
            </p>
          </div>
        )}
        {result && !running && (
          <p
            className="flex items-center gap-2 rounded-xl bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-300"
            role="status"
          >
            <CircleCheck className="size-4" aria-hidden="true" />
            Saved {result.name} ({formatBytes(result.size)})
          </p>
        )}
        {error && !running && (
          <p
            className="rounded-xl bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-300"
            role="alert"
          >
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
