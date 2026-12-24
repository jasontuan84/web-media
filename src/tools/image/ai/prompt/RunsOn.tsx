import { Cloud, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { AiProvider } from '@/ai/providers'
import { InfoPopover } from '@/components/ui/InfoPopover'

/**
 * One line under a tool's run button saying where the run goes. What is sent
 * and how it is billed, the tool's own words, open from it.
 */
export function RunsOn({ provider, children }: { provider: AiProvider; children: ReactNode }) {
  return (
    <p className="mt-3 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Cloud className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">Runs on {provider.name}, with your key</span>
      </span>
      <InfoPopover
        label="What is sent and how it is billed"
        title={`Runs on ${provider.name}`}
        trigger={
          <>
            <Info className="size-3.5" aria-hidden="true" />
            What is sent
          </>
        }
        className="shrink-0 font-medium underline decoration-dotted underline-offset-2"
      >
        <p>{children}</p>
        <p>
          <Link
            to="/settings#ai"
            className="font-medium text-purple-600 underline decoration-dotted dark:text-purple-300"
          >
            AI settings
          </Link>
        </p>
      </InfoPopover>
    </p>
  )
}
