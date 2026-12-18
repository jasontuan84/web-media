/// <reference lib="webworker" />
/**
 * The service worker that makes WebMedia an installable, offline app.
 *
 * - The app shell (HTML, JS, CSS, fonts, icons) is precached at install, so
 *   every tool's page opens offline.
 * - Heavy files (ffmpeg cores, codec .wasm) are cached the first time a tool
 *   loads them. Their names carry a content hash, so cache-first never serves
 *   a stale one. AI models are not handled here: modelStore caches them.
 * - Every response it serves gets the COOP/COEP headers. Without them a page
 *   served from cache would lose cross-origin isolation, and with it
 *   SharedArrayBuffer (threaded ffmpeg, AVIF, the Vocal Isolator).
 * - Files shared to the installed app (Share Target) arrive here as a POST;
 *   they are left in a cache for the /open page to pick up.
 */

import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { clientsClaim, type WorkboxPlugin } from 'workbox-core'
import { ExpirationPlugin } from 'workbox-expiration'
import {
  addPlugins,
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst } from 'workbox-strategies'
import { INBOX_CACHE, NAME_HEADER, OPEN_PATH, SHARE_ACTION, SKIP_WAITING } from './pwa/shared'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: (string | { url: string; revision: string | null })[]
}

/** Adds cross-origin isolation headers to a same-origin response. */
export function withIsolation(response: Response): Response {
  if (response.type === 'opaque' || response.status === 0) return response
  const headers = new Headers(response.headers)
  headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  headers.set('Cross-Origin-Embedder-Policy', 'require-corp')
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  })
}

const isolation: WorkboxPlugin = {
  handlerWillRespond: async ({ response }) => withIsolation(response),
}

addPlugins([isolation])
precacheAndRoute(self.__WB_MANIFEST)
cleanupOutdatedCaches()

// Client-side routes (/tools/…, /open) all get the precached index.html.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/models\//, /\.[a-z0-9]+$/i],
  }),
)

// Hashed build files not precached: ffmpeg cores, .wasm, large chunks, .woff.
registerRoute(
  ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
  new CacheFirst({
    cacheName: 'webmedia-assets',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({
        maxEntries: 150,
        maxAgeSeconds: 90 * 24 * 60 * 60,
        purgeOnQuotaError: true,
      }),
      isolation,
    ],
  }),
)

/** Share Target: keep the files, then open the app on /open. */
async function receiveShare(request: Request): Promise<Response> {
  try {
    const form = await request.formData()
    const files = form.getAll('files').filter((item): item is File => item instanceof File)
    const inbox = await caches.open(INBOX_CACHE)
    for (const key of await inbox.keys()) await inbox.delete(key)
    await Promise.all(
      files.map((file, i) =>
        inbox.put(
          `/inbox/${i}`,
          new Response(file, {
            headers: file.type
              ? { 'content-type': file.type, [NAME_HEADER]: encodeURIComponent(file.name) }
              : { [NAME_HEADER]: encodeURIComponent(file.name) },
          }),
        ),
      ),
    )
  } catch (error) {
    console.warn('Could not read the shared files', error)
  }
  return Response.redirect(`${OPEN_PATH}?source=share`, 303)
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method === 'POST' && url.pathname === SHARE_ACTION) {
    event.respondWith(receiveShare(event.request))
  }
})

// The page asks before switching versions, so a running conversion is never cut off.
self.addEventListener('message', (event) => {
  if (event.data?.type === SKIP_WAITING) self.skipWaiting()
})

clientsClaim()
