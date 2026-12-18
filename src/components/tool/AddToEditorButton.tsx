import { AudioWaveform, LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { cn } from '@/lib/cn'
import { EDITOR_PATH, sendToEditor } from '@/lib/editorInbox'
import { allowLeave } from '@/lib/leaveGuard'

type Item = { blob: Blob; name: string }

/**
 * Sends a result to the audio editor, where it opens as a new track.
 * `items` may be async, e.g. to fetch a blob URL first.
 */
export function AddToEditorButton({
  items,
  disabled,
  className,
}: {
  items: () => Item[] | Promise<Item[]>
  disabled?: boolean
  className?: string
}) {
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const label = disabled
    ? 'Add to editor, available when ready'
    : 'Open in Audio Editor as a new track'

  return (
    <button
      type="button"
      disabled={disabled || busy}
      title={label}
      onClick={async () => {
        setBusy(true)
        try {
          sendToEditor(...(await items()))
          allowLeave()
          navigate(EDITOR_PATH)
        } finally {
          setBusy(false)
        }
      }}
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-full transition',
        disabled
          ? 'cursor-not-allowed border border-zinc-300/70 text-zinc-400 dark:border-white/10 dark:text-zinc-600'
          : 'glass text-purple-700 hover:bg-white/90 hover:text-purple-800 dark:text-purple-200 dark:hover:bg-white/10',
        className,
      )}
    >
      {busy ? (
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      ) : (
        <AudioWaveform className="size-4" aria-hidden="true" />
      )}
      <span className="sr-only">{label}</span>
    </button>
  )
}
