import type { CategoryId } from '@/tools/types'

/** Per-category colors, all in the purple family. Full class names so Tailwind sees them. */
export const accent: Record<
  CategoryId,
  { iconTile: string; ring: string; glow: string; text: string; badge: string }
> = {
  audio: {
    iconTile:
      'bg-gradient-to-br from-violet-500 to-purple-600 text-white shadow-lg shadow-purple-500/30 ring-white/20',
    ring: 'ring-purple-500/70',
    glow: 'from-purple-500/20',
    text: 'text-purple-600 dark:text-purple-300',
    badge: 'bg-purple-500/15 text-purple-700 dark:text-purple-200',
  },
  video: {
    iconTile:
      'bg-gradient-to-br from-fuchsia-500 to-pink-500 text-white shadow-lg shadow-fuchsia-500/30 ring-white/20',
    ring: 'ring-fuchsia-500/70',
    glow: 'from-fuchsia-500/20',
    text: 'text-fuchsia-600 dark:text-fuchsia-300',
    badge: 'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-200',
  },
  image: {
    iconTile:
      'bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-lg shadow-indigo-500/30 ring-white/20',
    ring: 'ring-indigo-500/70',
    glow: 'from-indigo-500/20',
    text: 'text-indigo-600 dark:text-indigo-300',
    badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200',
  },
  workflow: {
    iconTile:
      'bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-lg shadow-violet-500/30 ring-white/20',
    ring: 'ring-violet-500/70',
    glow: 'from-violet-500/20',
    text: 'text-violet-600 dark:text-violet-300',
    badge: 'bg-violet-500/15 text-violet-700 dark:text-violet-200',
  },
  personal: {
    iconTile:
      'bg-gradient-to-br from-pink-500 to-violet-500 text-white shadow-lg shadow-pink-500/30 ring-white/20',
    ring: 'ring-pink-500/70',
    glow: 'from-pink-500/20',
    text: 'text-pink-600 dark:text-pink-300',
    badge: 'bg-pink-500/15 text-pink-700 dark:text-pink-200',
  },
}
