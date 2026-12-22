/**
 * Saved images: everything this browser keeps that can be used again as an
 * input. The images of the Gallery, one list per gallery, and your own poses
 * and expressions from Character Create. Read on request, never copied:
 * picking one prepares it like a file chosen from the computer.
 */

import {
  categoryPath,
  type GalleryCategory,
  type GalleryKind,
  galleries,
  galleryOrder,
} from '@/gallery/model'
import { allGalleryItems, type GalleryItem, galleryCategories } from '@/gallery/store'
import { allCustomRefs, type LoadedRef } from '../character/customRefs'

export type AssetKind = GalleryKind | 'my-pose' | 'my-expression'

export interface Asset {
  /** Unique in the list. */
  id: string
  kind: AssetKind
  blob: Blob
  /** A file name for it, with an extension. */
  name: string
  /** What it is: the image's name, the pose's name. */
  label: string
  /** Its category in the gallery ("Top / Sub"); none outside the Gallery or in no category. */
  category?: string
  at: number
}

export const assetKinds: Record<AssetKind, { label: string; hint: string }> = {
  ...(Object.fromEntries(
    galleryOrder.map((kind) => [kind, { label: galleries[kind].name, hint: galleries[kind].hint }]),
  ) as Record<GalleryKind, { label: string; hint: string }>),
  'my-pose': { label: 'My poses', hint: 'Poses saved in Character Create or from Clone Pose' },
  'my-expression': {
    label: 'My expressions',
    hint: 'Expressions saved in Character Create or from Clone Expression',
  },
}

export const assetKindOrder: AssetKind[] = [...galleryOrder, 'my-pose', 'my-expression']

const extensionOf = (blob: Blob) =>
  blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'

const safe = (text: string) =>
  text
    .replace(/[\\/:*?"<>|\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40) || 'image'

/** The Gallery's items and the custom poses and expressions as one list, newest first. */
export function toAssets(
  items: GalleryItem[],
  categories: GalleryCategory[],
  refs: LoadedRef[],
): Asset[] {
  const out: Asset[] = items.map((item) => ({
    id: `g:${item.id}`,
    kind: item.gallery,
    blob: item.blob,
    name: `${safe(item.name)}.${extensionOf(item.blob)}`,
    label: item.name,
    ...(item.categoryId ? { category: categoryPath(categories, item.categoryId) } : {}),
    at: item.createdAt,
  }))
  for (const ref of refs)
    out.push({
      id: `c:${ref.id}`,
      kind: ref.kind === 'pose' ? 'my-pose' : 'my-expression',
      blob: ref.blob,
      name: `${safe(ref.label)}.${extensionOf(ref.blob)}`,
      label: `${ref.label} · ${ref.gender}`,
      at: ref.createdAt,
    })
  return out.sort((a, b) => b.at - a.at)
}

/** Every saved image, newest first. */
export async function loadAssets(): Promise<Asset[]> {
  const [items, categories, refs] = await Promise.all([
    allGalleryItems(),
    galleryCategories(),
    allCustomRefs().catch(() => []),
  ])
  return toAssets(items, categories, refs)
}

/** A saved image as a file, to prepare like one chosen from the computer. */
export function assetFile(asset: Asset): File {
  return new File([asset.blob], asset.name, { type: asset.blob.type || 'image/png' })
}
