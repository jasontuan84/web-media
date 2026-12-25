import { LockKeyhole, ShieldCheck, Sparkles } from 'lucide-react'
import { Link } from 'react-router'
import type { ToolDefinition } from '@/tools/types'

/** Shown instead of an AI tool until an AI service is connected in Settings. */
export function AiGate({ tool }: { tool: ToolDefinition }) {
  return (
    <div className="glass mx-auto flex max-w-xl flex-col items-center rounded-3xl px-6 py-12 text-center">
      <span className="relative grid size-16 place-items-center rounded-2xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 text-white shadow-xl shadow-purple-500/30">
        <Sparkles className="size-7" aria-hidden="true" />
        <span className="absolute -right-2 -bottom-2 grid size-7 place-items-center rounded-full bg-white text-zinc-700 shadow ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-200 dark:ring-white/10">
          <LockKeyhole className="size-3.5" aria-hidden="true" />
        </span>
      </span>
      <h2 className="mt-6 text-xl font-semibold tracking-tight">
        Connect an AI service to use {tool.name}
      </h2>
      <p className="mt-2 text-zinc-600 dark:text-zinc-300">
        This tool runs in the cloud on fal.ai, OpenRouter or Google Gemini with your own API key,
        billed to your account there, or on a model on this computer through the local service. Set
        one up once in Settings; it takes a minute.
      </p>
      <Link
        to="/settings#ai"
        className="btn-glow mt-6 inline-flex h-11 items-center gap-2 rounded-xl px-5 text-sm font-semibold"
      >
        <Sparkles className="size-4" aria-hidden="true" />
        Connect in Settings
      </Link>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
        <ShieldCheck className="size-3.5 text-emerald-500" aria-hidden="true" />
        The key is stored only in this browser.
      </p>
    </div>
  )
}
