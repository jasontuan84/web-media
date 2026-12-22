/**
 * Word that saved data changed, between the stores of this tab, other tabs
 * and sync: one BroadcastChannel per database, named after it.
 *
 * - 'write': a store saved or deleted something. Other tabs read it again;
 *   sync sends it to Drive soon.
 * - 'sync': sync wrote what came from another device. Every store showing
 *   that data reads it again, in this tab too; `changes` names the keys
 *   changed in each object store.
 */

/** This tab, so a store can tell its own writes from others'. */
export const TAB_ID: string = crypto.randomUUID()

export type ChangeMessage =
  { kind: 'write'; tab: string } | { kind: 'sync'; tab: string; changes: Record<string, string[]> }

export interface ChangeChannel {
  post: (message: ChangeMessage) => void
  /** Calls back on messages from other channel objects (this tab's included); returns a stop. */
  listen: (callback: (message: ChangeMessage) => void) => () => void
}

export function changeChannel(name: string): ChangeChannel {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(name) : null
  return {
    post: (message) => channel?.postMessage(message),
    listen: (callback) => {
      if (!channel) return () => {}
      const onMessage = (event: MessageEvent) => {
        const data = event.data as ChangeMessage
        if (data && typeof data === 'object' && 'kind' in data) callback(data)
      }
      channel.addEventListener('message', onMessage)
      return () => channel.removeEventListener('message', onMessage)
    },
  }
}

/** Posts that this tab wrote to a database. */
export function wrote(channel: ChangeChannel) {
  channel.post({ kind: 'write', tab: TAB_ID })
}

/** A message a store must read its data again for: sync's, or another tab's write. */
export function mustReload(message: ChangeMessage): boolean {
  return message.kind === 'sync' || message.tab !== TAB_ID
}
