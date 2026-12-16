import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Square icon button with a tooltip that names its shortcut. */
export function ToolButton({
  label,
  shortcut,
  disabled,
  pressed,
  onClick,
  className,
  children,
}: {
  label: string
  shortcut?: string
  disabled?: boolean
  /** Makes it a toggle button. */
  pressed?: boolean
  onClick: () => void
  className?: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      title={shortcut ? `${label} (${shortcut})` : label}
      className={cn(
        'grid size-10 shrink-0 place-items-center rounded-xl transition disabled:pointer-events-none disabled:opacity-35',
        pressed
          ? 'bg-amber-300/20 text-amber-600 ring-1 ring-amber-400/60 dark:text-amber-300'
          : 'glass text-zinc-700 hover:bg-white/90 hover:text-purple-700 dark:text-zinc-200 dark:hover:bg-white/10 dark:hover:text-purple-200',
        className,
      )}
    >
      {children}
      <span className="sr-only">{label}</span>
    </button>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="mx-0.5 inline-grid min-w-5 place-items-center rounded-md border border-zinc-300 bg-white/70 px-1 font-mono text-[10px] text-zinc-700 dark:border-white/15 dark:bg-white/10 dark:text-zinc-200">
      {children}
    </kbd>
  )
}
