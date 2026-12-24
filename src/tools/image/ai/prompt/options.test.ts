import { describe, expect, it } from 'vitest'
import {
  buildInput,
  coverCrop,
  defaultOptions,
  endpointFor,
  fileNameFor,
  MAX_REFERENCES,
  MODEL_CATALOG,
  megapixels,
  models,
  nanoResolution,
  nearestRatio,
  RECOMMENDED_MODEL,
  referenceSize,
  referencesCost,
  referencesLeft,
  requestSize,
  sanitizeOptions,
  shapeOrder,
  sizeCell,
  sizeGrid,
  sizeResolutionOrder,
  sizes,
} from './options'
import { formatPrice, listPrice } from './prices'

describe('sizes', () => {
  it('defaults to 9:16 at 2K, as the other AI image tools', () => {
    expect(defaultOptions.size).toBe('2k_portrait')
    expect(sizeCell(defaultOptions.size)).toEqual({ shape: '9:16', resolution: '2k' })
    expect(sizes.full_hd_portrait).toMatchObject({ width: 1080, height: 1920, ratio: '9:16' })
  })

  it('stays within what FLUX.2 takes: 512 to 2048 a side', () => {
    for (const size of Object.values(sizes)) {
      expect(size.width).toBeGreaterThanOrEqual(512)
      expect(size.height).toBeLessThanOrEqual(2048)
    }
  })

  it('has every size once in the picker: five shapes at 1K, HD and 2K', () => {
    const ids = shapeOrder.flatMap((shape) => sizeResolutionOrder.map((r) => sizeGrid[shape][r]))
    expect(ids).toHaveLength(15)
    expect(new Set(ids).size).toBe(ids.length)
    // The old 512 square is kept for older runs, outside the picker.
    expect([...ids, 'square'].sort()).toEqual(Object.keys(sizes).sort())
  })

  it('keeps each shape across its resolutions, growing from 1K to 2K', () => {
    for (const shape of shapeOrder) {
      const [w, h] = shape.split(':').map(Number)
      const row = sizeResolutionOrder.map((r) => sizes[sizeGrid[shape][r]])
      for (const size of row) {
        expect(size.ratio).toBe(shape)
        expect(size.width / size.height).toBeCloseTo(w / h, 1)
        expect(size.width % 8).toBe(0)
        expect(size.height % 8).toBe(0)
      }
      expect(Math.max(row[0].width, row[0].height)).toBe(1024)
      expect(Math.max(row[2].width, row[2].height)).toBe(2048)
      expect(row[1].width * row[1].height).toBeGreaterThan(row[0].width * row[0].height)
      expect(row[2].width * row[2].height).toBeGreaterThan(row[1].width * row[1].height)
    }
  })

  it('finds a size in the picker, and changes one choice at a time', () => {
    expect(sizeCell('full_hd_portrait')).toEqual({ shape: '9:16', resolution: 'hd' })
    expect(sizeCell('2k_square')).toEqual({ shape: '1:1', resolution: '2k' })
    expect(sizeCell('square')).toEqual({ shape: '1:1', resolution: '1k' })
    const { resolution } = sizeCell('full_hd_portrait')
    expect(sizeGrid['16:9'][resolution]).toBe('full_hd')
  })
})

