/**
 * Fashion Item Extraction: a photo of a person in, a flat lay of everything
 * they wear out, on a plain grey backdrop and without any text. Free of React
 * and network code, so the prompt, sizes and prices can be tested.
 */

import { type ModelId, models, referencesCost, type SizePreset } from '../prompt/options'

export const MAX_DETAILS = 500

export type Shape = '2:3' | '3:4' | '1:1'

export const shapes: Record<Shape, { label: string; ratio: number; hint: string }> = {
  '2:3': { label: '2:3', ratio: 2 / 3, hint: 'Poster' },
  '3:4': { label: '3:4', ratio: 3 / 4, hint: 'Portrait' },
  '1:1': { label: '1:1', ratio: 1, hint: 'Square post' },
}

export type Resolution = '1k' | 'hd' | '2k'

export const resolutions: Record<Resolution, { label: string; side: number; hint: string }> = {
  '1k': { label: '1K', side: 1024, hint: 'Quick test' },
  hd: { label: 'HD', side: 1536, hint: 'Balanced' },
  '2k': { label: '2K', side: 2048, hint: 'Sharpest' },
}

const roundTo16 = (value: number) => Math.max(16, Math.round(value / 16) * 16)

/** The result's size: the longest side is the resolution's, both sides multiples of 16. */
export function flatLaySize(shape: Shape, res: Resolution) {
  const side = resolutions[res].side
  const width = Math.min(side, roundTo16(side * shapes[shape].ratio))
  return {
    // Runs keep this; the id only has to be stable for display.
    id: 'full_hd',
    label: `${resolutions[res].label} ${shapes[shape].label}`,
    ratio: shapes[shape].label,
    width,
    height: side,
    hint: shapes[shape].hint,
  } satisfies SizePreset
}

/** One request: the result at the model's price, plus the photo sent to it. */
export function flatLayCost(
  model: ModelId,
  output: { width: number; height: number },
  photo: { width: number; height: number },
): number {
  return models[model].price(output) + referencesCost(model, [photo])
}

/**
 * The whole prompt. The model sees one image: the person. What matters most
 * comes first (a flat lay, no person, no text), then how items are found and
 * drawn, then the layout, then the backdrop and light.
 */
export function buildFlatLayPrompt(details = ''): string {
  const lines = [
    'Image 1 is a photo of a person. Make a new image: a top-down fashion flat lay (knolling) of the complete outfit this person wears, every item laid out separately, as a clean studio product photo. No person, no body, no face, no hands, no mannequin, no hangers.',
    'Include every item the person wears or carries as fashion, each exactly once: tops, outer layers, dresses, bottoms, shoes (always as a pair), socks if visible, hats, bags, belts, scarves, glasses or sunglasses, watches, jewellery (necklaces, bracelets, rings, earrings) and hair accessories. Leave out anything that is not fashion, such as phones, drinks or food. If there are several people, take the outfit of the main one, the largest and most central.',
    'Copy each item faithfully from image 1: the same type, cut, length, fit, colours, materials and texture, patterns, prints, graphics, logos, buttons, zips, stitching and hardware. Where the photo hides part of an item (behind an arm, the hair, a bag, or cut off by the frame), complete it plausibly in the same style. Do not add items that are not in image 1, and do not restyle, recolour or modernise anything.',
    'Show each garment whole, unfolded and neatly smoothed flat, seen from the front, with natural fabric folds and its true proportions to the other items: a shirt is larger than a cap, shoes are life-size next to the trousers. Tops and outer layers go in the upper part, bottoms below them, shoes and the bag at the sides, small accessories filling the gaps, in a balanced, editorial arrangement with even space between items. Nothing overlaps, and nothing touches or is cut off by the edges of the frame.',
    'The background is one seamless, plain, light neutral grey, evenly lit, with no texture, gradient, props, table or floor details. Soft, diffused studio light from above, with soft natural shadows under each item, sharp focus everywhere, true-to-life colours.',
    'Absolutely no text anywhere: no titles, captions, labels, item names, descriptions, numbers, arrows, lines, colour swatches, icons, signatures or watermarks. Only text or logos printed on the items themselves, as in image 1, may appear.',
  ]
  const extra = details.trim()
  if (extra) lines.push(`Also: ${extra}`)
  lines.push('Photorealistic, high-end e-commerce catalogue quality.')
  return lines.join('\n')
}
