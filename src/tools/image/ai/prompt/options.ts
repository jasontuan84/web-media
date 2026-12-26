/**
 * Prompt to Image settings, kept free of React and network code so they can
 * be tested. A size is a shape (9:16, 16:9, 1:1, 3:4, 4:3) at a resolution
 * (1K, HD, 2K): 1K is fal's image_size presets, HD is Full HD for the two
 * video shapes and a longest side of 1536 for the others, and 2K a longest
 * side of 2048, the most fal takes a side for the FLUX.2 models.
 */

import { isServiceId, type ServiceId } from '@/ai/connections'

export type SizeId =
  | 'full_hd'
  | 'full_hd_portrait'
  | '2k_portrait'
  | '2k_landscape'
  | '2k_square'
  | '2k_portrait_3_4'
  | '2k_landscape_4_3'
  | 'hd_square'
  | 'hd_portrait_3_4'
  | 'hd_landscape_4_3'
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
  '2k_landscape_4_3': {
    id: '2k_landscape_4_3',
    label: '2K Landscape',
    ratio: '4:3',
    width: 2048,
    height: 1536,
    hint: 'Sharp photo, print',
  },
  hd_square: {
    id: 'hd_square',
    label: 'HD Square',
    ratio: '1:1',
    width: 1536,
    height: 1536,
    hint: 'Sharp post',
  },
  hd_portrait_3_4: {
    id: 'hd_portrait_3_4',
    label: 'HD Portrait',
    ratio: '3:4',
    width: 1152,
    height: 1536,
    hint: 'Portrait photo',
  },
  hd_landscape_4_3: {
    id: 'hd_landscape_4_3',
    label: 'HD Landscape',
    ratio: '4:3',
    width: 1536,
    height: 1152,
    hint: 'Classic photo',
  },
  square_hd: {
    id: 'square_hd',
    label: '1K Square',
    ratio: '1:1',
    width: 1024,
    height: 1024,
    hint: 'Instagram post, avatar',
    preset: 'square_hd',
  },
  landscape_4_3: {
    id: 'landscape_4_3',
    label: '1K Landscape',
    ratio: '4:3',
    width: 1024,
    height: 768,
    hint: 'Classic photo',
    preset: 'landscape_4_3',
  },
  portrait_4_3: {
    id: 'portrait_4_3',
    label: '1K Portrait',
    ratio: '3:4',
    width: 768,
    height: 1024,
    hint: 'Portrait photo, print',
    preset: 'portrait_4_3',
  },
  landscape_16_9: {
    id: 'landscape_16_9',
    label: '1K 16:9',
    ratio: '16:9',
    width: 1024,
    height: 576,
    hint: 'Quick wide draft',
    preset: 'landscape_16_9',
  },
  portrait_16_9: {
    id: 'portrait_16_9',
    label: '1K 9:16',
    ratio: '9:16',
    width: 576,
    height: 1024,
    hint: 'Quick tall draft',
    preset: 'portrait_16_9',
  },
  // Not in the picker any more: kept so older runs and saved choices still read.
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

/** The picker's two choices: a shape, then how many pixels. */
export type Shape = '9:16' | '16:9' | '1:1' | '3:4' | '4:3'
export type SizeResolution = '1k' | 'hd' | '2k'

export const shapeOrder: Shape[] = ['9:16', '16:9', '1:1', '3:4', '4:3']

export const shapeNames: Record<Shape, string> = {
  '9:16': 'Tall: TikTok, Reels, Shorts',
  '16:9': 'Wide: desktop, YouTube, slides',
  '1:1': 'Square: post, avatar',
  '3:4': 'Portrait: poster, print',
  '4:3': 'Landscape: classic photo',
}

/** The same three as the other AI image tools. */
export const sizeResolutions: Record<SizeResolution, { label: string; hint: string }> = {
  '1k': { label: '1K', hint: 'Quick test' },
  hd: { label: 'HD', hint: 'Balanced' },
  '2k': { label: '2K', hint: 'Sharpest' },
}

export const sizeResolutionOrder: SizeResolution[] = ['1k', 'hd', '2k']

