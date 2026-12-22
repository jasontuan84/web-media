/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />

declare const __APP_VERSION__: string
declare const __APP_AUTHOR__: { name: string; email: string; url: string }

interface ImportMetaEnv {
  /** OAuth client of Google Cloud for sync (Web application). Public by design. */
  readonly VITE_GOOGLE_CLIENT_ID?: string
  /** Comma-separated Google accounts allowed to sync; any account when empty. */
  readonly VITE_SYNC_ALLOWED_EMAILS?: string
}
