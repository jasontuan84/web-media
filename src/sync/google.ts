/**
 * Signing in with Google for sync, in the browser only: OAuth 2.0 for
 * client-side apps (implicit grant), no server, no client secret, no
 * refresh token.
 *
 * The app is cross-origin isolated (COOP same-origin, for multi-threaded
 * ffmpeg), which cuts a popup at another origin off from the page that
 * opened it. So the popup goes to Google and comes back to a page of this
 * origin, /oauth-callback.html, which hands the token over on a
 * BroadcastChannel and closes.
 *
 * - The OAuth client comes from VITE_GOOGLE_CLIENT_ID. It is public by
 *   design; what keeps others out is the client's list of test users in
 *   Google Cloud (the app stays in Testing), checked by Google at sign-in.
 *   VITE_SYNC_ALLOWED_EMAILS, if set, is checked here too, for a clear message.
 * - Scope drive.appdata: only the app's own hidden folder in Drive.
 * - The access token lives one hour. It is kept in this browser until then,
 *   so a reload goes on syncing; after that, sync waits for Reconnect.
 */

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const SCOPES = `${DRIVE_SCOPE} openid email`
const ACCOUNT_KEY = 'webmedia:sync-account'
const TOKEN_KEY = 'webmedia:sync-token'
/** The channel /oauth-callback.html answers on. */
const CALLBACK_CHANNEL = 'webmedia-oauth'
const WAIT_MS = 3 * 60_000

export const clientId: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()

export const allowedEmails: string[] = (import.meta.env.VITE_SYNC_ALLOWED_EMAILS ?? '')
  .split(',')
  .map((e: string) => e.trim().toLowerCase())
  .filter(Boolean)

export function syncConfigured(): boolean {
  return clientId.length > 0
}

export function emailAllowed(email: string): boolean {
  return !allowedEmails.length || allowedEmails.includes(email.trim().toLowerCase())
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key)
    else localStorage.setItem(key, value)
  } catch {
    // Private mode: sync is asked for again after a reload.
  }
}

/** The Google account sync was turned on with, remembered so it resumes after a reload. */
export function savedAccount(): string | null {
  return read(ACCOUNT_KEY)
}

/** Set when a sign-in came back without the Drive permission: the next one asks for it again. */
let askConsent = false

/** A token without the Drive permission (an older sign-in): dropped, and asked for again. */
export function lacksPermission() {
  askConsent = true
  forgetToken()
}

export class NeedsSignIn extends Error {
  constructor(message = 'Sign in with Google again to go on syncing.') {
    super(message)
    this.name = 'NeedsSignIn'
  }
}

interface Token {
  value: string
  expires: number
  /** The account the token is for, as Google said at sign-in. */
  email: string
}

/** A token kept before tokens said their account is dropped: it is asked for again. */
function savedToken(): Token | null {
  try {
    const token = JSON.parse(read(TOKEN_KEY) ?? 'null') as Token | null
    return token &&
      typeof token.value === 'string' &&
      typeof token.email === 'string' &&
      token.expires > Date.now()
      ? token
      : null
  } catch {
    return null
  }
}

let token: Token | null = savedToken()

/**
 * The account the Drive calls of this tab go to: the token's own, not the
 * saved one, which another tab may have changed since.
 */
export function tokenAccount(): string {
  if (!token || !hasToken()) throw new NeedsSignIn()
  return token.email
}

/**
 * The account a pass started with. While set, a token of another account is
 * refused: a pass never reads one Drive and writes another.
 */
let pinned: string | null = null

export function pinAccount(email: string | null) {
  pinned = email
}

const accountListeners = new Set<() => void>()

/** Called when another tab signed in, out or to another account. */
export function onAccountChange(listener: () => void) {
  accountListeners.add(listener)
}

// Another tab signed in or out: this tab's token follows, so it never goes
// on calling Drive as an account the saved one no longer is.
if (typeof window !== 'undefined')
  window.addEventListener('storage', (event) => {
    if (event.key !== null && event.key !== TOKEN_KEY && event.key !== ACCOUNT_KEY) return
    token = savedToken()
    for (const listener of accountListeners) listener()
  })

/** Whether a token from an earlier sign-in still has more than a minute left. */
export function hasToken(): boolean {
  return !!token && Date.now() < token.expires - 60_000
}

