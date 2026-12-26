import {
  ArrowRightLeft,
  AudioWaveform,
  Brush,
  Clapperboard,
  ContactRound,
  FileImage,
  FileVideo,
  Images,
  MicVocal,
  PersonStanding,
  Replace,
  ScanFace,
  Scissors,
  Shirt,
  UsersRound,
  WandSparkles,
  Workflow,
} from 'lucide-react'
import { mimeOf } from '@/lib/mime'
import { acceptedMimeTypes } from './audio/convert/formats'
import { categories } from './categories'
import { acceptedMimeTypes as imageMimeTypes } from './image/convert/formats'
import type { CategoryId, ToolDefinition } from './types'

/**
 * Every tool on the site. Add an entry here and it appears in its
 * category's menu in the header and at /tools/:slug. Example:
 *
 * {
 *   slug: 'extract-audio',
 *   name: 'Extract audio',
 *   description: 'Save the soundtrack of a video as MP3, WAV or AAC.',
 *   category: 'video',
 *   icon: FileAudio,
 *   accepts: ['video/*'],
 *   load: () => import('./video/extract-audio/ExtractAudioTool'),
 * }
 */
export const tools: ToolDefinition[] = [
  {
    slug: 'audio-edit',
    multiple: true,
    name: 'Audio Editor',
    description: 'Multitrack editor: arrange, split, trim, fade and mix audio, then export.',
    category: 'audio',
    icon: AudioWaveform,
    accepts: ['audio/*', 'video/*'],
    keywords: [
      'editor',
      'multitrack',
      'mix',
      'mixer',
      'timeline',
      'tracks',
      'fade',
      'merge',
      'join',
      'combine',
      'daw',
      'podcast',
    ],
    badge: 'new',
    load: () => import('./audio/edit/AudioEditorTool'),
  },
  {
    slug: 'audio-convert',
    multiple: true,
    name: 'Audio Converter',
    description: 'Convert between MP3, M4A, WAV and FLAC. Batch files, pick the quality.',
    category: 'audio',
    icon: ArrowRightLeft,
    accepts: acceptedMimeTypes,
    keywords: ['mp3', 'm4a', 'aac', 'alac', 'wav', 'flac', 'format', 'bitrate', 'transcode'],
    badge: 'new',
    load: () => import('./audio/convert/AudioConvertTool'),
  },
  {
    slug: 'audio-split',
    name: 'Audio Splitter',
    description: 'Cut audio into parts at any point or by time range. Works on videos too.',
    category: 'audio',
    icon: Scissors,
    accepts: ['audio/*', 'video/*'],
    keywords: ['split', 'cut', 'trim', 'segment', 'range', 'extract audio', 'video', 'mp4'],
    badge: 'new',
    load: () => import('./audio/split/AudioSplitTool'),
  },
  {
    slug: 'vocal-isolator',
    name: 'Vocal Isolator',
    description: 'Split a song into vocals and music with AI, and find its key and vocal range.',
    category: 'audio',
    icon: MicVocal,
    accepts: ['audio/*', 'video/*'],
    keywords: [
      'vocal',
      'remover',
      'karaoke',
      'acapella',
      'instrumental',
      'stems',
      'ai',
      'key',
      'range',
    ],
    badge: 'new',
    load: () => import('./audio/vocal/VocalIsolatorTool'),
  },
  {
    slug: 'video-edit',
    multiple: true,
    name: 'Video Editor',
    description:
      'Multichannel editor: cut, transform, filter and transition clips, then export HD or Full HD MP4.',
    category: 'video',
    icon: Clapperboard,
    accepts: ['video/*', 'image/*', 'audio/*'],
    keywords: [
      'editor',
      'timeline',
      'tiktok',
      'reels',
      'shorts',
      '9:16',
      'filter',
      'transition',
      'transform',
      'split',
      'cut',
      'montage',
      'slideshow',
      'mp4',
      'export',
    ],
    badge: 'new',
    wide: true,
    workspace: true,
    load: () => import('./video/edit/VideoEditorTool'),
  },
  {
    slug: 'video-extract',
    name: 'Video Extract',
    description: 'Pull the audio and the keyframes out of a video. Pick frames, save them all.',
    category: 'video',
    icon: Images,
    accepts: ['video/*'],
    keywords: [
      'extract audio',
      'keyframe',
      'frames',
      'screenshot',
      'thumbnail',
      'snapshot',
      'scene',
      'images',
      'mp4',
      'mov',
    ],
    badge: 'new',
    load: () => import('./video/extract/VideoExtractTool'),
  },
  {
    slug: 'video-convert',
    multiple: true,
    name: 'Video Converter',
    description:
      'Convert between MP4, MOV, MKV, WebM, AVI and WMV. Batch files, lossless when it can.',
    category: 'video',
    icon: FileVideo,
    accepts: ['video/*'],
    keywords: [
      'convert',
      'format',
      'transcode',
      'remux',
      'mp4',
      'mov',
      'mkv',
      'webm',
      'avi',
      'wmv',
      'h264',
      'vp9',
      'prores',
      'resize',
      '720p',
    ],
    badge: 'new',
    load: () => import('./video/convert/VideoConvertTool'),
  },
  {
    slug: 'character-create',
    name: 'Character Create',
    description:
      'Design a character true to their height, age and gender, on a grey studio backdrop or in your own setting, with objects you add: front, side or back, in a pose and expression picked from reference sheets. Runs on fal.ai with your key.',
    category: 'image',
    icon: PersonStanding,
    accepts: [],
    keywords: [
      'ai',
      'character',
      'person',
      'model',
      'mannequin',
      'height',
      'proportions',
      'turnaround',
      'pose',
      'expression',
      'studio',
      'fal',
    ],
    badge: 'ai',
    requires: 'fal',
    load: () => import('./image/ai/character/CharacterCreateTool'),
  },
  {
    slug: 'photo-remix',
    name: 'Photo Remix',
    description:
      'Keep a photo’s pose, expression and angle, and swap in a new person, outfit or setting. Runs on fal.ai with your key.',
    category: 'image',
    icon: Replace,
    accepts: [],
    keywords: [
      'ai',
      'swap',
      'face',
      'character',
      'outfit',
      'clothes',
      'try on',
      'background',
      'setting',
      'template',
      'flux',
      'fal',
    ],
    badge: 'ai',
    requires: 'fal',
    load: () => import('./image/ai/remix/PhotoRemixTool'),
  },
  {
    slug: 'prompt-to-image',
    name: 'Prompt to Image',
    description:
      'Describe a picture and AI draws it, from Full HD to square. Runs on fal.ai with your key.',
    category: 'image',
    icon: WandSparkles,
    accepts: [],
    keywords: [
      'ai',
      'generate',
      'text to image',
      'prompt',
      'flux',
      'fal',
      'art',
      'illustration',
      'wallpaper',
      'create',
    ],
    badge: 'ai',
    requires: 'fal',
    load: () => import('./image/ai/prompt/PromptToImageTool'),
  },
  {
    slug: 'clone-pose',
    name: 'Clone Pose',
    description:
      'Copy the pose of anyone in a photo onto a white female or male mannequin, on a grey studio backdrop, with the same framing. Runs on fal.ai with your key.',
    category: 'image',
    icon: UsersRound,
    accepts: [],
    keywords: [
      'ai',
      'pose',
      'mannequin',
      'clone',
      'copy',
      'reference',
      'figure',
      'body',
      'gesture',
      'studio',
      'fal',
    ],
    badge: 'ai',
    requires: 'fal',
    load: () => import('./image/ai/pose/ClonePoseTool'),
  },
  {
    slug: 'clone-expression',
    name: 'Clone Expression',
    description:
      'Copy the facial expression of anyone in a photo onto a white female or male mannequin head, framed like Character Create’s expression faces, and save it as one of your expressions. Runs on fal.ai with your key.',
    category: 'image',
    icon: ScanFace,
    accepts: [],
    keywords: [
      'ai',
      'expression',
      'face',
      'emotion',
      'mannequin',
      'clone',
      'copy',
      'reference',
      'head',
      'portrait',
      'fal',
    ],
    badge: 'ai',
    requires: 'fal',
    load: () => import('./image/ai/expression/CloneExpressionTool'),
  },
  {
    slug: 'clone-hair',
    name: 'Clone Hair',
    description:
      'Copy the hairstyle of anyone in a photo onto a white female or male mannequin, shown from the front, the side and the back in one picture, with or without the hair accessories. Runs on fal.ai with your key.',
    category: 'image',
    icon: Brush,
    accepts: [],
    keywords: [
      'ai',
      'hair',
      'hairstyle',
      'haircut',
      'wig',
      'mannequin',
      'clone',
      'copy',
      'reference',
      'turnaround',
      'front side back',
      'fal',
    ],
    badge: 'ai',
    requires: 'fal',
    load: () => import('./image/ai/hair/CloneHairTool'),
  },
  {
    slug: 'fashion-extract',
    name: 'Fashion Item Extraction',
    description:
      'Turn a photo of a person into a flat lay of their outfit: every garment, shoe and accessory laid out on a grey backdrop, with no text. Runs on fal.ai with your key.',
    category: 'image',
    icon: Shirt,
    accepts: [],
    keywords: [
      'ai',
      'fashion',
      'outfit',
      'clothes',
      'flat lay',
      'knolling',
      'accessories',
      'extract',
      'lookbook',
      'product',
      'fal',
    ],
    badge: 'ai',
    requires: 'fal',
    load: () => import('./image/ai/fashion/FashionExtractTool'),
  },
  {
    slug: 'image-convert',
    multiple: true,
    name: 'Image Converter',
    description:
      'Convert between JPEG, PNG, GIF, WebP, AVIF and HEIC. Batch files, resize, pick the quality.',
    category: 'image',
    icon: FileImage,
    accepts: imageMimeTypes,
    keywords: [
      'convert',
      'format',
      'jpg',
      'jpeg',
      'png',
      'gif',
      'webp',
      'avif',
      'heic',
      'heif',
      'iphone',
      'photo',
      'resize',
      'compress',
    ],
    badge: 'new',
    load: () => import('./image/convert/ImageConvertTool'),
  },
  {
    slug: 'image-workflow',
    name: 'Image Workflow',
    description:
      'Chain the AI image tools as nodes on a canvas: wire photos and text into Prompt to Image, Photo Remix, Fashion Extract, Clone Pose, Clone Expression or Character Create, set size and camera, and run each Generate on its own. Runs on fal.ai with your key.',
    category: 'workflow',
    icon: Workflow,
    accepts: [],
    keywords: [
      'ai',
      'workflow',
      'node',
      'nodes',
      'graph',
      'pipeline',
      'chain',
      'canvas',
      'template',
      'camera',
      'generate',
      'fal',
    ],
    badge: 'ai',
    requires: 'fal',
    wide: true,
    workspace: true,
    load: () => import('./image/ai/workflow/WorkflowTool'),
  },
  {
    slug: 'characters',
    name: 'Characters',
    description:
      'Keep your characters once: a photo with gender, age, height and notes. Pick them in Character Create, Photo Remix, Prompt to Image and Image Workflow so every picture keeps the same person.',
    category: 'personal',
    icon: ContactRound,
    accepts: [],
    keywords: [
      'ai',
      'character',
      'person',
      'persona',
      'personalization',
      'profile',
      'consistency',
      'face',
      'library',
      'fal',
    ],
    badge: 'new',
    requires: 'fal',
    load: () => import('./personal/characters/CharactersTool'),
  },
]