/** The size of each shape at each resolution. */
export const sizeGrid: Record<Shape, Record<SizeResolution, SizeId>> = {
  '9:16': { '1k': 'portrait_16_9', hd: 'full_hd_portrait', '2k': '2k_portrait' },
  '16:9': { '1k': 'landscape_16_9', hd: 'full_hd', '2k': '2k_landscape' },
  '1:1': { '1k': 'square_hd', hd: 'hd_square', '2k': '2k_square' },
  '3:4': { '1k': 'portrait_4_3', hd: 'hd_portrait_3_4', '2k': '2k_portrait_3_4' },
  '4:3': { '1k': 'landscape_4_3', hd: 'hd_landscape_4_3', '2k': '2k_landscape_4_3' },
}

/** Where a size sits in the picker. The old 512 square shows as the 1K square. */
export function sizeCell(id: SizeId): { shape: Shape; resolution: SizeResolution } {
  for (const shape of shapeOrder) {
    for (const resolution of sizeResolutionOrder) {
      if (sizeGrid[shape][resolution] === id) return { shape, resolution }
    }
  }
  return { shape: '1:1', resolution: '1k' }
}

export type ModelId =
  | 'turbo'
  | 'dev'
  | 'pro'
  | 'nano-banana'
  | 'nano-banana-pro'
  | 'nano-banana-3'
  | 'seedream'
  | 'gpt-image-2'
  | 'nano-banana-2.1'
  | 'nano-banana-2'
  | 'nano-banana-2-lite'
  | 'klein-9b'

export type ModelFamily = 'FLUX.2' | 'Nano Banana' | 'Seedream' | 'GPT Image'

/**
 * A model as OpenRouter offers it (its Images API): what it is called there,
 * which settings it takes, and how it is billed. Read from OpenRouter's model
 * list in December 2026.
 */
export interface OpenRouterModel {
  id: string
  /** How many reference images it takes. */
  maxImages: number
  /** The aspect ratios it takes: the nearest to the size asked for is sent. */
  ratios: string[]
  /** Takes a 1K, 2K or 4K resolution; without it the model picks about a megapixel. */
  resolution?: boolean
  /** The smallest resolution worth asking for. */
  minResolution?: '2K'
  /** Takes an output format. */
  format?: boolean
  /** Takes a seed. */
  seed?: boolean
  /** Sent as the quality, for models that have one: it fixes the cost. */
  quality?: 'medium'
  /** What an output image is billed by, and OpenRouter's list price in USD for one unit. */
  unit: 'token' | 'megapixel' | 'image'
  rate: number
  /**
   * The price of an output image in OpenRouter's model list when `rate` was
   * read (the list's own unit): a lower one there today is a promotion.
   */
  listed: number
  /** How many units one image of this size is. */
  units: (size: { width: number; height: number }) => number
}

/**
 * A model on Google's own Gemini API: its id there, what it takes, and how it
 * is billed. Everything is tokens: an image going in or coming out is a fixed
 * number of them, and thinking is billed as output text. From Google's price
 * list and image guide, December 2026. There is no free tier for image models.
 */
export interface GeminiModel {
  id: string
  /** How many reference images it takes. */
  maxImages: number
  /** The resolutions it takes; without any, it makes about a megapixel and takes none. */
  sizes?: ('1K' | '2K' | '4K')[]
  /** USD per token: text and images in, text and thinking out, image out. */
  rates: { input: number; text: number; image: number }
  /** Output tokens of one image of this size. */
  imageTokens: (size: { width: number; height: number }) => number
  /** Input tokens of one reference image. */
  inputTokens: number
  /** Thinking tokens of one image at the model's default level, an estimate. */
  thinkingTokens: number
}

/**
 * A model served by the local service (the `local_service` folder): an open
 * model running on this computer, through mflux on a Mac or diffusers on an
 * NVIDIA card. Nothing is billed.
 */
export interface LocalModel {
  /** The service's id for it, e.g. "flux2-klein-9b". */
  id: string
  /** How many reference images it takes. */
  maxImages: number
}

/** The resolution asked of a Gemini model for a size: the smallest it has that covers it. */
export function geminiSize(remote: GeminiModel, width: number, height: number) {
  if (!remote.sizes) return undefined
  const wanted = nanoResolution(width, height)
  const order = ['1K', '2K', '4K'] as const
  return (
    remote.sizes.find((size) => order.indexOf(size) >= order.indexOf(wanted)) ??
    remote.sizes[remote.sizes.length - 1]
  )
}

