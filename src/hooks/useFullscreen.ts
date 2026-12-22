import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * Classes for a workspace shown full screen: it covers the page, header and
 * footer included, and sizes itself to the whole window through
 * `--workspace-h`.
 */
export const FULLSCREEN_CLASS =
  'fixed inset-0 z-50 bg-[#faf7ff] p-2 [--workspace-h:calc(100dvh-1rem)] dark:bg-night-950'

/**
 * Full screen for one workspace. The workspace covers the page (so the site's
 * menu and footer are gone) and the browser goes full screen too, when it
 * can. The whole document goes full screen, not the workspace, so dialogs
 * drawn at the end of the page still show. Leaving the browser's full screen
 * (Esc) leaves it here too.
 */
export function useFullscreen() {
  const [on, setOn] = useState(false)
  /** The browser went full screen for us, and will say when it leaves. */
  const entered = useRef(false)

  const exitBrowser = useCallback(() => {
    if (entered.current && document.fullscreenElement)
      void document.exitFullscreen().catch(() => {})
    entered.current = false
  }, [])

  const enter = useCallback(() => {
    setOn(true)
    const root = document.documentElement
    // Called from the click itself: browsers only allow full screen from a user action.
    if (!document.fullscreenElement && root.requestFullscreen)
      root
        .requestFullscreen()
        .then(() => {
          entered.current = true
        })
        .catch(() => {
          entered.current = false
        })
  }, [])

  const exit = useCallback(() => {
    setOn(false)
    exitBrowser()
  }, [exitBrowser])

  const toggle = useCallback(() => (on ? exit() : enter()), [on, enter, exit])

  useEffect(() => {
    const change = () => {
      if (!document.fullscreenElement && entered.current) {
        entered.current = false
        setOn(false)
      }
    }
    document.addEventListener('fullscreenchange', change)
    return () => document.removeEventListener('fullscreenchange', change)
  }, [])

  // The page behind stays still while the workspace covers it.
  useEffect(() => {
    if (!on) return
    const before = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    return () => {
      document.documentElement.style.overflow = before
    }
  }, [on])

  // Leaving the tool leaves full screen.
  useEffect(() => exitBrowser, [exitBrowser])

  return { on, toggle, exit }
}
