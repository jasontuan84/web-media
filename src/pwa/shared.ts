/**
 * Names shared by the service worker and the page. Kept free of imports so
 * the service worker bundle stays small.
 */

/** Cache where the service worker leaves files shared to the app (Share Target). */
export const INBOX_CACHE = 'webmedia-inbox'

/** The manifest's share_target action: a POST the service worker answers. */
export const SHARE_ACTION = '/share-target'

/** Where files opened with or shared to the app land. */
export const OPEN_PATH = '/open'

/** Header carrying a shared file's name on its inbox entry. */
export const NAME_HEADER = 'x-file-name'

/** Page → service worker: activate the waiting version. */
export const SKIP_WAITING = 'SKIP_WAITING'