/**
 * How a model takes the size: FLUX.2 and Seedream take width and height;
 * Nano Banana takes an aspect ratio (and Pro and 3 a 1K, 2K or 4K resolution).
 */
export type Sizing = 'pixels' | 'ratio'

export interface ModelInfo {
  id: ModelId
  family: ModelFamily
  /** Short name inside its family, e.g. "Pro". */
  label: string
  /** Full name, e.g. "Nano Banana Pro". */
  name: string
  hint: string
  /** fal.ai's endpoint, or empty when fal.ai does not run this model here. */
  endpoint: string
  /** The same model taking reference images. */
  editEndpoint: string
  /** The same model on OpenRouter, when it is offered there. */
  openrouter?: OpenRouterModel
  /** The same model on Google's Gemini API, when it is offered there. */
  gemini?: GeminiModel
  /** The model on the local service, when that can serve it. */
  local?: LocalModel
  /**
   * How many images its edit endpoint takes. fal documents 4 for FLUX.2
   * Turbo and Standard, 10 for Seedream 4.5 and 14 references for Nano Banana
   * Pro; Nano Banana and FLUX.2 Pro state none, so they keep 4.
   */
  maxImages: number
  sizing: Sizing
  /** Seedream 4.5 makes nothing smaller than this many pixels: asked smaller, it is scaled up, then back down. */
  minPixels?: number
  /** fal list price in USD for one image of this size. */
  price: (size: { width: number; height: number }) => number
  /** fal list price in USD per megapixel of reference images, on top (0: included). */
  inputRate: number
  /**
   * Billed by tokens, not by image: the price is an estimate made from fal's
   * token rates, and fal's estimator, which prices tokens not images, is not
   * asked. The response carries the actual cost.
   */
  tokens?: true
}

const mpOf = (size: { width: number; height: number }) => (size.width * size.height) / 1_000_000

/**
 * Nano Banana 3's token prices on fal, in USD per token: input text and
 * images $1.764, output text and thinking $8.823, output image $35.294, per
 * million.
 */
export const NANO3_RATES = { input: 1.764e-6, text: 8.823e-6, image: 35.294e-6 }

/** Output tokens of one Nano Banana 3 image, by resolution (fal: 1,120 at 1K, 1,680 at 2K). */
export const NANO3_IMAGE_TOKENS = { '1K': 1120, '2K': 1680, '4K': 3780 } as const

/**
 * Thinking and text tokens of one image at the default medium thinking, an
 * estimate: fal's own 2K tests billed $0.068 to $0.073, about 1,000 to 1,500
 * text tokens over the image's.
 */
export const NANO3_THINKING_TOKENS = 1200

/** Input tokens of one reference image (Gemini's high media resolution) and of the prompt. */
export const NANO3_INPUT_TOKENS = { image: 1120, prompt: 600 }

/** Nano Banana Pro's and 3's resolution for a longest side: the smallest that covers it. */
export function nanoResolution(width: number, height: number): '1K' | '2K' | '4K' {
  const side = Math.max(width, height)
  return side <= 1024 ? '1K' : side <= 2048 ? '2K' : '4K'
}

/** The ratios Google's and most other image models take. */
const COMMON_RATIOS = ['21:9', '16:9', '3:2', '4:3', '5:4', '1:1', '4:5', '3:4', '2:3', '9:16']

/** Output tokens of one Nano Banana Pro image on Google's own pricing: 1,120 up to 2K, 2,000 at 4K. */
const NANO_PRO_IMAGE_TOKENS = { '1K': 1120, '2K': 1120, '4K': 2000 } as const

/** Output tokens of one Nano Banana 2 or 2.1 image on Google's pricing. */
const NANO2_IMAGE_TOKENS = { '1K': 1120, '2K': 1680, '4K': 2520 } as const

const resolutionOf = (size: { width: number; height: number }) =>
  nanoResolution(size.width, size.height)

