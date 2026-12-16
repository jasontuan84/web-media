import type { LucideIcon } from 'lucide-react'
import { Download, LoaderCircle, Pause, Play } from 'lucide-react'
import type { ReactNode } from 'react'
import { Waveform } from '@/components/media/Waveform'
import { AddToEditorButton } from '@/components/tool/AddToEditorButton'
import { cn } from '@/lib/cn'
import { player, usePlayerState } from '@/lib/player'

interface Props {
  playerId: string
  title: string
  subtitle: ReactNode
  icon: LucideIcon
  /** Tailwind gradient stops for the play button. */
  gradient: string
  url: string
  peaks: Float32Array | null | undefined
  duration: number
  onDownload?: () => void
  downloading?: boolean
  downloadLabel?: string
  /** Name of the track when opened in the editor; shows the button. */
  editorName?: string
}

/** A playable track: play button, title, waveform you can click to seek, optional download. */
export function TrackRow({
  playerId,
  title,
  subtitle,
  icon: Icon,
  gradient,
  url,
  peaks,
  duration,
  onDownload,
  downloading,
  downloadLabel,
  editorName,
}: Props) {
  const state = usePlayerState()
  const active = state.id === playerId
  const playing = active && state.playing
  return (
    <div
      className={cn(
        'glass rounded-2xl p-3 transition-shadow sm:p-4',
        playing && 'shadow-lg shadow-purple-500/25',
      )}
    >
      <div className="flex items-center gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => player.toggle(playerId, url)}
          className={cn(
            'relative grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br text-white shadow-lg transition-transform hover:scale-105 active:scale-95',
            gradient,
          )}
        >
          {playing && (
            <span
              className="absolute inset-0 animate-ping rounded-full bg-purple-500/30"
              aria-hidden="true"
            />
          )}
          {playing ? (
            <Pause className="relative size-5 fill-current" aria-hidden="true" />
          ) : (
            <Play className="relative size-5 translate-x-0.5 fill-current" aria-hidden="true" />
          )}
          <span className="sr-only">
            {playing ? 'Pause' : 'Play'} {title}
          </span>
        </button>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 truncate font-semibold" title={title}>
            <Icon className="size-4 shrink-0 text-purple-500" aria-hidden="true" />
            <span className="truncate">{title}</span>
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-zinc-500 dark:text-zinc-400">
            {subtitle}
          </div>
        </div>
        {editorName && (
          <AddToEditorButton
            className="size-11"
            items={async () => [{ blob: await (await fetch(url)).blob(), name: editorName }]}
          />
        )}
        {onDownload && (
          <button
            type="button"
            onClick={onDownload}
            disabled={downloading}
            title={downloadLabel}
            className="btn-glow grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-70"
          >
            {downloading ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="size-4" aria-hidden="true" />
            )}
            <span className="sr-only">{downloadLabel}</span>
          </button>
        )}
      </div>
      <div className="mt-3 sm:pl-16">
        <Waveform
          peaks={peaks}
          duration={duration}
          active={active}
          playing={playing}
          label={title}
          onSeek={(ratio) => player.seek(playerId, url, ratio, duration)}
        />
      </div>
    </div>
  )
}
