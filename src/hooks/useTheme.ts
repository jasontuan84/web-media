import { useSyncExternalStore } from 'react'

export type Theme = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'theme'
const media = () => window.matchMedia('(prefers-color-scheme: dark)')
const listeners = new Set<() => void>()

let current: Theme = (localStorage.getItem(STORAGE_KEY) as Theme | null) ?? 'dark'

function apply(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && media().matches)
  document.documentElement.classList.toggle('dark', dark)
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
}

export function setTheme(next: Theme) {
  localStorage.setItem(STORAGE_KEY, next)
  current = next
  apply(next)
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Follow the system setting live while the theme is "system", whatever page is open.
media().addEventListener('change', () => {
  if (current === 'system') apply('system')
})

/** The colour theme, shared by every component that reads it. */
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, () => current)
  return { theme, setTheme }
}