export const models: Record<ModelId, ModelInfo> = {
  turbo: {
    id: 'turbo',
    family: 'FLUX.2',
    label: 'Turbo',
    name: 'FLUX.2 Turbo',
    hint: 'Fastest, lowest cost',
    endpoint: 'fal-ai/flux-2/turbo',
    editEndpoint: 'fal-ai/flux-2/turbo/edit',
    maxImages: 4,
    sizing: 'pixels',
    inputRate: 0.008,
    price: (size) => 0.008 * mpOf(size),
  },
  dev: {
    id: 'dev',
    family: 'FLUX.2',
    label: 'Standard',
    name: 'FLUX.2',
    hint: 'More detail',
    endpoint: 'fal-ai/flux-2',
    editEndpoint: 'fal-ai/flux-2/edit',
    maxImages: 4,
    sizing: 'pixels',
    inputRate: 0.012,
    price: (size) => 0.012 * mpOf(size),
  },
  pro: {
    id: 'pro',
    family: 'FLUX.2',
    label: 'Pro',
    name: 'FLUX.2 Pro',
    hint: 'Sharp, exact size',
    endpoint: 'fal-ai/flux-2-pro',
    editEndpoint: 'fal-ai/flux-2-pro/edit',
    maxImages: 4,
    sizing: 'pixels',
    inputRate: 0.015,
    // $0.03 for the first megapixel, $0.015 for each further one, rounded up.
    price: (size) => 0.03 + 0.015 * Math.max(0, Math.ceil(mpOf(size)) - 1),
    // OpenRouter takes only a ratio: the image is about a megapixel, scaled up after.
    openrouter: {
      id: 'black-forest-labs/flux.2-pro',
      maxImages: 8,
      ratios: COMMON_RATIOS.filter((ratio) => ratio !== '5:4'),
      format: true,
      seed: true,
      unit: 'megapixel',
      rate: 0.03,
      listed: 0.00000732421875,
      units: () => 1,
    },
  },
  'nano-banana': {
    id: 'nano-banana',
    family: 'Nano Banana',
    label: 'Standard',
    name: 'Nano Banana',
    hint: 'Good edits, low cost, about 1K',
    endpoint: 'fal-ai/nano-banana',
    editEndpoint: 'fal-ai/nano-banana/edit',
    maxImages: 4,
    sizing: 'ratio',
    inputRate: 0,
    price: () => 0.0398,
    openrouter: {
      id: 'google/gemini-2.5-flash-image',
      maxImages: 3,
      ratios: COMMON_RATIOS,
      unit: 'token',
      rate: 30e-6,
      listed: 0.00003,
      units: () => 1290,
    },
    gemini: {
      id: 'gemini-2.5-flash-image',
      maxImages: 3,
      rates: { input: 0.3e-6, text: 2.5e-6, image: 30e-6 },
      imageTokens: () => 1290,
      inputTokens: 258,
      thinkingTokens: 0,
    },
  },
  'nano-banana-pro': {
    id: 'nano-banana-pro',
    family: 'Nano Banana',
    label: 'Pro',
    name: 'Nano Banana Pro',
    hint: 'Best quality and likeness',
    endpoint: 'fal-ai/nano-banana-pro',
    editEndpoint: 'fal-ai/nano-banana-pro/edit',
    maxImages: 14,
    sizing: 'ratio',
    inputRate: 0,
    // $0.15 an image; 4K is billed double.
    price: (size) => (nanoResolution(size.width, size.height) === '4K' ? 0.3 : 0.15),
    openrouter: {
      id: 'google/gemini-3-pro-image',
      maxImages: 14,
      ratios: COMMON_RATIOS,
      resolution: true,
      unit: 'token',
      rate: 120e-6,
      listed: 0.00012,
      units: (size) => NANO_PRO_IMAGE_TOKENS[nanoResolution(size.width, size.height)],
    },
    gemini: {
      id: 'gemini-3-pro-image',
      maxImages: 14,
      sizes: ['1K', '2K', '4K'],
      rates: { input: 2e-6, text: 12e-6, image: 120e-6 },
      imageTokens: (size) => NANO_PRO_IMAGE_TOKENS[resolutionOf(size)],
      inputTokens: 560,
      thinkingTokens: 0,
    },
  },
  'nano-banana-3': {
    id: 'nano-banana-3',
    family: 'Nano Banana',
    label: '3',
    name: 'Nano Banana 3',
    hint: 'Newest, thinks before drawing, about $0.05 at 1K',
    endpoint: 'google/nano-banana-3',
    editEndpoint: 'google/nano-banana-3/edit',
    maxImages: 14,
    sizing: 'ratio',
    inputRate: 0,
    tokens: true,
    price: (size) =>
      NANO3_IMAGE_TOKENS[nanoResolution(size.width, size.height)] * NANO3_RATES.image +
      NANO3_THINKING_TOKENS * NANO3_RATES.text +
      NANO3_INPUT_TOKENS.prompt * NANO3_RATES.input,
    openrouter: {
      id: 'google/gemini-nano-banana-3',
      maxImages: 14,
      ratios: COMMON_RATIOS,
      resolution: true,
      unit: 'token',
      rate: 30e-6,
      listed: 0.00003,
      units: (size) => NANO3_IMAGE_TOKENS[nanoResolution(size.width, size.height)],
    },
    gemini: {
      id: 'gemini-nano-banana-3',
      maxImages: 14,
      sizes: ['1K', '2K', '4K'],
      rates: { input: 1.5e-6, text: 7.5e-6, image: 30e-6 },
      imageTokens: (size) => NANO3_IMAGE_TOKENS[resolutionOf(size)],
      inputTokens: NANO3_INPUT_TOKENS.image,
      thinkingTokens: NANO3_THINKING_TOKENS,
    },
  },
  seedream: {
    id: 'seedream',
    family: 'Seedream',
    label: '4.5',
    name: 'Seedream 4.5',
    hint: 'Detailed, flat price',
    endpoint: 'fal-ai/bytedance/seedream/v4.5/text-to-image',
    editEndpoint: 'fal-ai/bytedance/seedream/v4.5/edit',
    maxImages: 10,
    sizing: 'pixels',
    minPixels: 2560 * 1440,
    inputRate: 0,
    price: () => 0.04,
    openrouter: {
      id: 'bytedance-seed/seedream-4.5',
      maxImages: 14,
      ratios: COMMON_RATIOS,
      resolution: true,
      minResolution: '2K',
      seed: true,
      unit: 'image',
      rate: 0.04,
      listed: 0.00000958083832335329,
      units: () => 1,
    },
  },
  // On OpenRouter only. Billed by tokens: the counts are OpenAI's for medium
  // quality (about 1,056 for a square, 1,584 for the other shapes), an estimate.
  'gpt-image-2': {
    id: 'gpt-image-2',
    family: 'GPT Image',
    label: '2',
    name: 'GPT Image 2',
    hint: 'OpenAI’s model: strong with text and layouts',
    endpoint: '',
    editEndpoint: '',
    maxImages: 16,
    sizing: 'ratio',
    inputRate: 0,
    tokens: true,
    price: () => Number.NaN,
    openrouter: {
      id: 'openai/gpt-image-2',
      maxImages: 16,
      ratios: [...COMMON_RATIOS, '2:1', '1:2'],
      format: true,
      quality: 'medium',
      unit: 'token',
      rate: 30e-6,
      listed: 0.00003,
      units: (size) => (size.width === size.height ? 1056 : 1584),
    },
  },
  // On Google's Gemini API only.
  'nano-banana-2.1': {
    id: 'nano-banana-2.1',
    family: 'Nano Banana',
    label: '2.1',
    name: 'Nano Banana 2.1',
    hint: 'Fast and consistent, the same price as 3',
    endpoint: '',
    editEndpoint: '',
    maxImages: 14,
    sizing: 'ratio',
    inputRate: 0,
    tokens: true,
    price: () => Number.NaN,
    gemini: {
      id: 'gemini-nano-banana-2.1',
      maxImages: 14,
      sizes: ['1K', '2K', '4K'],
      rates: { input: 1.5e-6, text: 7.5e-6, image: 30e-6 },
      imageTokens: (size) => NANO2_IMAGE_TOKENS[resolutionOf(size)],
      inputTokens: 1120,
      thinkingTokens: NANO3_THINKING_TOKENS,
    },
  },
  'nano-banana-2': {
    id: 'nano-banana-2',
    family: 'Nano Banana',
    label: '2',
    name: 'Nano Banana 2',
    hint: 'The generation before: quick, costs more than 3',
    endpoint: '',
    editEndpoint: '',
    maxImages: 14,
    sizing: 'ratio',
    inputRate: 0,
    tokens: true,
    price: () => Number.NaN,
    gemini: {
      id: 'gemini-3.1-flash-image',
      maxImages: 14,
      sizes: ['1K', '2K', '4K'],
      rates: { input: 0.5e-6, text: 3e-6, image: 60e-6 },
      imageTokens: (size) => NANO2_IMAGE_TOKENS[resolutionOf(size)],
      inputTokens: 1120,
      thinkingTokens: 0,
    },
  },
  'nano-banana-2-lite': {
    id: 'nano-banana-2-lite',
    family: 'Nano Banana',
    label: '2 Lite',
    name: 'Nano Banana 2 Lite',
    hint: 'Fastest and cheapest, 1K, best with one photo',
    endpoint: '',
    editEndpoint: '',
    maxImages: 3,
    sizing: 'ratio',
    inputRate: 0,
    tokens: true,
    price: () => Number.NaN,
    gemini: {
      id: 'gemini-3.1-flash-lite-image',
      maxImages: 3,
      sizes: ['1K'],
      rates: { input: 0.25e-6, text: 1.5e-6, image: 30e-6 },
      imageTokens: () => 1120,
      inputTokens: 1120,
      thinkingTokens: 0,
    },
  },
  // On the local service only: the distilled 9B model, four steps, on this computer.
  'klein-9b': {
    id: 'klein-9b',
    family: 'FLUX.2',
    label: 'Klein 9B',
    name: 'FLUX.2 Klein 9B',
    hint: 'On this computer: free and private, a minute or more an image',
    endpoint: '',
    editEndpoint: '',
    maxImages: 4,
    sizing: 'pixels',
    inputRate: 0,
    price: () => Number.NaN,
    local: { id: 'flux2-klein-9b', maxImages: 4 },
  },
}

