import { ContactRound, ImageIcon, Sparkles, Type, WandSparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Chip, Scene } from './shared'

function Node({
  title,
  icon,
  className,
  children,
}: {
  title: string
  icon: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('glass absolute rounded-2xl', className)}>
      <div className="flex items-center gap-2 border-b border-zinc-900/5 px-3 py-2 text-[11px] font-bold tracking-wide text-zinc-600 uppercase dark:border-white/10 dark:text-zinc-300">
        {icon}
        {title}
      </div>
      <div className="p-3">{children}</div>
    </div>
  )
}

/** A dot where a wire meets a node. */
function Port({ className }: { className: string }) {
  return (
    <span
      className={cn(
        'dark:bg-night-900 absolute z-10 size-3 rounded-full bg-white ring-2 ring-fuchsia-500',
        className,
      )}
    />
  )
}

/** Image Workflow in small: a prompt and a character wired into a generator, and its picture. */
export function AiVisual() {
  return (
    <>
      {/* Canvas dots. */}
      <div className="absolute -inset-6 bg-[size:22px_22px] bg-[radial-gradient(circle,rgb(168_85_247/0.35)_1.2px,transparent_1.2px)] [mask-image:radial-gradient(closest-side,black_55%,transparent)]" />

      <svg
        viewBox="0 0 600 500"
        className="absolute inset-0 size-full"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="ai-wire" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#8b5cf6" />
            <stop offset="0.5" stopColor="#ec4899" />
            <stop offset="1" stopColor="#f59e0b" />
          </linearGradient>
        </defs>
        {[
          'M200 110c30 0 20 96 50 96',
          'M200 330c30 0 20 -84 50 -84',
          'M390 226c20 0 16 -16 36 -16',
        ].map((d) => (
          <g key={d}>
            <path d={d} stroke="url(#ai-wire)" strokeWidth="2.5" opacity="0.35" />
            <path
              d={d}
              stroke="url(#ai-wire)"
              strokeWidth="2.5"
              strokeDasharray="6 6"
              strokeLinecap="round"
              className="animate-wire"
            />
          </g>
        ))}
      </svg>

      <Node
        title="Prompt"
        icon={<Type className="size-3.5 text-violet-500" />}
        className="top-[40px] left-0 w-[200px]"
      >
        <p className="text-[13px] leading-snug text-zinc-700 dark:text-zinc-200">
          A lighthouse above the sea at golden hour, soft film grain
          <span className="animate-caret ml-0.5 inline-block h-3.5 w-0.5 translate-y-0.5 bg-fuchsia-500" />
        </p>
      </Node>
      <Port className="top-[104px] left-[194px]" />

      <Node
        title="Character"
        icon={<ContactRound className="size-3.5 text-pink-500" />}
        className="top-[278px] left-0 w-[200px]"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-end overflow-hidden rounded-full bg-gradient-to-br from-pink-400 to-violet-500">
            <svg viewBox="0 0 44 44" className="size-11 fill-white/85" aria-hidden="true">
              <circle cx="22" cy="17" r="8" />
              <path d="M6 44c0-10 7-16 16-16s16 6 16 16Z" />
            </svg>
          </span>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-zinc-900 dark:text-white">Jason Tuấn</p>
            <p className="text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
              Male · 43 · 175 cm
            </p>
          </div>
        </div>
      </Node>
      <Port className="top-[324px] left-[194px]" />

      <Node
        title="Generate"
        icon={<WandSparkles className="size-3.5 text-fuchsia-500" />}
        className="top-[150px] left-[250px] w-[140px]"
      >
        <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Prompt to Image</p>
        <p className="mt-0.5 text-xs font-semibold text-zinc-800 tabular-nums dark:text-zinc-100">
          1920 × 1080
        </p>
        <span className="mt-2.5 flex h-8 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-violet-500 via-fuchsia-500 to-amber-400 text-xs font-bold text-white shadow-md shadow-fuchsia-500/40">
          <Sparkles className="size-3.5" />
          Generate
        </span>
      </Node>
      <Port className="top-[200px] left-[244px]" />
      <Port className="top-[240px] left-[244px]" />
      <Port className="top-[220px] left-[384px]" />

      <div className="animate-bob absolute top-[70px] left-[426px] h-[280px] w-[174px]">
        <div className="relative size-full overflow-hidden rounded-[22px] shadow-2xl ring-1 shadow-fuchsia-900/50 ring-white/40">
          <Scene tone="dream" />
          <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-black/45 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
            <ImageIcon className="size-3" />
            Result
          </span>
          <Sparkles className="absolute top-12 right-4 size-6 text-white drop-shadow" />
          <Sparkles className="absolute top-24 left-6 size-3.5 text-white/80" />
        </div>
      </div>
      <Port className="top-[204px] left-[420px]" />

      <div className="absolute top-[408px] left-0 flex w-[600px] flex-wrap justify-center gap-2">
        {['Photo Remix', 'Character Create', 'Clone Pose', 'Fashion Extraction'].map((name) => (
          <Chip key={name}>
            <Sparkles className="size-3 text-fuchsia-500" />
            {name}
          </Chip>
        ))}
      </div>
    </>
  )
}
