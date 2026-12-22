import { AudioLines, Clapperboard, Fingerprint, Images } from 'lucide-react'
import type { CategoryId, ToolCategory } from './types'

export const categories: Record<CategoryId, ToolCategory> = {
  audio: {
    id: 'audio',
    name: 'Audio',
    tagline: 'Convert, cut and clean up sound files.',
    icon: AudioLines,
    accepts: ['audio/*'],
  },
  video: {
    id: 'video',
    name: 'Video',
    tagline: 'Pull audio and frames out of video, or reshape it.',
    icon: Clapperboard,
    accepts: ['video/*'],
  },
  image: {
    id: 'image',
    name: 'Images',
    tagline: 'Convert photos and graphics, or create new ones with AI.',
    icon: Images,
    accepts: ['image/*'],
  },
  personal: {
    id: 'personal',
    name: 'Gallery',
    tagline: 'Your own characters, kept once and reused by every AI image tool.',
    icon: Fingerprint,
    accepts: [],
    requires: 'fal',
    // Characters sits in the Gallery menu, not on the home page.
    elsewhere: '/gallery/photos',
  },
}

/** The home page's sections and the top menu, in order. */
export const categoryOrder: CategoryId[] = ['image', 'audio', 'video']

/** The categories to show: those that need an AI service only once it is connected. */
export function visibleCategories(aiConnected: boolean): CategoryId[] {
  return categoryOrder.filter((id) => !categories[id].requires || aiConnected)
}
