/**
 * Prompt to Image settings, kept free of React and network code so they can
 * be tested. Sizes follow fal's image_size presets, plus Full HD and 2K as
 * custom sizes (fal takes 512 to 2048 pixels a side for the FLUX.2 models, so
 * 2K here means a longest side of 2048).
 */

export type SizeId =
  | 'full_hd'
  | 'full_hd_portrait'
  | '2k_portrait'
  | '2k_landscape'
  | '2k_square'
  | '2k_portrait_3_4'
  | 'square_hd'
  | 'landscape_4_3'
  | 'portrait_4_3'
  | 'landscape_16_9'
  | 'portrait_16_9'
  | 'square'

export interface SizePreset {
  id: SizeId
  label: string
  ratio: string
  width: number
  height: number
  /** What the size suits, shown under the thumbnail. */
  hint: string
  /** fal preset name, or omitted to send width and height. */
  preset?: string
}

export const sizes: Record<SizeId, SizePreset> = {
  full_hd_portrait: {
    id: 'full_hd_portrait',
    label: 'TikTok 9:16',
    ratio: '9:16',
    width: 1080,
    height: 1920,
    hint: 'TikTok, Reels, Shorts',
  },
  full_hd: {
    id: 'full_hd',
    label: 'Full HD',
    ratio: '16:9',
    width: 1920,
    height: 1080,
    hint: 'Desktop, YouTube, slides',
  },
  '2k_portrait': {
    id: '2k_portrait',
    label: '2K 9:16',
    ratio: '9:16',
    width: 1152,
    height: 2048,
    hint: 'Sharp TikTok, phone wallpaper',
  },
  '2k_landscape': {
    id: '2k_landscape',
    label: '2K 16:9',
    ratio: '16:9',
    width: 2048,
    height: 1152,
    hint: 'Sharp desktop, thumbnails',
  },
  '2k_square': {
    id: '2k_square',
    label: '2K Square',
    ratio: '1:1',
    width: 2048,
    height: 2048,
    hint: 'Print, detailed post',
  },
  '2k_portrait_3_4': {
    id: '2k_portrait_3_4',
    label: '2K Portrait',
    ratio: '3:4',
    width: 1536,
    height: 2048,
    hint: 'Poster, print',
  },
  square_hd: {
    id: 'square_hd',
    label: 'Square HD',
    ratio: '1:1',
    width: 1024,
    height: 1024,
    hint: 'Instagram post, avatar',
    preset: 'square_hd',
  },
  landscape_4_3: {
    id: 'landscape_4_3',
    label: 'Landscape',
    ratio: '4:3',
    width: 1024,
    height: 768,
    hint: 'Classic photo',
    preset: 'landscape_4_3',
  },
  portrait_4_3: {
    id: 'portrait_4_3',
    label: 'Portrait',
    ratio: '3:4',
    width: 768,
    height: 1024,
    hint: 'Portrait photo, print',
    preset: 'portrait_4_3',
  },
  landscape_16_9: {
    id: 'landscape_16_9',
    label: 'Wide',
    ratio: '16:9',
    width: 1024,
    height: 576,
    hint: 'Quick wide draft',
    preset: 'landscape_16_9',
  },
  portrait_16_9: {
    id: 'portrait_16_9',
    label: 'Tall',
    ratio: '9:16',
    width: 576,
    height: 1024,
    hint: 'Quick tall draft',
    preset: 'portrait_16_9',
  },
  square: {
    id: 'square',
    label: 'Square',
    ratio: '1:1',
    width: 512,
    height: 512,
    hint: 'Icon, quick test',
    preset: 'square',
  },
}

export const sizeGroups: { title: string; ids: SizeId[] }[] = [
  { title: 'Full HD', ids: ['full_hd_portrait', 'full_hd'] },
  { title: '2K', ids: ['2k_portrait', '2k_landscape', '2k_square', '2k_portrait_3_4'] },
  {
    title: 'Model presets',
    ids: [
      'square_hd',
      'landscape_4_3',
      'portrait_4_3',
      'landscape_16_9',
      'portrait_16_9',
      'square',
    ],
  },
]

export type ModelId = 'turbo' | 'dev' | 'pro'

export interface ModelInfo {
  id: ModelId
  endpoint: string
  /** The same model taking reference images (up to MAX_REFERENCES). */
  editEndpoint: string
  label: string
  hint: string
  /** fal list price in USD for one image of this many megapixels. */
  price: (megapixels: number) => number
  /** fal list price in USD per megapixel of reference images, on top. */
  inputRate: number
}

export const models: Record<ModelId, ModelInfo> = {
  turbo: {
    id: 'turbo',
    endpoint: 'fal-ai/flux-2/turbo',
    editEndpoint: 'fal-ai/flux-2/turbo/edit',
    inputRate: 0.008,
    label: 'Turbo',
    hint: 'Fastest, lowest cost',
    price: (mp) => 0.008 * mp,
  },
  dev: {
    id: 'dev',
    endpoint: 'fal-ai/flux-2',
    editEndpoint: 'fal-ai/flux-2/edit',
    inputRate: 0.012,
    label: 'Standard',
    hint: 'More detail',
    price: (mp) => 0.012 * mp,
  },
  pro: {
    id: 'pro',
    endpoint: 'fal-ai/flux-2-pro',
    editEndpoint: 'fal-ai/flux-2-pro/edit',
    inputRate: 0.015,
    label: 'Pro',
    hint: 'Best quality',
    // $0.03 for the first megapixel, $0.015 for each further one, rounded up.
    price: (mp) => 0.03 + 0.015 * Math.max(0, Math.ceil(mp) - 1),
  },
}

