import { Monitor, Moon, Sun } from 'lucide-react'
import { type Theme, useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/cn'

const options: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'dark', label: 'Dark', icon: Moon },
]

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()

  return (
    <fieldset className="flex items-center gap-0.5 rounded-full border border-zinc-200 bg-zinc-100/60 p-0.5 dark:border-zinc-800 dark:bg-zinc-900/60">
      <legend className="sr-only">Color theme</legend>
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => setTheme(value)}
          aria-pressed={theme === value}
          title={label}
          className={cn(
            'grid size-7 place-items-center rounded-full text-zinc-500 transition-colors hover:text-zinc-900 dark:hover:text-zinc-100',
            theme === value &&
              'bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100',
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          <span className="sr-only">{label}</span>
        </button>
      ))}
    </fieldset>
  )
}
