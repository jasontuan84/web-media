import { Cloud, Cpu, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { AiProvider } from '@/ai/providers'
import { InfoPopover } from '@/components/ui/InfoPopover'

/**
 * One line under a tool's run button saying where the run goes. What is sent
 * and how it is billed, the tool's own words, open from it. On the local
 * service the words are the same for every tool: nothing is sent anywhere.
 */
export function RunsOn({ provider, children }: { provider: AiProvider; children: ReactNode }) {
  const local = !!provider.local
  const Icon = local ? Cpu : Cloud
  return (
    <p className="mt-3 flex items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
      <span className="inline-flex min-w-0 items-center gap-1.5">
        <Icon className="size-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">
          {local ? 'Runs on this computer, free' : `Runs on ${provider.name}, with your key`}
        </span>
      </span>
      <InfoPopover
        label="What is sent and how it is billed"
        title={local ? 'Runs on this computer' : `Runs on ${provider.name}`}
        trigger={
          <>
            <Info className="size-3.5" aria-hidden="true" />
            What is sent
          </>
        }
        className="shrink-0 font-medium underline decoration-dotted underline-offset-2"
      >
        {local ? (
          <>
            <p>
              The image is made by the model your local service runs on this computer: the prompt
              and the images go to it and nowhere else, and nothing is billed. One image is made at
              a time, and the first one after a pause also loads the model.
            </p>
            <p>
              The local model cannot read a photo into words, and a local run does not send the
              photo to a cloud service to have it read: a step that does (reading a pose, an
              expression or an outfit) is skipped. The one exception is cutting a person out, in
              Photo Remix: only fal.ai offers it, so that step sends the photo to fal.ai and needs
              fal.ai connected.
            </p>
          </>
        ) : (
          <p>{children}</p>
        )}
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
