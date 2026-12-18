import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import pkg from './package.json' with { type: 'json' }

/**
 * Cross-origin isolation enables SharedArrayBuffer, which multi-threaded
 * WebAssembly builds (e.g. @ffmpeg/core-mt) require. Keep these headers in
 * sync with public/_headers, which production hosts read.
 */
const crossOriginIsolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
