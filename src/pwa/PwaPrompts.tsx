import { useRegisterSW } from 'virtual:pwa-register/react'
import { CloudOff, RefreshCw, X } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/Button'

/** Checks for a new version every hour while the app stays open. */
const UPDATE_CHECK_MS = 60 * 60 * 1000

/**
 * Registers the service worker and shows two notices: the first time the app
 * is ready offline, and when a new version is waiting. The new version only
 * takes over when the user clicks Reload, so a running job is never cut off.
 */
export function PwaPrompts() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return
      setInterval(() => {
        if (navigator.onLine) registration.update().catch(() => undefined)
      }, UPDATE_CHECK_MS)
    },
  })

  // The offline notice goes away by itself.
  useEffect(() => {
    if (!offlineReady) return
    const timer = setTimeout(() => setOfflineReady(false), 6000)
    return () => clearTimeout(timer)
  }, [offlineReady, setOfflineReady])

  if (!offlineReady && !needRefresh) return null

  return (
    <div
      role="status"
      className="glass fixed right-4 bottom-4 left-4 z-50 mx-auto flex max-w-md items-center gap-3 rounded-2xl p-3 pl-4 shadow-xl shadow-purple-500/20 sm:left-auto"
    >
      {needRefresh ? (
        <RefreshCw className="size-5 shrink-0 text-purple-500" aria-hidden="true" />
      ) : (
        <CloudOff className="size-5 shrink-0 text-emerald-500" aria-hidden="true" />
      )}
      <p className="flex-1 text-sm">
        {needRefresh ? (
          <>
            <span className="font-semibold">A new version is ready.</span> Reload when your work is
            saved.
          </>
        ) : (
          <>
            <span className="font-semibold">Ready to work offline.</span> Tools you have used keep
            working without a connection.
          </>
        )}
      </p>
      {needRefresh && (
        <Button variant="primary" size="sm" onClick={() => updateServiceWorker(true)}>
          Reload
        </Button>
      )}
      <button
        type="button"
        onClick={() => {
          setOfflineReady(false)
          setNeedRefresh(false)
        }}
        className="grid size-8 place-items-center rounded-full text-zinc-400 hover:bg-zinc-500/10 hover:text-zinc-700 dark:hover:text-zinc-200"
      >
        <X className="size-4" aria-hidden="true" />
        <span className="sr-only">Dismiss</span>
      </button>
    </div>
  )
}
