import { Cpu, ShieldCheck, Sparkles, Zap } from 'lucide-react'
import { DropZone } from './DropZone'

const highlights = [
  { icon: ShieldCheck, title: 'Private by design', text: 'Files never leave your device.' },
  { icon: Zap, title: 'No upload wait', text: 'Start the moment you drop a file.' },
  { icon: Cpu, title: 'WebAssembly power', text: 'Pro-grade tools in the browser.' },
]

export function Hero() {
  return (
    <section className="relative">
      <div className="mx-auto max-w-3xl px-4 pt-20 pb-16 text-center sm:px-6 sm:pt-28">
        <p className="glass animate-fade-up mb-6 inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200">
          <Sparkles className="size-3.5 text-purple-500" aria-hidden="true" />
          Free creator tools · 100% in your browser
        </p>
        <h1 className="animate-fade-up text-5xl font-bold tracking-tight text-balance [animation-delay:60ms] sm:text-7xl">
          Make your media <span className="text-gradient">shine</span>
        </h1>
        <p className="animate-fade-up mx-auto mt-6 max-w-xl text-lg text-pretty text-zinc-600 [animation-delay:120ms] dark:text-zinc-300">
          Convert, split and extract audio, video and images right on your device. Fast, free and
          private, with nothing to install.
        </p>

        <div className="animate-fade-up mx-auto mt-10 max-w-xl [animation-delay:180ms]">
          <DropZone />
        </div>

        <ul className="animate-fade-up mx-auto mt-12 grid max-w-2xl gap-4 text-left [animation-delay:240ms] sm:grid-cols-3">
          {highlights.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-purple-500/10 text-purple-600 ring-1 ring-purple-500/20 dark:text-purple-300">
                <Icon className="size-4.5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold">{title}</p>
                <p className="text-sm text-zinc-500 dark:text-zinc-400">{text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