export const modelOrder: ModelId[] = ['turbo', 'dev', 'pro']

export type OutputFormat = 'png' | 'jpeg'

export interface PromptOptions {
  size: SizeId
  model: ModelId
  count: 1 | 2 | 3 | 4
  format: OutputFormat
  /** Empty for a random seed each time. */
  seed: string
}

export const defaultOptions: PromptOptions = {
  size: 'full_hd_portrait',
  model: 'turbo',
  count: 1,
  format: 'png',
  seed: '',
}

export const MAX_PROMPT = 2000

/** Cleans options loaded from storage: unknown values fall back to defaults. */
export function sanitizeOptions(value: unknown): PromptOptions {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<PromptOptions>
  return {
    size: v.size && v.size in sizes ? v.size : defaultOptions.size,
    model: v.model && v.model in models ? v.model : defaultOptions.model,
    count: [1, 2, 3, 4].includes(v.count as number) ? (v.count as PromptOptions['count']) : 1,
    format: v.format === 'jpeg' ? 'jpeg' : 'png',
    seed: typeof v.seed === 'string' && /^\d{0,10}$/.test(v.seed) ? v.seed : '',
  }
}

export function megapixels(size: SizePreset): number {
  return (size.width * size.height) / 1_000_000
}

/**
 * The request body for one image. Several images are several requests (FLUX.2
 * [pro] takes one image a request), each with the next seed when one is set.
 */
export function buildInput(
  prompt: string,
  options: PromptOptions,
  index: number,
  /** Reference images (data URIs or URLs), for the edit endpoints. */
  imageUrls: string[] = [],
) {
  const size = sizes[options.size]
  const seed = options.seed === '' ? undefined : Number(options.seed) + index
  return {
    prompt: prompt.trim(),
    image_size: size.preset ?? { width: size.width, height: size.height },
    output_format: options.format,
    ...(seed === undefined ? {} : { seed }),
    ...(imageUrls.length ? { image_urls: imageUrls.slice(0, MAX_REFERENCES) } : {}),
  }
}

/**
 * Reference images sent with the prompt. fal documents at most 4 for FLUX.2
 * Turbo and Standard edit (more are ignored); Pro states no limit, so all
 * three share 4.
 */
export const MAX_REFERENCES = 4

/** References are scaled down to this longest side before upload: smaller requests, lower cost. */
export const REFERENCE_MAX_SIDE = 2048

/** The endpoint for a run: the edit endpoint as soon as a reference is attached. */
export function endpointFor(model: ModelId, references: number): string {
  return references > 0 ? models[model].editEndpoint : models[model].endpoint
}

/** Upload size of a reference: longest side capped, aspect ratio kept, never larger. */
export function referenceSize(width: number, height: number, max = REFERENCE_MAX_SIDE) {
  const longest = Math.max(width, height)
  if (longest <= max) return { width, height }
  const scale = max / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

/**
 * What the references add to one image, at fal's list rate: the edit
 * endpoints bill the megapixels of input images too, and every image of a
 * run sends them all.
 */
export function referencesCost(model: ModelId, references: { width: number; height: number }[]) {
  const mp = references.reduce((sum, r) => sum + (r.width * r.height) / 1_000_000, 0)
  return models[model].inputRate * mp
}

/** "How many more can be attached", for the counter. */
export function referencesLeft(count: number) {
  return Math.max(0, MAX_REFERENCES - count)
}

/**
 * The part of a source image that fills the target frame when scaled to
 * cover it, centred: used when the model returns a slightly different size
 * (sides rounded to a multiple of 16) than the one asked for.
 */
export function coverCrop(
  sourceWidth: number,
  sourceHeight: number,
  width: number,
  height: number,
) {
  const scale = Math.max(width / sourceWidth, height / sourceHeight)
  const w = width / scale
  const h = height / scale
  return { x: (sourceWidth - w) / 2, y: (sourceHeight - h) / 2, width: w, height: h }
}

/** "a-neon-fox-in-the-rain-1234.png" */
export function fileNameFor(prompt: string, seed: number | undefined, format: OutputFormat) {
  const slug =
    prompt
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48)
      .replace(/-+$/, '') || 'image'
  return `${slug}${seed === undefined ? '' : `-${seed}`}.${format === 'jpeg' ? 'jpg' : 'png'}`
}

export const examplePrompts = [
  'A cosy reading nook by a rainy window at dusk, warm lamp light, film photo',
  'Isometric 3D illustration of a tiny floating island city, soft pastel colours',
  'Close-up portrait of a red fox in fresh snow, golden hour, shallow depth of field',
  'Minimal flat poster of a mountain sunrise, bold shapes, purple and orange',
]
