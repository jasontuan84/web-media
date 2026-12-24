import type { ServiceId } from '@/ai/connections'
/**
 * Fashion Item Extraction: a photo of a person in, their whole outfit out,
 * either laid out flat from above (a flat lay) or worn by a plain white
 * mannequin on a grey studio backdrop, without any text. Free of React and
 * network code, so the prompts, sizes and prices can be tested.
 */

import { type Gender, genders, MANNEQUIN_SIZE } from '../pose/recipe'
import { listPriceOn, type ModelId, referencesCost, type SizePreset } from '../prompt/options'
import { bodyProportions, DEFAULT_HEIGHTS, type Proportions } from '../remix/body'

export type { Gender } from '../pose/recipe'
export { genders } from '../pose/recipe'

/** How the outfit is shown: laid out flat, or worn by a mannequin. */
export type Mode = 'mannequin' | 'flatlay'

export const modes: Record<Mode, { label: string; hint: string }> = {
  mannequin: { label: 'On a mannequin', hint: 'Worn by a white mannequin' },
  flatlay: { label: 'Flat lay', hint: 'Laid out flat, from above' },
}

export const DEFAULT_MODE: Mode = 'mannequin'

/**
 * The mannequin's height. A picture framed full body gives the model no
 * scale, so the height is shown as proportions: the mannequin image sent is
 * drawn at the head lengths, leg length and shoulders of an adult that tall
 * (remix/body.ts), and the prompt says them too. Tall fashion-model
 * defaults, so the outfit reads as on a runway figure.
 */
export { DEFAULT_HEIGHTS } from '../remix/body'
export const MIN_MANNEQUIN_CM = 140
export const MAX_MANNEQUIN_CM = 210

/** A height as saved, checked: a whole number of cm in range, else the gender's default. */
export function cleanHeight(value: unknown, gender: Gender): number {
  const n = typeof value === 'string' ? Number(value.replace(',', '.')) : value
  return typeof n === 'number' &&
    Number.isFinite(n) &&
    n >= MIN_MANNEQUIN_CM &&
    n <= MAX_MANNEQUIN_CM
    ? Math.round(n)
    : DEFAULT_HEIGHTS[gender]
}

/** Both genders' heights as saved, checked. */
export function cleanHeights(value: unknown): Record<Gender, number> {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  return { female: cleanHeight(v.female, 'female'), male: cleanHeight(v.male, 'male') }
}

/** An adult mannequin's proportions at a height. */
export const mannequinProportions = (cm: number, gender: Gender): Proportions =>
  bodyProportions(cm, gender)

/** A run's title: what it shows the outfit on. */
export const titleFor = (mode: Mode, gender: Gender) =>
  mode === 'mannequin'
    ? `Outfit on a ${genders[gender].label.toLowerCase()} mannequin`
    : 'Fashion flat lay'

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

/** The mannequin result's size: the mannequin photo's shape, its longest side the resolution's. */
export function mannequinSize(res: Resolution) {
  const side = resolutions[res].side
  const width = roundTo16((side * MANNEQUIN_SIZE.width) / MANNEQUIN_SIZE.height)
  return {
    id: 'full_hd',
    label: `${resolutions[res].label} mannequin`,
    ratio: '5:8',
    width,
    height: side,
    hint: 'Full body',
  } satisfies SizePreset
}

/** The result's size for a mode: the mannequin keeps its own shape. */
export function extractSize(mode: Mode, shape: Shape, res: Resolution) {
  return mode === 'mannequin' ? mannequinSize(res) : flatLaySize(shape, res)
}

/** One request: the result at the model's price, plus the photo sent to it. */
export function flatLayCost(
  model: ModelId,
  output: { width: number; height: number },
  photo: { width: number; height: number },
  service: ServiceId = 'fal',
): number {
  return listPriceOn(service, model, output) + referencesCost(model, [photo], service)
}

