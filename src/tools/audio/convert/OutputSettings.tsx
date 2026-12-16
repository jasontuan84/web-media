import { ChevronDown, Info } from 'lucide-react'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import {
  type AacBitrate,
  type AudioFormat,
  type Channels,
  type ConvertOptions,
  type FlacDepth,
  formatOrder,
  formats,
  type Mp3Bitrate,
  type SampleRate,
  type WavDepth,
} from './formats'

interface Props {
  options: ConvertOptions
  onChange: (options: ConvertOptions) => void
  disabled?: boolean
  /** Shown when a lossy source is going to a lossless format. */
  losslessWarning?: boolean
}

const formatOptions: SegmentOption<AudioFormat>[] = formatOrder.map((id) => ({
  value: id,
  label: formats[id].label,
  hint: formats[id].hint,
}))

const mp3Quality: SegmentOption<Mp3Bitrate>[] = [
  { value: 128, label: 'Small', hint: '128 kbps' },
  { value: 192, label: 'Standard', hint: '192 kbps' },
  { value: 256, label: 'High', hint: '256 kbps' },
  { value: 320, label: 'Best', hint: '320 kbps' },
]

/** AAC tiers plus ALAC, presented as one quality scale. */
type M4aQuality = AacBitrate | 'alac'
const m4aQuality: SegmentOption<M4aQuality>[] = [
  { value: 128, label: 'Small', hint: '128 kbps' },
  { value: 192, label: 'Standard', hint: '192 kbps' },
  { value: 256, label: 'High', hint: '256 kbps' },
  { value: 'alac', label: 'Lossless', hint: 'ALAC' },
]

const wavDepths: SegmentOption<WavDepth>[] = [
  { value: 's16', label: '16-bit', hint: 'CD quality' },
  { value: 's24', label: '24-bit', hint: 'Studio' },
  { value: 'f32', label: '32-bit', hint: 'Float' },
]

const flacDepths: SegmentOption<FlacDepth>[] = [
  { value: 's16', label: '16-bit', hint: 'CD quality' },
  { value: 's24', label: '24-bit', hint: 'Hi-res' },
]

const sampleRates: SegmentOption<`${SampleRate}`>[] = [
  { value: 'original', label: 'Original' },
  { value: '44100', label: '44.1 kHz' },
  { value: '48000', label: '48 kHz' },
]

const channelOptions: SegmentOption<Channels>[] = [
  { value: 'original', label: 'Original' },
  { value: 'stereo', label: 'Stereo' },
  { value: 'mono', label: 'Mono' },
]

const qualityNotes: Record<AudioFormat, string> = {
  mp3: 'Standard 192 kbps sounds transparent to most listeners.',
  m4a: 'High 256 kbps AAC is the Apple Music standard.',
  wav: 'Uncompressed: about 10 MB per minute at 16-bit stereo.',
  flac: 'Same sound as WAV at roughly half the size.',
}

export function OutputSettings({ options, onChange, disabled, losslessWarning }: Props) {
  const set = (changes: Partial<ConvertOptions>) => onChange({ ...options, ...changes })
  const m4aValue: M4aQuality = options.m4aCodec === 'alac' ? 'alac' : options.aacBitrate

  return (
    <div className="space-y-6">
      <Segmented
        label="Convert to"
        size="card"
        columns={2}
        value={options.format}
        options={formatOptions}
        onChange={(format) => set({ format })}
        disabled={disabled}
      />

      <div className="space-y-2">
        {options.format === 'mp3' && (
          <Segmented
            label="Quality"
            value={options.mp3Bitrate}
            options={mp3Quality}
            onChange={(mp3Bitrate) => set({ mp3Bitrate })}
            disabled={disabled}
          />
        )}
        {options.format === 'm4a' && (
          <Segmented
            label="Quality"
            value={m4aValue}
            options={m4aQuality}
            onChange={(value) =>
              set(value === 'alac' ? { m4aCodec: 'alac' } : { m4aCodec: 'aac', aacBitrate: value })
            }
            disabled={disabled}
          />
        )}
        {options.format === 'wav' && (
          <Segmented
            label="Bit depth"
            columns={3}
            value={options.wavDepth}
            options={wavDepths}
            onChange={(wavDepth) => set({ wavDepth })}
            disabled={disabled}
          />
        )}
        {options.format === 'flac' && (
          <Segmented
            label="Bit depth"
            columns={2}
            value={options.flacDepth}
            options={flacDepths}
            onChange={(flacDepth) => set({ flacDepth })}
            disabled={disabled}
          />
        )}
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{qualityNotes[options.format]}</p>
      </div>

      {losslessWarning && (
        <p className="flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
          <Info className="mt-px size-4 shrink-0" aria-hidden="true" />
          Some files are MP3 or M4A. Converting them to a lossless format makes them bigger, but
          cannot bring back quality that was already removed.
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
            label="Sample rate"
            columns={3}
            value={String(options.sampleRate) as `${SampleRate}`}
            options={sampleRates}
            onChange={(value) =>
              set({
                sampleRate: value === 'original' ? 'original' : (Number(value) as 44100 | 48000),
              })
            }
            disabled={disabled}
          />
          <Segmented
            label="Channels"
            columns={3}
            value={options.channels}
            options={channelOptions}
            onChange={(channels) => set({ channels })}
            disabled={disabled}
          />
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            44.1 kHz is the music standard, 48 kHz the video standard. Keep “Original” unless a
            device or app asks for something specific.
          </p>
        </div>
      </details>
    </div>
  )
}
