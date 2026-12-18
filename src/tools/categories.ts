import { AudioLines, Clapperboard, Images } from 'lucide-react'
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
}

export const categoryOrder: CategoryId[] = ['image', 'audio', 'video']
