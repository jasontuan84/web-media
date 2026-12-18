import { ChevronDown, Info } from 'lucide-react'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import {
  type AudioMode,
  type ConvertOptions,
  formatOrder,
  formats,
  type Mode,
  type MovCodec,
  type Quality,
  type Resolution,
  type VideoFormat,
} from './formats'

interface Props {
  options: ConvertOptions
  onChange: (options: ConvertOptions) => void
  disabled?: boolean
  /** How many files will only be repackaged with these options. */
  remuxCount: number
}

const formatOptions: SegmentOption<VideoFormat>[] = formatOrder.map((id) => ({
  value: id,
  label: formats[id].label,
  hint: formats[id].hint,
}))

const qualityOptions: SegmentOption<Quality>[] = [
  { value: 'small', label: 'Small', hint: 'Smaller file' },
  { value: 'standard', label: 'Standard', hint: 'Balanced' },
  { value: 'high', label: 'High', hint: 'Near original' },
]

const movCodecs: SegmentOption<MovCodec>[] = [
  { value: 'h264', label: 'H.264', hint: 'Small, plays anywhere' },
  { value: 'prores', label: 'ProRes 422', hint: 'For editing, large' },
]

const modeOptions: SegmentOption<Mode>[] = [
  { value: 'auto', label: 'Fast', hint: 'Copy when possible' },
  { value: 'encode', label: 'Re-encode', hint: 'Always' },
]

const resolutions: SegmentOption<`${Resolution}`>[] = [
  { value: 'original', label: 'Original' },
  { value: '1080', label: '1080p' },
  { value: '720', label: '720p' },
  { value: '480', label: '480p' },
]

const audioOptions: SegmentOption<AudioMode>[] = [
  { value: 'keep', label: 'Keep' },
  { value: 'remove', label: 'Remove' },
]

const codecNotes: Record<VideoFormat, string> = {
  mp4: 'H.264 video and AAC audio: plays on every phone, browser and TV.',
  mov: 'H.264 and AAC, or ProRes 422 with uncompressed audio for Final Cut and Premiere.',
  mkv: 'H.264 and AAC when re-encoding. MKV also keeps VP9, AV1 or Opus as they are.',
  webm: 'VP8 video and Opus audio. WebM files already in VP9 or AV1 keep their video as it is.',
  avi: 'XviD (MPEG-4) video and MP3 audio, for older players and TVs.',
  wmv: 'WMV 8 video and WMA audio, for Windows Media Player and old PowerPoint.',
}

export function OutputSettings({ options, onChange, disabled, remuxCount }: Props) {
  const set = (changes: Partial<ConvertOptions>) => onChange({ ...options, ...changes })
  const prores = options.format === 'mov' && options.movCodec === 'prores'

  return (
    <div className="space-y-6">
      <Segmented
        label="Convert to"
        size="card"
        columns={3}
        value={options.format}
        options={formatOptions}
        onChange={(format) => set({ format })}
        disabled={disabled}
      />

      <div className="space-y-2">
        {options.format === 'mov' && (
          <Segmented
            label="Codec"
            size="card"
            columns={2}
            value={options.movCodec}
            options={movCodecs}
            onChange={(movCodec) => set({ movCodec })}
            disabled={disabled}
          />
        )}
        {!prores && (
          <Segmented
            label="Quality"
            columns={3}
            value={options.quality}
            options={qualityOptions}
            onChange={(quality) => set({ quality })}
            disabled={disabled}
          />
        )}
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{codecNotes[options.format]}</p>
      </div>

      {remuxCount > 0 && (
        <p className="flex gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs leading-relaxed text-emerald-800 dark:text-emerald-200">
          <Info className="mt-px size-4 shrink-0" aria-hidden="true" />
          {remuxCount === 1 ? 'One file already uses' : `${remuxCount} files already use`} codecs{' '}
          {formats[options.format].label} takes. They are repackaged in seconds, with no quality
          loss, and the quality setting does not apply to them.
        </p>
      )}

      <details className="group rounded-xl border border-zinc-200/80 bg-white/40 dark:border-white/10 dark:bg-white/[0.02]">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
          Advanced
          <ChevronDown
            className="size-4 text-zinc-400 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="space-y-5 px-4 pt-1 pb-4">
          <Segmented
            label="Mode"
            columns={2}
            value={options.mode}
            options={modeOptions}
            onChange={(mode) => set({ mode })}
            disabled={disabled}
          />
          <Segmented
            label="Resolution"
            columns={4}
            value={String(options.resolution) as `${Resolution}`}
            options={resolutions}
            onChange={(value) =>
              set({
                resolution: value === 'original' ? 'original' : (Number(value) as 1080 | 720 | 480),
              })
            }
            disabled={disabled}
          />
          <Segmented
            label="Audio"
            columns={2}
            value={options.audio}
            options={audioOptions}
            onChange={(audio) => set({ audio })}
            disabled={disabled}
          />
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Resolution limits the short side and never upscales: a vertical 1080×1920 video at 720p
            becomes 720×1280. Changing it re-encodes the video.
          </p>
        </div>
      </details>
    </div>
  )
}