export const modelOrder: ModelId[] = [
  'nano-banana-3',
  'nano-banana-2.1',
  'nano-banana-pro',
  'nano-banana-2',
  'nano-banana-2-lite',
  'nano-banana',
  'pro',
  'dev',
  'turbo',
  'seedream',
  'gpt-image-2',
  'klein-9b',
]

/** Whether a service runs a model. */
export function runsOn(service: ServiceId, model: ModelId): boolean {
  if (service === 'fal') return models[model].endpoint !== ''
  if (service === 'local') return !!models[model].local
  return service === 'gemini' ? !!models[model].gemini : !!models[model].openrouter
}

/** The models a service runs, in the picker's order. */
export function modelsOn(service: ServiceId): ModelId[] {
  return modelOrder.filter((model) => runsOn(service, model))
}

/**
 * A model choice made for one service, moved to another: kept when it runs
 * there, else the recommended model, else the first the service runs (the
 * local service runs none of the cloud models).
 */
export function modelOn(service: ServiceId, model: ModelId): ModelId {
  if (runsOn(service, model)) return model
  return runsOn(service, RECOMMENDED_MODEL)
    ? RECOMMENDED_MODEL
    : (modelsOn(service)[0] ?? RECOMMENDED_MODEL)
}

/** How many reference images a model takes on a service. */
export function maxImagesOn(service: ServiceId, model: ModelId): number {
  return (
    (service === 'openrouter' && models[model].openrouter?.maxImages) ||
    (service === 'gemini' && models[model].gemini?.maxImages) ||
    (service === 'local' && models[model].local?.maxImages) ||
    models[model].maxImages
  )
}

