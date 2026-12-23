import { MicVocal, Play, Scissors, SkipBack, SkipForward } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Chip, Wave } from './shared'

const tracks = [
  {
    name: 'Vocals',
    dot: 'bg-pink-400',
    clips: [
      { from: 5, to: 56, color: 'from-pink-500 to-fuchsia-500', seed: 1 },
      { from: 60, to: 96, color: 'from-pink-500 to-fuchsia-500', seed: 2 },
    ],
  },
  {
    name: 'Music',
    dot: 'bg-violet-400',
    clips: [{ from: 2, to: 98, color: 'from-violet-500 to-purple-500', seed: 3 }],
  },
  {
    name: 'Intro',
    dot: 'bg-indigo-400',
    clips: [{ from: 2, to: 34, color: 'from-indigo-500 to-violet-500', seed: 4 }],
  },
]

/** A song split into vocals and music, then arranged on a multitrack timeline. */
export function AudioVisual() {
  return (
    <>
      <div className="glass absolute top-[6px] left-[24px] flex h-[96px] w-[552px] items-center gap-4 rounded-3xl px-5">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-lg shadow-purple-500/40">
          <Play className="size-5 translate-x-0.5 fill-current" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">summer-night.mp3</p>
            <div className="flex gap-1.5 text-[11px] font-semibold">
              <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-violet-700 dark:text-violet-200">
                Key · A minor
              </span>
              <span className="rounded-full bg-pink-500/15 px-2 py-0.5 text-pink-700 dark:text-pink-200">
                Range · A3 to E5
              </span>
            </div>
          </div>
          <Wave
            count={72}
            live
            className="mt-2 h-9"
            barClassName="bg-gradient-to-t from-violet-500 to-fuchsia-400"
          />
        </div>
      </div>

      {/* The song parts into two stems. */}
      <svg
        viewBox="0 0 600 56"
        className="absolute top-[102px] left-0 h-[56px] w-[600px]"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M300 0v14c0 14-150 10-150 28v14M300 0v14c0 14 150 10 150 28v14"
          className="animate-wire stroke-purple-400"
          strokeWidth="2"
          strokeDasharray="6 6"
          strokeLinecap="round"
        />
      </svg>
      <Chip className="absolute top-[112px] left-[232px] z-10">
        <MicVocal className="size-3.5 text-purple-500" />
        Vocal Isolator
      </Chip>

      <div className="glass absolute top-[158px] left-0 h-[318px] w-[600px] overflow-hidden rounded-3xl">
        <div className="flex h-12 items-center gap-3 border-b border-zinc-900/5 px-4 dark:border-white/10">
          <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-300">
            <SkipBack className="size-4" />
            <span className="grid size-7 place-items-center rounded-full bg-gradient-to-br from-violet-500 to-purple-600 text-white">
              <Play className="size-3 translate-x-px fill-current" />
            </span>
            <SkipForward className="size-4" />
          </div>
          <span className="font-mono text-sm font-semibold text-zinc-800 tabular-nums dark:text-zinc-100">
            00:42.18
          </span>
          <div className="ml-auto flex gap-1.5 text-[11px] font-bold tracking-wide">
            {['MP3', 'M4A', 'WAV', 'FLAC'].map((format, i) => (
              <span
                key={format}
                className={cn(
                  'rounded-md px-2 py-1',
                  i === 3
                    ? 'bg-gradient-to-r from-violet-500 to-purple-500 text-white'
                    : 'bg-purple-500/10 text-purple-700 dark:text-purple-200',
                )}
              >
                {format}
              </span>
            ))}
          </div>
        </div>

        <div className="relative">
          {tracks.map((track) => (
            <div
              key={track.name}
              className="flex h-[88px] border-b border-zinc-900/5 last:border-b-0 dark:border-white/10"
            >
              <div className="flex w-[104px] shrink-0 flex-col justify-center gap-2 border-r border-zinc-900/5 px-4 dark:border-white/10">
                <span className="flex items-center gap-2 text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                  <span className={cn('size-2 rounded-full', track.dot)} />
                  {track.name}
                </span>
                <span className="flex gap-1 text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                  <span className="grid size-5 place-items-center rounded bg-zinc-900/5 dark:bg-white/10">
                    M
                  </span>
                  <span className="grid size-5 place-items-center rounded bg-zinc-900/5 dark:bg-white/10">
                    S
                  </span>
                </span>
              </div>
              <div className="relative flex-1">
                {track.clips.map((clip) => (
                  <div
                    key={clip.from}
                    className={cn(
                      'absolute inset-y-3 overflow-hidden rounded-xl bg-gradient-to-r px-2 shadow-md',
                      clip.color,
                    )}
                    style={{ left: `${clip.from}%`, right: `${100 - clip.to}%` }}
                  >
                    <Wave
                      count={Math.round((clip.to - clip.from) * 0.8)}
                      seed={clip.seed}
                      className="h-full py-2"
                      barClassName="bg-white/80"
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
          {/* Playhead over the lanes. */}
          <div className="pointer-events-none absolute inset-y-0 right-0 left-[104px]">
            <span className="animate-playhead absolute inset-y-0 w-0.5 bg-white shadow-[0_0_10px_2px_rgb(192_132_252/0.9)]" />
          </div>
        </div>
      </div>

      <span className="animate-bob absolute top-[196px] left-[366px] z-10 grid size-9 place-items-center rounded-full bg-white text-purple-600 shadow-lg ring-2 ring-purple-500">
        <Scissors className="size-4" />
      </span>
    </>
  )
}
