import { useEffect } from 'react'
import { Outlet, useLocation } from 'react-router'
import { Lightbox } from '@/components/ui/Lightbox'
import { ToastHost } from '@/components/ui/Toast'
import { AddToGalleryHost } from '@/gallery/AddToGallery'
import { cn } from '@/lib/cn'
import { PwaPrompts } from '@/pwa/PwaPrompts'
import { Aurora } from './Aurora'
import { Footer } from './Footer'
import { Header } from './Header'

export function RootLayout() {
  const { pathname, hash } = useLocation()

  // Route changes start at the top; hash links scroll to their section.
  // biome-ignore lint/correctness/useExhaustiveDependencies: pathname is the trigger
  useEffect(() => {
    if (hash) document.getElementById(hash.slice(1))?.scrollIntoView()
    else window.scrollTo(0, 0)
  }, [pathname, hash])

  // The home page is one screen: header, slider and a one-line footer, with no scrolling.
  const home = pathname === '/'

  return (
    <div className={cn('flex flex-col', home ? 'h-dvh overflow-hidden' : 'min-h-dvh')}>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:shadow dark:focus:bg-zinc-900"
      >
        Skip to content
      </a>
      <Aurora />
      <Header wide={home} />
      <main id="main" className={cn('flex-1', home && 'min-h-0')}>
        <Outlet />
      </main>
      <Footer compact={home} />
      <PwaPrompts />
      <Lightbox />
      <AddToGalleryHost />
      <ToastHost />
    </div>
  )
}
