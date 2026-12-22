import { CloudCheck, CloudUpload, HardDrive } from 'lucide-react'
import { cn } from '@/lib/cn'
import type { RecordSync } from './engine'

const looks: Record<RecordSync, { icon: typeof CloudCheck; title: string; tone: string }> = {
  synced: {
    icon: CloudCheck,
    title: 'Synced: in your Google Drive as it is here',
    tone: 'text-emerald-500',
  },
  pending: {
    icon: CloudUpload,
    title: 'Changed here: goes to Google Drive at the next sync',
    tone: 'text-amber-500',
  },
  local: {
    icon: HardDrive,
    title: 'Only on this device: not synced yet',
    tone: 'text-zinc-400',
  },
}

/**
 * Where an item stands with sync: a small icon with its meaning in the
 * tooltip. Nothing while sync is off (mark undefined).
 */
export function SyncMark({
  mark,
  className,
  onImage,
}: {
  mark: RecordSync | undefined
  className?: string
  /** Over a picture: a dark round backing keeps it readable. */
  onImage?: boolean
}) {
  if (!mark) return null
  const { icon: Icon, title, tone } = looks[mark]
  return (
    <span
      title={title}
      className={cn(
        'inline-grid shrink-0 place-items-center',
        onImage && 'size-7 rounded-full bg-black/55 backdrop-blur',
        className,
      )}
    >
      <Icon className={cn(onImage ? 'size-4' : 'size-3.5', tone)} aria-hidden="true" />
      <span className="sr-only">{title}</span>
    </span>
  )
}