/** The access token, while it has more than a minute left. */
export function accessToken(): string {
  if (!token || !hasToken()) throw new NeedsSignIn()
  if (pinned !== null && token.email !== pinned)
    throw new NeedsSignIn('The Google account changed in another tab. Sync again to go on.')
  return token.value
}

export function forgetToken() {
  token = null
  write(TOKEN_KEY, null)
}

interface CallbackMessage {
  state?: string
  access_token?: string
  expires_in?: string
  /** The scopes granted, space-separated: Google lets the user untick some. */
  scope?: string
  error?: string
}

interface Granted {
  value: string
  expires: number
  scope: string
}

/** Opens Google's sign-in in a popup and waits for the callback page's answer. */
function requestToken(prompt: string, hint?: string): Promise<Granted> {
  const state = crypto.randomUUID()
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${location.origin}/oauth-callback.html`,
    response_type: 'token',
    scope: SCOPES,
    include_granted_scopes: 'true',
    state,
    ...(prompt ? { prompt } : {}),
    ...(hint ? { login_hint: hint } : {}),
  })
  return new Promise<Granted>((resolve, reject) => {
    const channel = new BroadcastChannel(CALLBACK_CHANNEL)
    const timer = window.setTimeout(() => {
      channel.close()
      reject(
        new Error(
          'Google sign-in did not finish. If no Google window opened, allow pop-ups for this site.',
        ),
      )
    }, WAIT_MS)
    channel.onmessage = (event: MessageEvent<CallbackMessage>) => {
      const data = event.data
      // An answer to another sign-in (another tab): not ours.
      if (!data || data.state !== state) return
      window.clearTimeout(timer)
      channel.close()
      if (data.error || !data.access_token) {
        reject(
          new Error(
            data.error === 'access_denied'
              ? 'Google sign-in was cancelled, or this account is not allowed.'
              : `Google sign-in failed (${data.error ?? 'no token'}).`,
          ),
        )
        return
      }
      resolve({
        value: data.access_token,
        expires: Date.now() + (Number(data.expires_in) || 3600) * 1000,
        scope: data.scope ?? '',
      })
    }
    const popup = window.open(
      `${AUTH_URL}?${params}`,
      'webmedia-google',
      'popup,width=480,height=640',
    )
    if (!popup) {
      window.clearTimeout(timer)
      channel.close()
      reject(new Error('The browser blocked the Google window. Allow pop-ups for this site.'))
    }
  })
}

async function emailOf(value: string): Promise<string> {
  const response = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${value}` },
  })
  if (!response.ok) throw new Error('Google did not say which account signed in.')
  const info = (await response.json()) as { email?: string; email_verified?: boolean }
  if (!info.email || info.email_verified === false)
    throw new Error('This Google account has no verified email.')
  return info.email.toLowerCase()
}

/**
 * Signs in (opens Google's window: call it from a click). Returns the email,
 * once it is known to be allowed; an account that is not is signed out again.
 */
export async function signIn(): Promise<string> {
  if (!syncConfigured()) throw new Error('Sync is not set up in this build.')
  const known = savedAccount()
  // After a sign-in without the Drive permission, Google is asked to show it again.
  const prompt = askConsent ? 'consent' : known ? '' : 'select_account'
  const granted = await requestToken(prompt, known ?? undefined)
  if (!granted.scope.split(' ').includes(DRIVE_SCOPE)) {
    askConsent = true
    await revoke(granted.value)
    throw new Error(
      'Google did not give access to the app’s folder in Drive. Sign in again and tick “See, create, and delete its own configuration data in your Google Drive”.',
    )
  }
  askConsent = false
  const email = await emailOf(granted.value)
  if (!emailAllowed(email)) {
    await revoke(granted.value)
    throw new Error(`${email} is not allowed to sync here.`)
  }
  const next: Token = { value: granted.value, expires: granted.expires, email }
  token = next
  write(TOKEN_KEY, JSON.stringify(next))
  write(ACCOUNT_KEY, email)
  return email
}

async function revoke(value: string) {
  try {
    await fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(value)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    })
  } catch {
    // The token runs out by itself within the hour.
  }
}

/** Signs out of sync on this device; the data here and in Drive stays. */
export async function signOut(): Promise<void> {
  const value = token?.value
  forgetToken()
  write(ACCOUNT_KEY, null)
  if (value) await revoke(value)
}
