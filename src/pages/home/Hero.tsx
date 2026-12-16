import { Cpu, ShieldCheck, Zap } from 'lucide-react'
import { DropZone } from './DropZone'

const highlights = [
  { icon: ShieldCheck, title: 'Private by design', text: 'Files never leave your device.' },
  { icon: Zap, title: 'No upload wait', text: 'Start the moment you drop a file.' },
  { icon: Cpu, title: 'Powered by WebAssembly', text: 'Native-grade tools in the browser.' },
]

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      {/* Background: faint grid fading out, with two soft color glows. */}
      <div
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[size:48px_48px] bg-[linear-gradient(to_right,rgb(0_0_0/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(0_0_0/0.04)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_75%)] dark:bg-[linear-gradient(to_right,rgb(255_255_255/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.05)_1px,transparent_1px)]"
      />
      <div
        aria-hidden="true"
        className="absolute -top-40 left-1/2 -z-10 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-gradient-to-r from-violet-500/25 via-fuchsia-500/10 to-sky-500/25 blur-3xl dark:from-violet-500/20 dark:to-sky-500/20"
      />

      <div className="mx-auto max-w-3xl px-4 pt-20 pb-16 text-center sm:px-6 sm:pt-28">
        <p className="animate-fade-up mb-5 inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-white/70 px-3 py-1 text-xs text-zinc-600 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400">
          <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          100% in-browser, no sign-up
        </p>
        <h1 className="animate-fade-up text-4xl font-semibold tracking-tight text-balance [animation-delay:60ms] sm:text-6xl">
          Audio and video tools that{' '}
          <span className="bg-gradient-to-r from-violet-600 to-sky-500 bg-clip-text text-transparent dark:from-violet-400 dark:to-sky-400">
            run on your device
          </span>
        </h1>
        <p className="animate-fade-up mx-auto mt-5 max-w-xl text-lg text-pretty text-zinc-600 [animation-delay:120ms] dark:text-zinc-400">
          Convert, split and extract media right in your browser. Fast, free and private, with
          nothing to install.
        </p>

        <div className="animate-fade-up mx-auto mt-10 max-w-xl [animation-delay:180ms]">
          <DropZone />
        </div>

        <ul className="animate-fade-up mx-auto mt-12 grid max-w-2xl gap-6 text-left [animation-delay:240ms] sm:grid-cols-3">
          {highlights.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <Icon className="mt-0.5 size-5 shrink-0 text-zinc-400" aria-hidden="true" />
              <div>
                <p className="text-sm font-medium">{title}</p>
                <p className="text-sm text-zinc-500">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
