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
    <fieldset className="glass flex items-center gap-0.5 rounded-full p-0.5">
      <legend className="sr-only">Color theme</legend>
      {options.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          onClick={() => setTheme(value)}
          aria-pressed={theme === value}
          title={label}
          className={cn(
            'grid size-7 place-items-center rounded-full text-zinc-500 transition-colors hover:text-purple-600 dark:hover:text-purple-200',
            theme === value &&
              'bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-md shadow-purple-500/40',
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          <span className="sr-only">{label}</span>
        </button>
      ))}
    </fieldset>
  )
}
