import { Blend, Play, Scissors, SlidersHorizontal, Type } from 'lucide-react'
import { cn } from '@/lib/cn'
import { Chip, Scene, Wave } from './shared'

const frames = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

function Filmstrip({ count, className }: { count: number; className?: string }) {
  return (
    <div className={cn('flex h-full overflow-hidden rounded-lg ring-1 ring-white/30', className)}>
      {frames.slice(0, count).map((frame) => (
        <span key={frame} className="h-full min-w-0 flex-1 border-r border-black/25 last:border-0">
          <Scene tone="sunset" />
        </span>
      ))}
    </div>
  )
}

/** A player, the same shot framed 9:16, and the editor's timeline below. */
export function VideoVisual() {
  return (
    <>
      <div className="absolute top-[14px] left-0 h-[252px] w-[432px] overflow-hidden rounded-[26px] shadow-2xl ring-1 shadow-fuchsia-900/40 ring-white/30">
        <Scene tone="sunset" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />
        <span className="absolute top-4 left-4 rounded-full bg-black/45 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur">
          Full HD · 1080p
        </span>
        <span className="absolute top-1/2 left-1/2 grid size-16 -translate-1/2 place-items-center rounded-full bg-white/25 text-white ring-1 ring-white/60 backdrop-blur-md">
          <Play className="size-7 translate-x-0.5 fill-current" />
        </span>
        <div className="absolute inset-x-5 bottom-4 flex items-center gap-3 text-[11px] font-medium text-white tabular-nums">
          <span>00:12</span>
          <div className="relative h-1 flex-1 rounded-full bg-white/30">
            <div className="h-full w-[28%] rounded-full bg-gradient-to-r from-fuchsia-400 to-rose-400" />
            <span className="absolute top-1/2 left-[28%] size-3 -translate-1/2 rounded-full bg-white shadow" />
          </div>
          <span>00:45</span>
        </div>
      </div>

      <div className="animate-bob absolute top-0 left-[454px] h-[272px] w-[140px]">
        <div className="relative size-full rotate-3 overflow-hidden rounded-[28px] border-4 border-zinc-900 shadow-2xl shadow-fuchsia-900/40 dark:border-zinc-700">
          <Scene tone="sunset" />
          <span className="absolute top-2 left-1/2 h-1.5 w-10 -translate-x-1/2 rounded-full bg-zinc-900/80" />
          <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/50 px-2.5 py-0.5 text-[11px] font-bold text-white backdrop-blur">
            9:16
          </span>
        </div>
      </div>

      <div className="glass absolute top-[290px] left-0 h-[200px] w-[600px] rounded-3xl p-3">
        <div className="flex h-8 items-center gap-1.5 px-1 text-zinc-500 dark:text-zinc-300">
          {[Scissors, Blend, SlidersHorizontal, Type].map((Icon, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: a fixed row of icons
              key={i}
              className="grid size-7 place-items-center rounded-lg bg-zinc-900/5 dark:bg-white/10"
            >
              <Icon className="size-3.5" />
            </span>
          ))}
          <span className="ml-2 font-mono text-xs font-semibold text-zinc-800 tabular-nums dark:text-zinc-100">
            00:12:08
          </span>
          <span className="ml-auto rounded-lg bg-gradient-to-r from-fuchsia-500 to-rose-500 px-3 py-1.5 text-[11px] font-bold text-white shadow-md shadow-fuchsia-500/40">
            Export MP4
          </span>
        </div>

        <div className="relative mt-2 space-y-1.5">
          {/* Overlays: a filter and a title. */}
          <div className="relative h-7">
            <span className="absolute inset-y-0 left-[18%] flex w-[38%] items-center gap-1.5 rounded-lg bg-amber-400/25 px-2 text-[11px] font-semibold text-amber-800 ring-1 ring-amber-400/50 dark:text-amber-100">
              <SlidersHorizontal className="size-3" />
              Filter · Warm
            </span>
            <span className="absolute inset-y-0 left-[66%] flex w-[26%] items-center gap-1.5 rounded-lg bg-sky-400/25 px-2 text-[11px] font-semibold text-sky-800 ring-1 ring-sky-400/50 dark:text-sky-100">
              <Type className="size-3" />
              Title
            </span>
          </div>
          {/* Two clips joined by a transition. */}
          <div className="relative h-14">
            <Filmstrip count={3} className="absolute inset-y-0 left-[2%] w-[38%]" />
            <Filmstrip count={5} className="absolute inset-y-0 left-[42%] w-[56%]" />
            <span className="absolute top-1/2 left-[41%] z-10 grid size-7 -translate-1/2 rotate-45 place-items-center rounded-md bg-white text-fuchsia-600 shadow-lg ring-2 ring-fuchsia-500">
              <Blend className="size-3.5 -rotate-45" />
            </span>
          </div>
          <div className="relative h-10">
            <div className="absolute inset-y-0 left-[2%] w-[96%] rounded-lg bg-gradient-to-r from-fuchsia-500/80 to-rose-500/80 px-2">
              <Wave count={84} seed={5} className="h-full py-1.5" barClassName="bg-white/80" />
            </div>
          </div>
          <span className="animate-playhead pointer-events-none absolute -inset-y-1 w-0.5 bg-white shadow-[0_0_10px_2px_rgb(244_114_182/0.9)]" />
        </div>
      </div>

      <Chip className="absolute top-[265px] left-[28px] z-10">
        MP4 · MOV · MKV · WebM · AVI · WMV
      </Chip>
    </>
  )
}