/**
 * The service's list price in USD for one image of this size. `rate` is
 * OpenRouter's current price for one unit, when it has been read live.
 */
export function listPriceOn(
  service: ServiceId,
  model: ModelId,
  size: { width: number; height: number },
  rate?: number,
): number {
  // A model on this computer costs nothing to run.
  if (service === 'local') return models[model].local ? 0 : Number.NaN
  const remote = models[model].openrouter
  if (service === 'openrouter' && remote) return (rate ?? remote.rate) * remote.units(size)
  const google = models[model].gemini
  if (service === 'gemini' && google)
    return (
      google.imageTokens(size) * google.rates.image +
      google.thinkingTokens * google.rates.text +
      NANO3_INPUT_TOKENS.prompt * google.rates.input
    )
  return models[model].price(size)
}

/** The model each AI tool starts with: the best result, not the cheapest. */
export const RECOMMENDED_MODEL: ModelId = 'nano-banana-3'

/** The ratio nearest to a size's shape, of those a model takes (Nano Banana's by default). */
export function nearestRatio(width: number, height: number, ratios = COMMON_RATIOS): string {
  const target = Math.log(width / height)
  let best = '1:1'
  let gap = Number.POSITIVE_INFINITY
  for (const ratio of ratios) {
    const [w, h] = ratio.split(':').map(Number)
    const d = Math.abs(Math.log(w / h) - target)
    if (d < gap) {
      gap = d
      best = ratio
    }
  }
  return best
}

