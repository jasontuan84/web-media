import { CircleAlert, Download, LoaderCircle, Pause, Play, VolumeX } from 'lucide-react'
import { Waveform } from '@/components/media/Waveform'
import { AddToEditorButton } from '@/components/tool/AddToEditorButton'
import { Button } from '@/components/ui/Button'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import { formatBytes, formatDuration } from '@/lib/format'
import { player, usePlayerState } from '@/lib/player'
import { formatOrder, formats } from '../../audio/convert/formats'
import {
  AUDIO_PLAYER_ID,
  type AudioStatus,
  type AudioTarget,
  type AudioTrack,
} from './useAudioTrack'
import type { VideoSource } from './useVideoSource'

interface Props {
  source: VideoSource | null
  status: AudioStatus
  progress: number
  track: AudioTrack | null
  target: AudioTarget
  onTarget: (target: AudioTarget) => void
  onSave: () => void
  saving: boolean
  fileName: string
}

/** Rough size of the saved file, to show next to the format choice. */
function estimate(track: AudioTrack, target: AudioTarget, duration: number, channels?: string) {
  if (target === 'source' || target === track.format) return track.blob.size
  const ch = channels === 'mono' ? 1 : 2
  if (target === 'mp3') return (320_000 / 8) * duration
  if (target === 'm4a') return (256_000 / 8) * duration
  if (target === 'wav') return duration * 48_000 * ch * 2
  return duration * 48_000 * ch * 2 * 0.55
}

export function AudioCard({
  source,
  status,
  progress,
  track,
  target,
  onTarget,
  onSave,
  saving,
  fileName,
}: Props) {
  const audio = source?.probe.audio
  const playerState = usePlayerState()
  const active = playerState.id === AUDIO_PLAYER_ID
  const playing = active && playerState.playing
  const info = audio
    ? [
        audio.codec.toUpperCase(),
        audio.sampleRate ? `${audio.sampleRate / 1000} kHz` : null,
        audio.channels ? audio.channels[0].toUpperCase() + audio.channels.slice(1) : null,
        source ? formatDuration(source.duration) : null,
      ].filter(Boolean)
    : []

  const options: SegmentOption<AudioTarget>[] = track
    ? [
        {
          value: 'source',
          label: 'Original',
          hint: track.copied
            ? `${formats[track.format].label}, no re-encode`
            : formats[track.format].label,
        },
        ...formatOrder
          .filter((f) => f !== track.format)
          .map((f) => ({
            value: f as AudioTarget,
            label: formats[f].label,
            hint: formats[f].hint,
          })),
      ]
    : []

  return (
    <section aria-label="Audio" className="glass flex flex-col gap-4 rounded-3xl p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <h2 className="text-base font-semibold">Audio</h2>
        <span className="text-sm text-zinc-500 dark:text-zinc-400">{info.join(' · ')}</span>
      </div>

      {status === 'none' && (
        <p className="flex items-center gap-3 rounded-2xl bg-zinc-900/5 p-4 text-sm text-zinc-600 dark:bg-white/[0.04] dark:text-zinc-300">
          <VolumeX className="size-5 shrink-0 text-zinc-400" aria-hidden="true" />
          This video has no audio track.
        </p>
      )}

      {status === 'error' && (
        <p
          role="alert"
          className="flex items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
        >
          <CircleAlert className="size-5 shrink-0" aria-hidden="true" />
          Could not extract the audio from this video.
        </p>
      )}

      {(status === 'idle' || status === 'extracting') && audio !== undefined && (
        <div className="flex items-center gap-3" role="status">
          <span className="grid size-12 shrink-0 place-items-center rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-300">
            <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-sm font-medium">Extracting audio…</p>
            <div className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-500 transition-[width]"
                style={{ width: `${Math.max(progress, 0.04) * 100}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {status === 'ready' && track && source && (
        <>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => player.toggle(AUDIO_PLAYER_ID, track.url)}
              className="btn-glow grid size-12 shrink-0 place-items-center rounded-full"
            >
              {playing ? (
                <Pause className="size-5 fill-current" aria-hidden="true" />
              ) : (
                <Play className="size-5 translate-x-0.5 fill-current" aria-hidden="true" />
              )}
              <span className="sr-only">{playing ? 'Pause' : 'Play'} audio</span>
            </button>
            <div className="min-w-0 flex-1">
              <Waveform
                peaks={track.peaks}
                duration={source.duration}
                active={active}
                playing={playing}
                label="Audio"
                onSeek={(ratio) => player.seek(AUDIO_PLAYER_ID, track.url, ratio, source.duration)}
              />
            </div>
          </div>
          <Segmented
            label="Save as"
            size="card"
            value={target}
            options={options}
            onChange={onTarget}
            columns={2}
          />
          <div className="flex gap-2">
            <Button variant="primary" className="h-11 flex-1" onClick={onSave} disabled={saving}>
              {saving ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              Save audio · {formatBytes(estimate(track, target, source.duration, audio?.channels))}
            </Button>
            <AddToEditorButton
              className="size-11"
              items={async () => [{ blob: track.blob, name: fileName }]}
            />
          </div>
          <p
            className="truncate font-mono text-xs text-zinc-500 dark:text-zinc-400"
            title={fileName}
          >
            {fileName}
          </p>
        </>
      )}
    </section>
  )
}