export function getTool(slug: string): ToolDefinition | undefined {
  return tools.find((tool) => tool.slug === slug)
}

/** Whether a tool can be shown: AI tools only once their service is connected. */
export function isAvailable(tool: ToolDefinition, aiConnected: boolean): boolean {
  return !tool.requires || aiConnected
}

export function toolsIn(category: CategoryId, aiConnected = false): ToolDefinition[] {
  return tools.filter((tool) => tool.category === category && isAvailable(tool, aiConnected))
}

/** Tools that unlock once an AI service is connected. */
export function aiTools(category?: CategoryId): ToolDefinition[] {
  return tools.filter((tool) => tool.requires && (!category || tool.category === category))
}

export function matchesMime(mime: string, patterns: string[]): boolean {
  return patterns.some((pattern) =>
    pattern.endsWith('/*') ? mime.startsWith(pattern.slice(0, -1)) : mime === pattern,
  )
}

export function categoryForFile(file: File): CategoryId | undefined {
  const mime = mimeOf(file)
  return Object.values(categories).find((c) => matchesMime(mime, c.accepts))?.id
}

/**
 * Tools that take every one of these files: first those of the files' own
 * category (images → image tools), then those that take many files.
 */
export function toolsForFiles(files: File[]): ToolDefinition[] {
  const mimes = files.map(mimeOf)
  const own = new Set(files.map(categoryForFile))
  const rank = (tool: ToolDefinition) =>
    (own.has(tool.category) ? 0 : 2) + (files.length > 1 && !tool.multiple ? 1 : 0)
  return tools
    .filter(
      (tool) => tool.accepts.length > 0 && mimes.every((mime) => matchesMime(mime, tool.accepts)),
    )
    .sort((a, b) => rank(a) - rank(b))
}

export function searchTools(query: string, list = tools): ToolDefinition[] {
  const q = query.trim().toLowerCase()
  if (!q) return list
  return list.filter((tool) =>
    [tool.name, tool.description, ...(tool.keywords ?? [])].some((text) =>
      text.toLowerCase().includes(q),
    ),
  )
}
