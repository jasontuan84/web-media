import { ArrowRightLeft, Check, Scaling } from 'lucide-react'
import { Chip, Scene } from './shared'

const outputs = [
  { format: 'WebP', size: '612 KB', width: 'w-[38%]', top: 28, left: 352, delay: '-1s' },
  { format: 'AVIF', size: '418 KB', width: 'w-[26%]', top: 146, left: 372, delay: '-3s' },
  { format: 'JPEG', size: '1.1 MB', width: 'w-[62%]', top: 264, left: 352, delay: '-5s' },
]

/** One HEIC photo going in, three lighter formats coming out. */
export function ImageVisual() {
  return (
    <>
      <div className="animate-bob absolute top-[36px] left-[8px] h-[400px] w-[318px]">
        <div className="relative size-full -rotate-3 overflow-hidden rounded-[28px] shadow-2xl ring-1 shadow-indigo-900/40 ring-white/30">
          <Scene tone="day" />
          {/* Crop marks. */}
          <span className="absolute top-5 left-5 size-6 rounded-tl-lg border-t-2 border-l-2 border-white/90" />
          <span className="absolute top-5 right-5 size-6 rounded-tr-lg border-t-2 border-r-2 border-white/90" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent px-8 pt-10 pb-7 text-white">
            <p className="text-sm font-semibold">IMG_2041.HEIC</p>
            <p className="text-xs text-white/75 tabular-nums">4032 × 3024 · 4.8 MB</p>
          </div>
        </div>
      </div>

      <span className="absolute top-[196px] left-[296px] z-10 grid size-[60px] place-items-center rounded-full bg-gradient-to-br from-indigo-500 to-sky-400 text-white shadow-xl ring-4 shadow-indigo-500/50 ring-white/40 dark:ring-white/15">
        <ArrowRightLeft className="size-6" />
      </span>

      {outputs.map(({ format, size, width, top, left, delay }) => (
        <div
          key={format}
          className="animate-bob absolute w-[236px]"
          style={{ top, left, animationDelay: delay }}
        >
          <div className="glass flex items-center gap-3 rounded-2xl p-3">
            <span className="size-[72px] shrink-0 overflow-hidden rounded-xl">
              <Scene tone="day" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between">
                <p className="text-lg leading-none font-bold tracking-tight text-zinc-900 dark:text-white">
                  {format}
                </p>
                <span className="grid size-5 place-items-center rounded-full bg-emerald-500 text-white">
                  <Check className="size-3" strokeWidth={3} />
                </span>
              </div>
              <p className="mt-1.5 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">{size}</p>
              <div className="mt-2 h-1.5 rounded-full bg-indigo-500/15">
                <div
                  className={`h-full rounded-full bg-gradient-to-r from-indigo-500 to-sky-400 ${width}`}
                />
              </div>
            </div>
          </div>
        </div>
      ))}

      <div className="glass absolute top-[392px] left-[196px] z-10 w-[264px] rounded-2xl p-4">
        <div className="flex items-center justify-between text-xs font-semibold text-zinc-700 dark:text-zinc-200">
          <span>Quality</span>
          <span className="tabular-nums">82</span>
        </div>
        <div className="relative mt-2 h-1.5 rounded-full bg-indigo-500/15">
          <div className="h-full w-[82%] rounded-full bg-gradient-to-r from-indigo-500 to-sky-400" />
          <span className="absolute top-1/2 left-[82%] size-4 -translate-1/2 rounded-full bg-white shadow-md ring-2 ring-indigo-500" />
        </div>
        <div className="mt-3 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <Scaling className="size-3.5" />
            Resize
          </span>
          <span className="font-medium text-zinc-700 tabular-nums dark:text-zinc-200">
            1920 × 1440
          </span>
        </div>
      </div>

      <Chip className="absolute top-[8px] left-[250px] rotate-6">PNG</Chip>
      <Chip className="absolute top-[404px] left-[520px] -rotate-6">GIF</Chip>
      <Chip className="absolute top-[452px] left-[40px] -rotate-3">Batch · 24 photos</Chip>
    </>
  )
}