/** The size sent to a pixels model: Seedream's minimum met, shape kept, multiples of 16. */
export function requestSize(model: ModelId, width: number, height: number) {
  const min = models[model].minPixels
  if (!min || width * height >= min) return { width, height }
  const scale = Math.sqrt(min / (width * height))
  const up = (v: number) => Math.min(4096, Math.ceil((v * scale) / 16) * 16)
  return { width: up(width), height: up(height) }
}

/** One image to ask for, whatever the model. */
export interface ImageRequest {
  prompt: string
  width: number
  height: number
  /** fal size preset, for models that take one. */
  preset?: string
  format: OutputFormat
  seed?: number
  /** Reference images (data URIs or URLs), for the edit endpoints. */
  imageUrls?: string[]
}

/** The request body of one image, in the model's own terms. */
export function modelInput(model: ModelId, request: ImageRequest): Record<string, unknown> {
  const info = models[model]
  const { prompt, width, height, preset, format, seed, imageUrls = [] } = request
  const common = {
    prompt,
    ...(seed === undefined ? {} : { seed }),
    ...(imageUrls.length ? { image_urls: imageUrls.slice(0, info.maxImages) } : {}),
  }
  if (info.sizing === 'ratio') {
    return {
      ...common,
      aspect_ratio: nearestRatio(width, height),
      ...(model === 'nano-banana-pro' || model === 'nano-banana-3'
        ? { resolution: nanoResolution(width, height) }
        : {}),
      ...(model === 'nano-banana-3' ? { thinking_level: 'medium' } : {}),
      output_format: format,
      num_images: 1,
    }
  }
  if (model === 'seedream') {
    return { ...common, image_size: requestSize(model, width, height), num_images: 1 }
  }
  return {
    ...common,
    image_size: preset ?? { width, height },
    output_format: format,
  }
}

/** The request body of one image for OpenRouter's Images API: only the settings the model takes. */
export function openrouterInput(model: ModelId, request: ImageRequest): Record<string, unknown> {
  const remote = models[model].openrouter
  if (!remote) throw new Error(`${models[model].name} is not on OpenRouter.`)
  const { prompt, width, height, format, seed, imageUrls = [] } = request
  const resolution = nanoResolution(width, height)
  return {
    model: remote.id,
    prompt,
    n: 1,
    aspect_ratio: nearestRatio(width, height, remote.ratios),
    ...(remote.resolution
      ? {
          resolution:
            remote.minResolution && resolution === '1K' ? remote.minResolution : resolution,
        }
      : {}),
    ...(remote.format ? { output_format: format } : {}),
    ...(remote.quality ? { quality: remote.quality } : {}),
    ...(remote.seed && seed !== undefined ? { seed } : {}),
    ...(imageUrls.length
      ? {
          input_references: imageUrls
            .slice(0, remote.maxImages)
            .map((url) => ({ type: 'image_url', image_url: { url } })),
        }
      : {}),
  }
}

/** One image asked of the Gemini API: only the settings the model takes. */
export function geminiInput(model: ModelId, request: ImageRequest) {
  const remote = models[model].gemini
  if (!remote) throw new Error(`${models[model].name} is not on the Gemini API.`)
  const { prompt, width, height, imageUrls = [] } = request
  return {
    model: remote.id,
    prompt,
    images: imageUrls.slice(0, remote.maxImages),
    aspectRatio: nearestRatio(width, height),
    imageSize: geminiSize(remote, width, height),
  }
}

