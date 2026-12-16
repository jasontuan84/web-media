import { Download, Square } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Segmented } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { formatBytes } from '@/lib/format'
import {
  type AudioFormat,
  aacBitrates,
  formatOrder,
  formats,
  mp3Bitrates,
} from '../convert/formats'
import { formatTime } from '../split/split'
import { type ExportSettings, type ExportStage, estimateBytes } from './mixdown'

interface Props {
  settings: ExportSettings
  onChange: (patch: Partial<ExportSettings>) => void
  duration: number
  running: ExportStage | null
  progress: number
  lastExport: { name: string; size: number } | null
  onExport: () => void
  onStop: () => void
}

/** Mixdown settings and the Export button. */
export function ExportPanel({
  settings: s,
  onChange,
  duration,
  running,
  progress,
  lastExport,
  onExport,
  onStop,
}: Props) {
  const size = estimateBytes(duration, s)
  const lossless = s.format === 'wav' || s.format === 'flac'

  return (
    <aside className="glass space-y-5 rounded-3xl p-5 sm:p-6 lg:sticky lg:top-24">
      <h2 className="text-xl font-bold tracking-tight">Export mix</h2>

      <label className="block">
        <span className="mb-2 block text-xs font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          File name
        </span>
        <span className="flex items-center rounded-xl border border-zinc-200 bg-white/60 focus-within:border-purple-400 focus-within:ring-4 focus-within:ring-purple-500/20 dark:border-white/10 dark:bg-white/[0.04]">
          <input
            value={s.fileName}
            disabled={!!running}
            onChange={(e) => onChange({ fileName: e.target.value })}
            className="h-10 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
          />
          <span className="pr-3 font-mono text-xs text-zinc-400">
            .{formats[s.format].extension}
          </span>
        </span>
      </label>

      <Segmented<AudioFormat>
        label="Format"
        size="card"
        columns={2}
        value={s.format}
        disabled={!!running}
        options={formatOrder.map((f) => ({
          value: f,
          label: formats[f].label,
          hint: formats[f].hint,
        }))}
        onChange={(format) => onChange({ format })}
      />

      {s.format === 'mp3' && (
        <Segmented
          label="Bitrate (kbps)"
          value={s.mp3Bitrate}
          disabled={!!running}
          options={mp3Bitrates.map((b) => ({ value: b, label: String(b) }))}
          onChange={(mp3Bitrate) => onChange({ mp3Bitrate })}
        />
      )}
      {s.format === 'm4a' && (
        <Segmented
          label="AAC bitrate (kbps)"
          columns={3}
          value={s.aacBitrate}
          disabled={!!running}
          options={aacBitrates.map((b) => ({ value: b, label: String(b) }))}
          onChange={(aacBitrate) => onChange({ aacBitrate })}
        />
      )}
      {lossless && (
        <Segmented
          label="Bit depth"
          columns={2}
          value={s.bitDepth}
          disabled={!!running}
          options={[
            { value: 16, label: '16-bit', hint: 'CD quality' },
            { value: 24, label: '24-bit', hint: 'Studio' },
          ]}
          onChange={(bitDepth) => onChange({ bitDepth })}
        />
      )}

      <div className="grid grid-cols-2 gap-3">
        <Segmented
          label="Sample rate"
          columns={2}
          value={s.sampleRate}
          disabled={!!running}
          options={[
            { value: 44100, label: '44.1k' },
            { value: 48000, label: '48k' },
          ]}
          onChange={(sampleRate) => onChange({ sampleRate })}
        />
        <Segmented
          label="Channels"
          columns={2}
          value={s.channels}
          disabled={!!running}
          options={[
            { value: 'stereo', label: 'Stereo' },
            { value: 'mono', label: 'Mono' },
          ]}
          onChange={(channels) => onChange({ channels })}
        />
      </div>

      <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-zinc-200/80 bg-white/50 p-3 dark:border-white/10 dark:bg-white/[0.03]">
        <input
          type="checkbox"
          checked={s.normalize}
          disabled={!!running}
          onChange={(e) => onChange({ normalize: e.target.checked })}
          className="mt-0.5 size-4 accent-purple-500"
        />
        <span>
          <span className="block text-sm font-medium">Normalize</span>
          <span className="block text-xs text-zinc-500 dark:text-zinc-400">
            Raise or lower the whole mix so its loudest peak is at −1 dB. Prevents clipping.
          </span>
        </span>
      </label>

      <div className="space-y-3 border-t border-zinc-200/70 pt-5 dark:border-white/10">
        <p className="flex justify-between text-sm text-zinc-500 dark:text-zinc-400">
          <span>
            Length{' '}
            <span className="font-mono text-zinc-800 tabular-nums dark:text-zinc-200">
              {formatTime(duration, { ms: false })}
            </span>
          </span>
          {size !== undefined && (
            <span>
              About <span className="text-zinc-800 dark:text-zinc-200">{formatBytes(size)}</span>
            </span>
          )}
        </p>
        {running ? (
          <div className="flex gap-2">
            <div className="relative h-13 flex-1 overflow-hidden rounded-2xl bg-purple-500/15">
              <div
                className={cn(
                  'absolute inset-y-0 left-0 bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-[width]',
                  running === 'rendering' && 'animate-indeterminate w-1/3',
                )}
                style={
                  running === 'encoding' ? { width: `${Math.max(4, progress * 100)}%` } : undefined
                }
              />
              <span className="relative grid h-full place-items-center text-sm font-semibold text-white mix-blend-difference">
                {running === 'rendering'
                  ? 'Mixing tracks…'
                  : `Encoding ${Math.round(progress * 100)}%`}
              </span>
            </div>
            <Button size="lg" className="px-4" onClick={onStop}>
              <Square className="size-4 fill-current" aria-hidden="true" />
              <span className="sr-only">Stop</span>
            </Button>
          </div>
        ) : (
          <Button
            variant="primary"
            size="lg"
            className="w-full"
            disabled={duration <= 0}
            onClick={onExport}
          >
            <Download className="size-5" aria-hidden="true" />
            {duration <= 0 ? 'Add audio to export' : 'Export & download'}
          </Button>
        )}
        {lastExport && !running && (
          <p className="text-center text-xs text-emerald-600 dark:text-emerald-400">
            Saved {lastExport.name} · {formatBytes(lastExport.size)}
          </p>
        )}
      </div>
    </aside>
  )
}
