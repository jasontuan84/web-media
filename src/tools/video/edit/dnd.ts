/**
 * Drag and drop inside the editor. Browsers hide drag data until the drop,
 * so the dragged thing is also kept here, where drop targets can read it
 * while it hovers.
 */

export const MEDIA_TYPE = 'application/x-webmedia-media'
export const FRAMES_TYPE = 'application/x-webmedia-frames'
export const TRANSITION_TYPE = 'application/x-webmedia-transition'
export const EFFECT_TYPE = 'application/x-webmedia-effect'
export const TEXT_TYPE = 'application/x-webmedia-text'

export type DragPayload =
  | { type: 'media'; mediaId: string; kind: 'video' | 'image' | 'audio' }
  | { type: 'frames'; count: number }
  | { type: 'transition'; id: string }
  | { type: 'effect'; id: string }
  | { type: 'text'; preset: string }

let current: DragPayload | null = null

export function startDrag(event: React.DragEvent, payload: DragPayload) {
  current = payload
  const type = {
    media: MEDIA_TYPE,
    frames: FRAMES_TYPE,
    transition: TRANSITION_TYPE,
    effect: EFFECT_TYPE,
    text: TEXT_TYPE,
  }[payload.type]
  event.dataTransfer.setData(type, JSON.stringify(payload))
  event.dataTransfer.effectAllowed = 'copy'
}

export function endDrag() {
  current = null
}

/** What is being dragged over an element: one of ours, files from outside, or nothing we take. */
export function dragged(event: React.DragEvent): DragPayload | 'files' | null {
  const types = event.dataTransfer.types
  if (
    types.includes(MEDIA_TYPE) ||
    types.includes(FRAMES_TYPE) ||
    types.includes(TRANSITION_TYPE) ||
    types.includes(EFFECT_TYPE) ||
    types.includes(TEXT_TYPE)
  ) {
    return current
  }
  return types.includes('Files') ? 'files' : null
}
