import { accessToken, forgetToken, lacksPermission, NeedsSignIn } from './google'

/**
 * The few Google Drive calls sync needs, all in the app's hidden folder
 * (appDataFolder): list, read, create and replace files. Retries on rate
 * limits and server errors; a 401 means the sign-in ran out.
 */

const API = 'https://www.googleapis.com/drive/v3'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3'
const FIELDS = 'id,name,version,size'
/** Larger files go up in a resumable upload. */
const SIMPLE_MAX = 5 * 1024 * 1024

export interface DriveFile {
  id: string
  name: string
  /** Counts up with every change of the file. */
  version: string
  size?: string
}

async function call(url: string, init: RequestInit = {}, tries = 4): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      ...init,
      headers: { ...init.headers, Authorization: `Bearer ${accessToken()}` },
    })
    if (response.ok) return response
    if (response.status === 401) {
      forgetToken()
      throw new NeedsSignIn()
    }
    let detail = ''
    let reason = ''
    try {
      const body = (await response.json()) as {
        error?: { message?: string; errors?: { reason?: string }[]; status?: string }
      }
      detail = body.error?.message ?? ''
      reason = body.error?.errors?.[0]?.reason ?? body.error?.status ?? ''
    } catch {
      // No JSON body.
    }
    // Signed in without the Drive permission: sign in again, and tick it this time.
    if (
      response.status === 403 &&
      /insufficientPermissions|insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(
        `${reason} ${detail}`,
      )
    ) {
      lacksPermission()
      throw new NeedsSignIn(
        'Google did not give access to the app’s folder in Drive. Reconnect and tick “See, create, and delete its own configuration data in your Google Drive”.',
      )
    }
    const rateLimited = response.status === 403 && /rateLimit/i.test(reason)
    const again = response.status === 429 || rateLimited || response.status >= 500
    if (!again || attempt >= tries - 1)
      throw new Error(`Google Drive: ${detail || `error ${response.status}`}`)
    // Rate limit or a busy server: wait, longer each time.
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt + Math.random() * 300))
  }
}

/** Every file in the app's folder. */
export async function listFiles(): Promise<DriveFile[]> {
  const out: DriveFile[] = []
  let page: string | undefined
  do {
    const params = new URLSearchParams({
      spaces: 'appDataFolder',
      fields: `nextPageToken,files(${FIELDS})`,
      pageSize: '1000',
      ...(page ? { pageToken: page } : {}),
    })
    const response = await call(`${API}/files?${params}`)
    const data = (await response.json()) as { files: DriveFile[]; nextPageToken?: string }
    out.push(...data.files)
    page = data.nextPageToken
  } while (page)
  return out
}

export async function fileMeta(id: string): Promise<DriveFile> {
  return (await call(`${API}/files/${id}?fields=${FIELDS}`)).json()
}

export async function download(id: string): Promise<Blob> {
  return (await call(`${API}/files/${id}?alt=media`)).blob()
}

/** Creates a file in the app's folder, or replaces the content of `id`. */
export async function upload(name: string, blob: Blob, id?: string): Promise<DriveFile> {
  const type = blob.type || 'application/octet-stream'
  if (blob.size > SIMPLE_MAX) return resumable(name, blob, type, id)
  if (id) {
    const response = await call(`${UPLOAD}/files/${id}?uploadType=media&fields=${FIELDS}`, {
      method: 'PATCH',
      headers: { 'Content-Type': type },
      body: blob,
    })
    return response.json()
  }
  const body = new FormData()
  body.append(
    'metadata',
    new Blob([JSON.stringify({ name, parents: ['appDataFolder'] })], {
      type: 'application/json',
    }),
  )
  body.append('file', blob)
  const response = await call(`${UPLOAD}/files?uploadType=multipart&fields=${FIELDS}`, {
    method: 'POST',
    body,
  })
  return response.json()
}

async function resumable(name: string, blob: Blob, type: string, id?: string): Promise<DriveFile> {
  const start = await call(
    id
      ? `${UPLOAD}/files/${id}?uploadType=resumable&fields=${FIELDS}`
      : `${UPLOAD}/files?uploadType=resumable&fields=${FIELDS}`,
    {
      method: id ? 'PATCH' : 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': type,
      },
      body: JSON.stringify(id ? {} : { name, parents: ['appDataFolder'] }),
    },
  )
  const session = start.headers.get('Location')
  if (!session) throw new Error('Google Drive did not start the upload.')
  const response = await call(session, {
    method: 'PUT',
    headers: { 'Content-Type': type },
    body: blob,
  })
  return response.json()
}
