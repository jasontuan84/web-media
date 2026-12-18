/**
 * MIME types of the files WebMedia opens, with their extensions. Used by the
 * PWA manifest (file handlers, share target, in vite.config.ts) and to type
 * files the browser gives no MIME type (HEIC on Windows, some opened files).
 * No imports: vite.config.ts loads this file too.
 */
export const openableTypes: Record<string, string[]> = {
  'image/jpeg': ['.jpg', '.jpeg', '.jfif'],
  'image/png': ['.png'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'image/avif': ['.avif'],
  'image/heic': ['.heic'],
  'image/heif': ['.heif', '.hif'],
  'video/mp4': ['.mp4', '.m4v'],
  'video/quicktime': ['.mov'],
  'video/x-matroska': ['.mkv'],
  'video/webm': ['.webm'],
  'video/x-msvideo': ['.avi'],
  'video/x-ms-wmv': ['.wmv'],
  'audio/mpeg': ['.mp3'],
  'audio/mp4': ['.m4a'],
  'audio/wav': ['.wav'],
  'audio/flac': ['.flac'],
  'audio/ogg': ['.ogg', '.opus'],
  'audio/aac': ['.aac'],
}

/** Types that say nothing about the content: the extension decides instead. */
const generic = ['', 'application/octet-stream', 'binary/octet-stream']

/** The file's MIME type, or one guessed from its extension when the browser gives none. */
export function mimeOf(file: { name: string; type: string }): string {
  if (!generic.includes(file.type)) return file.type
  const extension = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`
  return Object.keys(openableTypes).find((mime) => openableTypes[mime].includes(extension)) ?? ''
}
