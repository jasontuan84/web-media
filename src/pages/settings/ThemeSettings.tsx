import { Monitor, Moon, Sun } from 'lucide-react'
import { type Theme, useTheme } from '@/hooks/useTheme'
import { cn } from '@/lib/cn'

const options: { value: Theme; label: string; hint: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', hint: 'Bright and clean', icon: Sun },
  { value: 'dark', label: 'Dark', hint: 'Easy on the eyes', icon: Moon },
  { value: 'system', label: 'System', hint: 'Follows your device', icon: Monitor },
]

/** A tiny drawing of the app in light or dark. */
function Preview({ dark }: { dark: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex h-full w-full flex-col gap-1.5 p-2.5',
        dark ? 'bg-[#120c24]' : 'bg-[#f6f3ff]',
      )}
    >
      <span className="flex items-center gap-1">
        <span className="size-2.5 rounded bg-gradient-to-br from-violet-500 to-fuchsia-500" />
        <span className={cn('h-1.5 w-8 rounded-full', dark ? 'bg-white/20' : 'bg-zinc-300')} />
      </span>
      <span className="grid flex-1 grid-cols-3 gap-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={cn(
              'flex flex-col gap-1 rounded-md p-1',
              dark ? 'bg-white/[0.07]' : 'bg-white shadow-sm',
            )}
          >
            <span className="size-2 rounded-sm bg-gradient-to-br from-indigo-500 to-violet-500" />
            <span className={cn('h-1 w-3/4 rounded-full', dark ? 'bg-white/20' : 'bg-zinc-200')} />
          </span>
        ))}
      </span>
    </span>
  )
}

export function ThemeSettings() {
  const { theme, setTheme } = useTheme()

  return (
    <fieldset className="grid gap-3 sm:grid-cols-3">
      <legend className="sr-only">Colour theme</legend>
      {options.map(({ value, label, hint, icon: Icon }) => {
        const checked = theme === value
        return (
          <label
            key={value}
            className={cn(
              'cursor-pointer overflow-hidden rounded-2xl border transition-all has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
              checked
                ? 'border-glow border-2 shadow-lg shadow-purple-500/20'
                : 'border-zinc-200/80 hover:border-purple-300 dark:border-white/10 dark:hover:border-purple-400/40',
            )}
          >
            <input
              type="radio"
              name="theme"
              value={value}
              checked={checked}
              onChange={() => setTheme(value)}
              className="sr-only"
            />
            <span className="block h-24 overflow-hidden">
              {value === 'system' ? (
                <span className="grid h-full grid-cols-2">
                  <Preview dark={false} />
                  <Preview dark />
                </span>
              ) : (
                <Preview dark={value === 'dark'} />
              )}
            </span>
            <span className="flex items-center gap-2.5 px-3.5 py-3">
              <Icon
                className={cn('size-4', checked ? 'text-purple-500' : 'text-zinc-400')}
                aria-hidden="true"
              />
              <span>
                <span className={cn('block text-sm font-semibold', checked && 'text-gradient')}>
                  {label}
                </span>
                <span className="block text-xs text-zinc-500 dark:text-zinc-400">{hint}</span>
              </span>
            </span>
          </label>
        )
      })}
    </fieldset>
  )
}
