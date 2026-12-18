import { useSyncExternalStore } from 'react'

/**
 * Install state. The browser fires beforeinstallprompt once, possibly before
 * React mounts, so it is caught here at startup (main.tsx imports this file)
 * and kept until the user clicks Install.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferred: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => {
  for (const listener of listeners) listener()
}

/** Running as the installed app, not in a browser tab. */
export const isStandalone = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true

/**
 * Asks the browser not to evict our caches (ffmpeg cores, AI models) under
 * storage pressure. Only for the installed app: Chrome grants it without a
 * prompt there, while asking in a tab would show a prompt in Firefox.
 */
function persistStorage() {
  navigator.storage?.persist?.().catch(() => undefined)
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault() // show our own button instead of the mini-infobar
    deferred = event as BeforeInstallPromptEvent
    notify()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    notify()
    persistStorage()
  })
  if (isStandalone()) persistStorage()
}

/** Shows the browser's install dialog. Resolves true if the user installed. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred
  if (!event) return false
  deferred = null
  notify()
  await event.prompt()
  return (await event.userChoice).outcome === 'accepted'
}

/** True while the browser offers to install the app (Chrome, Edge, Android). */
export function useCanInstall(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange)
      return () => listeners.delete(onChange)
    },
    () => deferred !== null,
    () => false,
  )
}
