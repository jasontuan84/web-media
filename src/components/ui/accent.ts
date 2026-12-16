import type { CategoryId } from '@/tools/types'

/** Per-category colors. Full class names so Tailwind can see them. */
export const accent: Record<
  CategoryId,
  { iconTile: string; ring: string; glow: string; text: string; badge: string }
> = {
  audio: {
    iconTile:
      'bg-violet-500/10 text-violet-600 ring-violet-500/20 dark:bg-violet-400/10 dark:text-violet-300',
    ring: 'ring-violet-500/60',
    glow: 'from-violet-500/15',
    text: 'text-violet-600 dark:text-violet-300',
    badge: 'bg-violet-500/10 text-violet-700 dark:text-violet-300',
  },
  video: {
    iconTile: 'bg-sky-500/10 text-sky-600 ring-sky-500/20 dark:bg-sky-400/10 dark:text-sky-300',
    ring: 'ring-sky-500/60',
    glow: 'from-sky-500/15',
    text: 'text-sky-600 dark:text-sky-300',
    badge: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  },
}
