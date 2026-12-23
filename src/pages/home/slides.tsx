import { AudioLines, Clapperboard, Images, type LucideIcon, Sparkles } from 'lucide-react'
import type { ComponentType } from 'react'
import { AiVisual } from './visuals/AiVisual'
import { AudioVisual } from './visuals/AudioVisual'
import { ImageVisual } from './visuals/ImageVisual'
import { VideoVisual } from './visuals/VideoVisual'

export interface Slide {
  /** Also the hash that opens the home page on this slide: /#audio. */
  id: 'image' | 'audio' | 'video' | 'ai'
  name: string
  icon: LucideIcon
  /** The headline: plain words, then the words in the slide's gradient. */
  title: [string, string]
  text: string
  /** Three things the tools do, in a few words each. */
  points: { title: string; text: string }[]
  /** The tool the main button opens, then the tools linked beside it. */
  primary: { slug: string; label: string }
  more: string[]
  Visual: ComponentType
  /** Full class names so Tailwind sees them. */
  colors: { gradient: string; text: string; tile: string; glow: string; soft: string }
}

export const slides: Slide[] = [
  {
    id: 'image',
    name: 'Images',
    icon: Images,
    title: ['Any photo,', 'any format.'],
    text: 'Convert between JPEG, PNG, GIF, WebP, AVIF and HEIC, a whole batch at a time. Resize, pick the quality and save, with nothing uploaded.',
    points: [
      { title: '6 formats', text: 'JPEG, PNG, GIF, WebP, AVIF, HEIC' },
      { title: 'Batch', text: 'Many files in one go' },
      { title: 'Resize', text: 'New size, your quality' },
    ],
    primary: { slug: 'image-convert', label: 'Convert images' },
    more: [],
    Visual: ImageVisual,
    colors: {
      gradient: 'from-indigo-500 to-sky-400',
      text: 'text-indigo-600 dark:text-sky-300',
      tile: 'bg-gradient-to-br from-indigo-500 to-sky-400 shadow-indigo-500/40',
      glow: 'bg-indigo-400/30 dark:bg-indigo-500/25',
      soft: 'bg-sky-300/30 dark:bg-sky-500/15',
    },
  },
  {
    id: 'audio',
    name: 'Audio',
    icon: AudioLines,
    title: ['Shape', 'your sound.'],
    text: 'Convert between MP3, M4A, WAV and FLAC, cut a recording into parts, split a song into vocals and music, then mix it all on a multitrack timeline.',
    points: [
      { title: 'Vocal Isolator', text: 'Vocals, music, key and range' },
      { title: 'Multitrack', text: 'Arrange, trim, fade, mix' },
      { title: '4 formats', text: 'MP3, M4A, WAV, FLAC' },
    ],
    primary: { slug: 'audio-edit', label: 'Open Audio Editor' },
    more: ['audio-convert', 'audio-split', 'vocal-isolator'],
    Visual: AudioVisual,
    colors: {
      gradient: 'from-violet-500 to-purple-400',
      text: 'text-violet-600 dark:text-violet-300',
      tile: 'bg-gradient-to-br from-violet-500 to-purple-600 shadow-purple-500/40',
      glow: 'bg-violet-400/30 dark:bg-violet-600/25',
      soft: 'bg-purple-300/30 dark:bg-purple-500/15',
    },
  },
  {
    id: 'video',
    name: 'Video',
    icon: Clapperboard,
    title: ['From raw clip', 'to final cut.'],
    text: 'Cut, transform and filter clips on a multichannel timeline and export Full HD MP4. Convert between six formats, or pull the audio and keyframes out of any video.',
    points: [
      { title: 'Editor', text: 'Filters, transitions, 9:16' },
      { title: '6 formats', text: 'MP4, MOV, MKV, WebM, AVI, WMV' },
      { title: 'Extract', text: 'Audio and keyframes' },
    ],
    primary: { slug: 'video-edit', label: 'Open Video Editor' },
    more: ['video-convert', 'video-extract'],
    Visual: VideoVisual,
    colors: {
      gradient: 'from-fuchsia-500 to-rose-400',
      text: 'text-fuchsia-600 dark:text-fuchsia-300',
      tile: 'bg-gradient-to-br from-fuchsia-500 to-rose-500 shadow-fuchsia-500/40',
      glow: 'bg-fuchsia-400/30 dark:bg-fuchsia-600/25',
      soft: 'bg-rose-300/30 dark:bg-rose-500/15',
    },
  },
  {
    id: 'ai',
    name: 'AI',
    icon: Sparkles,
    title: ['Describe it.', 'AI draws it.'],
    text: 'Draw a picture from a prompt, remix a photo, design characters that stay the same person, and chain it all as nodes on a canvas. Runs on fal.ai with your own key.',
    points: [
      { title: 'Prompt to Image', text: 'Full HD down to square' },
      { title: 'Characters', text: 'Pose, expression, outfit' },
      { title: 'Workflow', text: 'Tools wired as nodes' },
    ],
    primary: { slug: 'image-workflow', label: 'Open Image Workflow' },
    more: ['prompt-to-image', 'photo-remix', 'character-create'],
    Visual: AiVisual,
    colors: {
      gradient: 'from-violet-500 via-fuchsia-500 to-amber-400',
      text: 'text-fuchsia-600 dark:text-amber-300',
      tile: 'bg-gradient-to-br from-violet-500 via-fuchsia-500 to-amber-400 shadow-fuchsia-500/40',
      glow: 'bg-fuchsia-400/30 dark:bg-fuchsia-600/20',
      soft: 'bg-amber-300/30 dark:bg-amber-500/15',
    },
  },
]
