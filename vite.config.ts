import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'
import pkg from './package.json' with { type: 'json' }
import { openableTypes as openable } from './src/lib/mime.ts'

/**
 * Cross-origin isolation enables SharedArrayBuffer, which multi-threaded
 * WebAssembly builds (e.g. @ffmpeg/core-mt) require. Keep these headers in
 * sync with public/_headers, which production hosts read.
 */
const crossOriginIsolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

const pwa = VitePWA({
  // A hand-written service worker (src/sw.ts): it adds the COOP/COEP headers
  // to cached responses and receives shared files, which generateSW cannot do.
  strategies: 'injectManifest',
  srcDir: 'src',
  filename: 'sw.ts',
  // New versions wait until the user reloads from the prompt (src/pwa/PwaPrompts.tsx).
  registerType: 'prompt',
  injectRegister: false,
  // The icons are already in the precache through globPatterns.
  includeManifestIcons: false,
  injectManifest: {
    // The app shell: every page of every tool. Codec .wasm and ffmpeg cores
    // are cached by the service worker on first use instead.
    globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
    globIgnores: [
      'models/**',
      '**/libheif-bundle-*.js',
      '**/ffmpeg-core*.js',
      '**/*_{enc,dec}*.js',
    ],
  },
  manifest: {
    id: '/',
    name: 'WebMedia',
    short_name: 'WebMedia',
    description:
      'Audio, video and image tools that run on your device. Convert, split, edit and extract media without uploading anything.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#09090b',
    theme_color: '#09090b',
    categories: ['multimedia', 'photo', 'music', 'productivity', 'utilities'],
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Image Converter', url: '/tools/image-convert' },
      { name: 'Video Converter', url: '/tools/video-convert' },
      { name: 'Audio Converter', url: '/tools/audio-convert' },
      { name: 'Video Editor', url: '/tools/video-edit' },
    ],
    // One window: opening another file reuses it.
    launch_handler: { client_mode: ['navigate-existing', 'auto'] },
    file_handlers: [{ action: '/open', accept: openable }],
    share_target: {
      action: '/share-target',
      method: 'POST',
      enctype: 'multipart/form-data',
      params: {
        files: [
          { name: 'files', accept: [...Object.keys(openable), ...Object.values(openable).flat()] },
        ],
      },
    },
  },
  devOptions: { enabled: false },
})

export default defineConfig({
  plugins: [react(), tailwindcss(), pwa],
  // Single source of truth for the version and author shown in the app.
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __APP_AUTHOR__: JSON.stringify(pkg.author),
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: { headers: crossOriginIsolation },
  preview: { headers: crossOriginIsolation },
  // These spawn their own workers or load .wasm next to their JS; pre-bundling breaks those URLs.
  optimizeDeps: {
    exclude: [
      '@ffmpeg/ffmpeg',
      '@ffmpeg/util',
      'onnxruntime-web',
      '@jsquash/avif',
      '@jsquash/webp',
    ],
  },
  worker: { format: 'es' },
})