describe('buildInput', () => {
  it('sends Full HD as width and height, presets by name', () => {
    const flux = { ...defaultOptions, model: 'turbo' as const, size: 'full_hd_portrait' as const }
    expect(buildInput('  a fox ', flux, 0)).toEqual({
      prompt: 'a fox',
      image_size: { width: 1080, height: 1920 },
      output_format: 'png',
    })
    expect(buildInput('a fox', { ...flux, size: 'square_hd' }, 0).image_size).toBe('square_hd')
  })

  it('gives each image of a run the next seed', () => {
    const options = { ...defaultOptions, seed: '41' }
    expect(buildInput('x', options, 0).seed).toBe(41)
    expect(buildInput('x', options, 2).seed).toBe(43)
    expect(buildInput('x', defaultOptions, 1)).not.toHaveProperty('seed')
  })

  it('asks Nano Banana for a ratio, Pro also for a resolution, never for pixels', () => {
    const input = buildInput('x', { ...defaultOptions, model: 'nano-banana-pro' }, 0)
    expect(input).toMatchObject({ aspect_ratio: '9:16', resolution: '2K', output_format: 'png' })
    expect(input).not.toHaveProperty('image_size')
    const small = buildInput('x', { ...defaultOptions, model: 'nano-banana', size: 'square_hd' }, 0)
    expect(small).toMatchObject({ aspect_ratio: '1:1' })
    expect(small).not.toHaveProperty('resolution')
  })

  it('scales Seedream up to its minimum, keeping the shape', () => {
    const input = buildInput('x', { ...defaultOptions, model: 'seedream', size: 'square_hd' }, 0)
    const size = input.image_size as { width: number; height: number }
    expect(size.width).toBe(size.height)
    expect(size.width * size.height).toBeGreaterThanOrEqual(2560 * 1440)
    expect(requestSize('seedream', 2048, 2048)).toEqual({ width: 2048, height: 2048 })
  })

  it('picks the nearest ratio and the smallest resolution that covers the size', () => {
    expect(nearestRatio(1025, 1536)).toBe('2:3')
    expect(nearestRatio(1920, 1080)).toBe('16:9')
    expect(nanoResolution(1024, 768)).toBe('1K')
    expect(nanoResolution(1536, 2048)).toBe('2K')
    expect(nanoResolution(4096, 3000)).toBe('4K')
  })
})

describe('sanitizeOptions', () => {
  it('drops unknown or broken values', () => {
    expect(sanitizeOptions(null)).toEqual(defaultOptions)
    expect(defaultOptions.model).toBe(RECOMMENDED_MODEL)
    expect(
      sanitizeOptions({ size: 'huge', model: 'x', count: 9, format: 'gif', seed: '12a' }),
    ).toEqual(defaultOptions)
    const saved = { size: 'square', count: 3, format: 'jpeg', seed: '7', catalog: MODEL_CATALOG }
    expect(sanitizeOptions({ ...saved, model: 'pro' })).toEqual({ ...saved, model: 'pro' })
  })

  it('moves a choice saved from the old model list to the recommended model', () => {
    expect(sanitizeOptions({ model: 'turbo' }).model).toBe(RECOMMENDED_MODEL)
    expect(sanitizeOptions({ model: 'turbo', catalog: MODEL_CATALOG }).model).toBe('turbo')
  })
})