/** One image asked of the local service: it takes the size in pixels, a seed and a format. */
export function localInput(model: ModelId, request: ImageRequest) {
  const remote = models[model].local
  if (!remote) throw new Error(`${models[model].name} is not on the local service.`)
  const { prompt, width, height, format, seed, imageUrls = [] } = request
  return {
    model: remote.id,
    prompt,
    width,
    height,
    format,
    ...(seed === undefined ? {} : { seed }),
    ...(imageUrls.length ? { images: imageUrls.slice(0, remote.maxImages) } : {}),
  }
}

export type OutputFormat = 'png' | 'jpeg'

export interface PromptOptions {
  /** The service the run goes to; fal.ai when not set, as before there were two. */
  service?: ServiceId
  size: SizeId
  model: ModelId
  count: 1 | 2 | 3 | 4
  format: OutputFormat
  /** Empty for a random seed each time. */
  seed: string
  /** The model list the choice was made from: an older one gives way to the recommended model. */
  catalog?: number
}

/** Raised when the model list changes in a way every saved choice should start over from. */
export const MODEL_CATALOG = 3

export const defaultOptions: PromptOptions = {
  size: '2k_portrait',
  model: RECOMMENDED_MODEL,
  count: 1,
  format: 'png',
  seed: '',
  catalog: MODEL_CATALOG,
}

/** A saved model choice, or the recommended model when it is unknown or from an older list. */
export function savedModel(value: { model?: unknown; catalog?: unknown }): ModelId {
  return value.catalog === MODEL_CATALOG && typeof value.model === 'string' && value.model in models
    ? (value.model as ModelId)
    : RECOMMENDED_MODEL
}

export const MAX_PROMPT = 2000

/** Cleans options loaded from storage: unknown values fall back to defaults. */
export function sanitizeOptions(value: unknown): PromptOptions {
  const v = (value && typeof value === 'object' ? value : {}) as Partial<PromptOptions>
  return {
    ...(isServiceId(v.service) ? { service: v.service } : {}),
    size: v.size && v.size in sizes ? v.size : defaultOptions.size,
    model: savedModel(v),
    count: [1, 2, 3, 4].includes(v.count as number) ? (v.count as PromptOptions['count']) : 1,
    format: v.format === 'jpeg' ? 'jpeg' : 'png',
    seed: typeof v.seed === 'string' && /^\d{0,10}$/.test(v.seed) ? v.seed : '',
    catalog: MODEL_CATALOG,
  }
}

export function megapixels(size: SizePreset): number {
  return (size.width * size.height) / 1_000_000
}

/**
 * The request body for one image. Several images are several requests (FLUX.2
 * [pro] takes one image a request), each with the next seed when one is set.
 * In the model's own terms (see modelInput).
 */
export function buildInput(
  prompt: string,
  options: PromptOptions,
  index: number,
  /** Reference images (data URIs or URLs), for the edit endpoints. */
  imageUrls: string[] = [],
  /** The run's size when a tool sets one outside the presets. */
  size: SizePreset = sizes[options.size],
) {
  const seed = options.seed === '' ? undefined : Number(options.seed) + index
  return modelInput(options.model, {
    prompt: prompt.trim(),
    width: size.width,
    height: size.height,
    preset: size.preset,
    format: options.format,
    seed,
    imageUrls,
  })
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
export function referencesCost(
  model: ModelId,
  references: { width: number; height: number }[],
  service: ServiceId = 'fal',
) {
  // OpenRouter bills input images by tokens, a fraction of a cent each, or not at all;
  // on this computer nothing is billed.
  if (service === 'openrouter' || service === 'local') return 0
  // Google bills each input image as a fixed number of tokens, whatever its size.
  const google = models[model].gemini
  if (service === 'gemini')
    return google ? references.length * google.inputTokens * google.rates.input : 0
  // Nano Banana 3 bills each image as input tokens, whatever its size.
  if (model === 'nano-banana-3')
    return references.length * NANO3_INPUT_TOKENS.image * NANO3_RATES.input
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