/** One request: the result at the model's price, plus the mannequin and the photo sent to it. */
export function extractCost(
  mode: Mode,
  model: ModelId,
  output: { width: number; height: number },
  photo: { width: number; height: number },
  service: ServiceId = 'fal',
): number {
  if (mode === 'flatlay') return flatLayCost(model, output, photo)
  return (
    listPriceOn(service, model, output) + referencesCost(model, [MANNEQUIN_SIZE, photo], service)
  )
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

/* On a mannequin. Two steps, as Clone Pose: a vision model reads the outfit
 * into a list of items, then the edit prompt dresses the mannequin of image 1
 * in them, with the photo as image 2. The template follows a hand-written
 * prompt that worked: each item with its colour, fabric, cut and how it is
 * worn, sides named as sides of the frame, what to keep from the mannequin
 * photo, and what not to bring over from the photo. */

/** The slots of an outfit, in the order the prompt lists them. */
export const itemRoles = [
  'Outer layer',
  'Dress',
  'Top',
  'Inner top',
  'Bottom',
  'Visible under-layer',
  'Hosiery',
  'Shoes',
  'Bag',
  'Hat',
  'Glasses',
  'Jewelry',
  'Watch',
  'Belt',
  'Scarf',
  'Gloves',
  'Hair accessory',
  'Other',
] as const

export type ItemRole = (typeof itemRoles)[number]

export interface OutfitItem {
  role: ItemRole
  /** "heather grey fleece zip-up hoodie, oversized, worn open, …". */
  text: string
}

/** What the vision model reads from the photo. */
export interface OutfitReading {
  /** "the woman": who wears the outfit. */
  subject: string
  items: OutfitItem[]
  /** Things held that are not fashion: "phone", "coffee cup". */
  handheld: string[]
  /** The photo's setting, short nouns: "brick wall", "gate", "street". */
  background: string[]
  /** A bag is carried in the hand: the mannequin's hand may hold it. */
  bagInHand: boolean
  /** "Grey fleece hoodie and mini skirt": shown on the result. */
  label: string
}

export const OUTFIT_PROMPT = `You write the variable parts of an image-edit prompt that dresses a plain standing mannequin in the complete outfit the main person in this photo wears. Look carefully and answer with one JSON object only, no markdown, with these keys:

"subject": who wears the outfit, as "the woman", "the young man", "the girl".
"items": a list with one entry per item the person wears or carries as fashion, each {"role": ..., "text": ...}. "role" is one of: ${itemRoles.map((r) => `"${r}"`).join(', ')}. Use "Top" for a single top and "Inner top" for a top worn under an outer layer; "Visible under-layer" for a lining, slip or shorts showing below a hem; "Hosiery" for socks, tights or stockings. "text" describes the item so it can be copied exactly, without the subject: colour + fabric + garment type, then fit and length, then how it is worn (open or closed, tucked or untucked, sleeves rolled, slipped off a shoulder), then details (neckline, straps, collar, buttons, zips, drawstrings, cuffs, hem, lace, trim, prints, logos, hardware). Name sides only as "the left side of the frame" or "the right side of the frame", never the person's own left or right. For a bag say how it is carried and exactly where it hangs (for example "worn on the shoulder on the right side of the frame, hanging at the hip"). Shoes always as a pair. Complete parts hidden by the pose or the frame plausibly; never write unknown. Leave out items that are not there.
"handheld": a list of objects held or carried that are not fashion, for example ["phone", "coffee cup"]; [] when none.
"background": a list of short nouns for the setting and anything else in the photo that must not come over, for example ["brick wall", "gate", "street", "car"].
"bagInHand": true only when a bag is held in the hand rather than worn on the shoulder, body or back.
"label": three to six words naming the outfit, for example "Grey fleece hoodie and mini skirt".

Example answer:
{"subject":"the woman","items":[{"role":"Outer layer","text":"heather grey fleece zip-up hoodie, oversized, worn open, slipped off the shoulder on the right side of the frame and sitting on the shoulder on the left side of the frame, with ribbed cuffs and hem"},{"role":"Inner top","text":"white fitted ribbed camisole with thin straps, lace-trimmed neckline and hem, and a front row of small snap buttons, with the lowest part falling open in a small notch at the hem"},{"role":"Bottom","text":"matching heather grey fleece mini skirt with a drawstring waist and the drawstrings hanging down at the front"},{"role":"Jewelry","text":"delicate silver necklace with a small pendant"},{"role":"Bag","text":"black leather bag with silver zippers and hardware, hanging at the hip on the right side of the frame"},{"role":"Shoes","text":"white lace-up leather sneakers with white laces"}],"handheld":["phone"],"background":["brick wall","gate","street"],"bagInHand":false,"label":"Grey fleece hoodie and mini skirt"}`

const clean = (value: unknown, max: number) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : ''

const words = (value: unknown, max: number) =>
  Array.isArray(value)
    ? value
        .map((v) => clean(v, 80))
        .filter(Boolean)
        .slice(0, max)
    : []

/** The vision model's answer, checked; undefined when it lists no item. */
export function parseOutfit(answer: string): OutfitReading | undefined {
  const start = answer.indexOf('{')
  const end = answer.lastIndexOf('}')
  if (start < 0 || end <= start) return undefined
  try {
    const v = JSON.parse(answer.slice(start, end + 1))
    const items: OutfitItem[] = (Array.isArray(v.items) ? v.items : [])
      .map((item: { role?: unknown; text?: unknown }) => {
        const role = itemRoles.find((r) => r.toLowerCase() === clean(item?.role, 30).toLowerCase())
        const text = clean(item?.text, 400).replace(/\.$/, '')
        return text ? { role: role ?? 'Other', text } : undefined
      })
      .filter(Boolean)
      .slice(0, 16)
    if (!items.length) return undefined
    // Listed in the prompt's order: layers first, accessories last.
    items.sort((a, b) => itemRoles.indexOf(a.role) - itemRoles.indexOf(b.role))
    return {
      subject: clean(v.subject, 60) || 'the person',
      items,
      handheld: words(v.handheld, 8),
      background: words(v.background, 12),
      bagInHand: v.bagInHand === true,
      label: clean(v.label, 60).replace(/\.$/, '') || 'Outfit',
    }
  } catch {
    return undefined
  }
}

/** The note on a mannequin result: the outfit's name and the height, "Grey hoodie look · 175 cm". */
export const noteOfOutfit = (reading: OutfitReading | undefined, cm: number) =>
  reading ? `${reading.label} · ${cm} cm` : `${cm} cm`

/**
 * The edit prompt: the reading in the fixed template. Image 1 is the
 * mannequin to dress, image 2 the photo of the person. Without a reading the
 * outfit is left to the image, in the same template.
 */
export function buildMannequinPrompt(
  gender: Gender,
  details = '',
  reading?: OutfitReading,
  cm: number = DEFAULT_HEIGHTS[gender],
): string {
  const subject = reading?.subject ?? 'the person'
  const shoes = reading ? reading.items.some((i) => i.role === 'Shoes') : true
  const p = mannequinProportions(cm, gender)
  const lines = [
    `Edit the first image: dress the glossy white faceless ${genders[gender].proportions} mannequin in the complete outfit worn by ${subject} in the second image.`,
    `The mannequin is ${cm} cm tall, shown through its proportions exactly as drawn in the first image: about ${p.heads} head lengths tall, legs (floor to crotch) about ${Math.round(p.legShare * 100)}% of its height. Size every garment for this ${cm} cm figure, so each hem, sleeve and strap falls at the same place on the body as in the second image.`,
  ]
  if (reading) {
    lines.push(
      'Outfit to copy exactly from the second image, matching colors, fabric, cut, proportions and details:',
      ...reading.items.map((item) => {
        const bag = item.role === 'Bag' && !reading.bagInHand ? ', not held in the hand' : ''
        return `- ${item.role}: ${item.text}${bag}.`
      }),
    )
  } else {
    lines.push(
      'Outfit to copy exactly from the second image, matching colors, fabric, cut, proportions and details: every garment, the shoes and every accessory the person wears, each worn the same way (open or closed, tucked or untucked, on which shoulder), with sides named as in the frame. Do not add any item that is not in the second image.',
    )
  }
  lines.push(
    `Keep from the first image: the same mannequin with its smooth faceless egg-shaped head, glossy white surface, joint seams, its exact body proportions and height, straight standing pose with arms relaxed at its sides, full-body front framing, camera angle, the seamless grey studio backdrop and the soft studio lighting. The clothes drape naturally over the mannequin's body with realistic folds and contact shadows, ${shoes ? 'and the shoes stand firmly on the grey floor with a soft shadow' : 'and the bare feet stand on the grey floor as in the first image, with a soft shadow'}.`,
  )
  const never = [
    'hair',
    'face',
    'human skin',
    ...(reading?.handheld ?? []),
    ...(reading?.background ?? ['the original background']),
    'text',
    'logo overlay',
    'watermark',
  ]
  lines.push(
    `Take only the clothing and accessories from the second image. No ${[...new Set(never.map((n) => n.toLowerCase()))].join(', ')}.`,
  )
  const extra = details.trim()
  if (extra) lines.push(`Also: ${extra}`)
  lines.push('Photorealistic product photography.')
  return lines.join('\n')
}