describe('prices', () => {
  it('follows fal list prices per megapixel', () => {
    expect(megapixels(sizes.square_hd)).toBeCloseTo(1.048576)
    expect(listPrice('turbo', 'full_hd')).toBeCloseTo(0.008 * 2.0736)
    expect(listPrice('dev', 'square_hd')).toBeCloseTo(0.012 * 1.048576)
    // Pro: $0.03 for the first megapixel, $0.015 for each further one, rounded up.
    expect(models.pro.price({ width: 512, height: 512 })).toBeCloseTo(0.03)
    expect(listPrice('pro', 'full_hd')).toBeCloseTo(0.06)
  })

  it('changes with the model: flat prices for Nano Banana and Seedream, 4K billed double', () => {
    expect(listPrice('nano-banana', 'full_hd')).toBeCloseTo(0.0398)
    expect(listPrice('nano-banana-pro', 'full_hd')).toBeCloseTo(0.15)
    expect(models['nano-banana-pro'].price({ width: 4096, height: 2304 })).toBeCloseTo(0.3)
    expect(listPrice('seedream', 'square')).toBeCloseTo(0.04)
    expect(referencesCost('nano-banana-pro', [{ width: 2048, height: 2048 }])).toBe(0)
    expect(referencesCost('pro', [{ width: 1000, height: 1000 }])).toBeCloseTo(0.015)
  })

  it('estimates Nano Banana 3 from fal’s token prices, by resolution', () => {
    // 1,120 image tokens at $35.294/M, 1,200 thinking tokens at $8.823/M, a 600-token prompt at $1.764/M.
    const at1K = 1120 * 35.294e-6 + 1200 * 8.823e-6 + 600 * 1.764e-6
    expect(models['nano-banana-3'].price({ width: 928, height: 1024 })).toBeCloseTo(at1K, 6)
    expect(at1K).toBeCloseTo(0.0512, 4)
    expect(models['nano-banana-3'].price({ width: 1536, height: 2048 })).toBeCloseTo(
      at1K + 560 * 35.294e-6,
      6,
    )
    expect(models['nano-banana-3'].price({ width: 4096, height: 2304 })).toBeCloseTo(
      at1K + 2660 * 35.294e-6,
      6,
    )
    // Each image sent is about 1,120 input tokens, whatever its size.
    expect(
      referencesCost('nano-banana-3', [
        { width: 2048, height: 2048 },
        { width: 640, height: 1024 },
      ]),
    ).toBeCloseTo(2 * 1120 * 1.764e-6, 8)
  })

  it('asks Nano Banana 3 for its resolution and medium thinking, and leaves it out of the estimator', () => {
    const input = buildInput('x', { ...defaultOptions, model: 'nano-banana-3', size: 'square' }, 0)
    expect(input).toMatchObject({ resolution: '1K', thinking_level: 'medium', num_images: 1 })
    expect(models['nano-banana-3'].tokens).toBe(true)
    expect(endpointFor('nano-banana-3', 1)).toBe('google/nano-banana-3/edit')
    expect(RECOMMENDED_MODEL).toBe('nano-banana-3')
  })

  it('formats cents with enough digits to compare', () => {
    expect(formatPrice(0.016589)).toBe('$0.017')
    expect(formatPrice(0.0021)).toBe('$0.0021')
    expect(formatPrice(0.06)).toBe('$0.060')
    expect(formatPrice(0.24)).toBe('$0.24')
  })
})

describe('coverCrop', () => {
  it('crops the centre when the model rounds 1080 to 1088', () => {
    const crop = coverCrop(1920, 1088, 1920, 1080)
    expect(crop).toEqual({ x: 0, y: 4, width: 1920, height: 1080 })
  })

  it('scales when only the size differs', () => {
    const crop = coverCrop(960, 540, 1920, 1080)
    expect(crop).toEqual({ x: 0, y: 0, width: 960, height: 540 })
  })
})

describe('fileNameFor', () => {
  it('makes a short, safe name from the prompt', () => {
    expect(fileNameFor('A Fox, in the Snow!', 1234, 'png')).toBe('a-fox-in-the-snow-1234.png')
    expect(fileNameFor('Phở bò Hà Nội', undefined, 'jpeg')).toBe('pho-bo-ha-noi.jpg')
    expect(fileNameFor('!!!', 1, 'png')).toBe('image-1.png')
  })
})

describe('reference images', () => {
  it('allows four, as fal documents for FLUX.2 edit', () => {
    expect(MAX_REFERENCES).toBe(4)
    expect(referencesLeft(0)).toBe(4)
    expect(referencesLeft(3)).toBe(1)
    expect(referencesLeft(6)).toBe(0)
  })

  it('switches to the edit endpoint once one is attached', () => {
    expect(endpointFor('turbo', 0)).toBe('fal-ai/flux-2/turbo')
    expect(endpointFor('turbo', 1)).toBe('fal-ai/flux-2/turbo/edit')
    expect(endpointFor('dev', 2)).toBe('fal-ai/flux-2/edit')
    expect(endpointFor('pro', 4)).toBe('fal-ai/flux-2-pro/edit')
  })

  it('sends them as image_urls, up to the model’s limit', () => {
    const urls = ['a', 'b', 'c', 'd', 'e']
    expect(buildInput('x', { ...defaultOptions, model: 'dev' }, 0, urls).image_urls).toEqual([
      'a',
      'b',
      'c',
      'd',
    ])
    // Nano Banana Pro takes up to 14.
    expect(buildInput('x', defaultOptions, 0, urls).image_urls).toHaveLength(5)
    expect(buildInput('x', defaultOptions, 0, [])).not.toHaveProperty('image_urls')
  })

  it('scales the longest side down to 2048, never up', () => {
    expect(referenceSize(4032, 3024)).toEqual({ width: 2048, height: 1536 })
    expect(referenceSize(3024, 4032)).toEqual({ width: 1536, height: 2048 })
    expect(referenceSize(800, 600)).toEqual({ width: 800, height: 600 })
  })

  it('adds their megapixels at the model’s input rate', () => {
    const refs = [
      { width: 2000, height: 1000 },
      { width: 1000, height: 1000 },
    ]
    expect(referencesCost('turbo', refs)).toBeCloseTo(0.008 * 3)
    expect(referencesCost('pro', refs)).toBeCloseTo(0.015 * 3)
    expect(referencesCost('dev', [])).toBe(0)
  })
})

