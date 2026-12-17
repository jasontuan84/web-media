import { FilePlus2, VideoOff } from 'lucide-react'
import { type PointerEvent, type RefObject, useState } from 'react'
import { useDropZone } from '@/components/tool/FileDropArea'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/cn'
import { formatTime } from '../../audio/split/split'

interface Props {
  url: string
  videoRef: RefObject<HTMLVideoElement | null>
  duration: number
  time: number
  frameTimes: number[]
  /** Index in frameTimes of the frame on screen, or -1. */
  current: number
  onTime: (seconds: number) => void
  onPlay: () => void
  fileName: string
  meta: string[]
  onReplace: () => void
  onDropFiles: (files: File[]) => void
}

/** The video player, with a strip under it that marks every extracted frame. */
export function VideoPreview({
  url,
  videoRef,
  duration,
  time,
  frameTimes,
  current,
  onTime,
  onPlay,
  fileName,
  meta,
  onReplace,
  onDropFiles,
}: Props) {
  const [unplayable, setUnplayable] = useState(false)
  const drop = useDropZone(onDropFiles)
  const ratio = (t: number) => (duration > 0 ? Math.min(Math.max(t / duration, 0), 1) : 0)

  const seekStrip = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const t = ((event.clientX - rect.left) / rect.width) * duration
    // Snap to the nearest frame mark, so a click on a tick lands on it.
    let best = t
    let bestDistance = (8 / rect.width) * duration
    for (const ft of frameTimes) {
      const d = Math.abs(ft - t)
      if (d < bestDistance) {
        best = ft
        bestDistance = d
      }
    }
    const video = videoRef.current
    if (video) video.currentTime = Math.min(Math.max(best, 0), duration)
  }

  return (
    <section
      aria-label="Video preview"
      {...drop.props}
      className={cn(
        'glass relative flex min-w-0 flex-col gap-3 rounded-3xl p-3 transition sm:p-4',
        drop.over && 'ring-2 ring-fuchsia-500',
        drop.armed && !drop.over && 'ring-2 ring-purple-400/60',
      )}
    >
      <div className="relative overflow-hidden rounded-2xl bg-black">
        {unplayable ? (
          <div className="flex aspect-video flex-col items-center justify-center gap-2 p-6 text-center text-sm text-zinc-300">
            <VideoOff className="size-8 text-zinc-500" aria-hidden="true" />
            <p className="font-medium">This browser cannot play this video.</p>
            <p className="text-zinc-400">Audio and frames are still extracted below.</p>
          </div>
        ) : (
          // biome-ignore lint/a11y/useMediaCaption: user's own video, no captions to offer
          <video
            ref={videoRef}
            src={url}
            controls
            playsInline
            preload="metadata"
            className="aspect-video w-full bg-black object-contain"
            onTimeUpdate={(e) => onTime(e.currentTarget.currentTime)}
            onSeeked={(e) => onTime(e.currentTarget.currentTime)}
            onPlay={onPlay}
            onError={() => setUnplayable(true)}
          />
        )}
        {drop.over && (
          <div className="absolute inset-0 grid place-items-center bg-fuchsia-950/70 text-lg font-semibold text-white">
            Release to open this video
          </div>
        )}
      </div>

      {frameTimes.length > 0 && duration > 0 && (
        <div className="space-y-1">
          {/* Pointer helper; frames are reachable by keyboard in the grid. */}
          <div
            aria-hidden="true"
            onPointerDown={seekStrip}
            className="relative h-6 cursor-pointer touch-none"
          >
            <div className="absolute inset-x-0 top-2.5 h-1 rounded-full bg-zinc-300/60 dark:bg-white/10" />
            <div
              className="absolute top-2.5 left-0 h-1 rounded-full bg-gradient-to-r from-purple-500 to-fuchsia-500"
              style={{ width: `${ratio(time) * 100}%` }}
            />
            {frameTimes.map((t, i) => (
              <span
                key={t}
                className={cn(
                  'absolute top-1 h-4 w-0.5 -translate-x-1/2 rounded-full',
                  i === current
                    ? 'bg-fuchsia-500 dark:bg-fuchsia-300'
                    : 'bg-zinc-500/50 dark:bg-white/35',
                )}
                style={{ left: `${ratio(t) * 100}%` }}
              />
            ))}
          </div>
          <p className="flex flex-wrap justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-mono tabular-nums">
              <span className="font-semibold text-zinc-800 dark:text-zinc-100">
                {formatTime(time)}
              </span>{' '}
              / {formatTime(duration)}
            </span>
            <span>Marks are extracted frames. Click one to jump there.</span>
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-200/70 pt-3 dark:border-white/5">
        <p className="mr-auto min-w-0 truncate font-semibold" title={fileName}>
          {fileName}
        </p>
        {meta.map((m) => (
          <span
            key={m}
            className="rounded-lg bg-zinc-900/5 px-2 py-1 text-xs text-zinc-600 dark:bg-white/[0.06] dark:text-zinc-300"
          >
            {m}
          </span>
        ))}
        <Button size="sm" variant="ghost" onClick={onReplace}>
          <FilePlus2 className="size-4" aria-hidden="true" />
          Replace video
        </Button>
      </div>
    </section>
  )
}