describe('2K sizes', () => {
  it('use 2048 on the long side and sides fal keeps as they are', () => {
    for (const id of ['2k_portrait', '2k_landscape', '2k_square', '2k_portrait_3_4'] as const) {
      const { width, height } = sizes[id]
      expect(Math.max(width, height)).toBe(2048)
      expect(width % 16).toBe(0)
      expect(height % 16).toBe(0)
      expect(buildInput('x', { ...defaultOptions, model: 'pro', size: id }, 0).image_size).toEqual({
        width,
        height,
      })
    }
  })
})

describe('models on OpenRouter', () => {
  it('lists only what each service runs', async () => {
    const { modelsOn, modelOn } = await import('./options')
    expect(modelsOn('fal')).not.toContain('gpt-image-2')
    expect(modelsOn('openrouter')).toContain('gpt-image-2')
    expect(modelsOn('openrouter')).not.toContain('turbo')
    expect(modelOn('openrouter', 'turbo')).toBe('nano-banana-3')
    expect(modelOn('fal', 'gpt-image-2')).toBe('nano-banana-3')
    expect(modelOn('openrouter', 'seedream')).toBe('seedream')
  })

  it('sends only the settings a model takes', async () => {
    const { openrouterInput } = await import('./options')
    const request = {
      prompt: 'a fox',
      width: 1152,
      height: 2048,
      format: 'jpeg' as const,
      seed: 7,
      imageUrls: ['data:a', 'data:b'],
    }
    expect(openrouterInput('nano-banana-3', request)).toEqual({
      model: 'google/gemini-nano-banana-3',
      prompt: 'a fox',
      n: 1,
      aspect_ratio: '9:16',
      resolution: '2K',
      input_references: [
        { type: 'image_url', image_url: { url: 'data:a' } },
        { type: 'image_url', image_url: { url: 'data:b' } },
      ],
    })
    const flux = openrouterInput('pro', { ...request, imageUrls: [] })
    expect(flux).toEqual({
      model: 'black-forest-labs/flux.2-pro',
      prompt: 'a fox',
      n: 1,
      aspect_ratio: '9:16',
      output_format: 'jpeg',
      seed: 7,
    })
    // Seedream makes nothing smaller than 2K.
    expect(openrouterInput('seedream', { ...request, width: 768, height: 1024 }).resolution).toBe(
      '2K',
    )
    expect(() => openrouterInput('turbo', request)).toThrow()
  })

  it('prices by the unit OpenRouter bills', async () => {
    const { listPriceOn } = await import('./options')
    const size = { width: 2048, height: 2048 }
    expect(listPriceOn('openrouter', 'seedream', size)).toBe(0.04)
    expect(listPriceOn('openrouter', 'nano-banana-3', size)).toBeCloseTo(1680 * 30e-6)
    // A live rate of zero is a free run.
    expect(listPriceOn('openrouter', 'seedream', size, 0)).toBe(0)
    expect(listPriceOn('fal', 'seedream', size)).toBe(0.04)
  })
})
