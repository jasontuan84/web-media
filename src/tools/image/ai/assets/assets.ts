/**
 * Saved images: everything this browser keeps that can be used again as an
 * input. The results of every AI image tool's projects, the photos those runs
 * were sent with, and your own poses and expressions. Read on request, never
 * copied: picking one prepares it like a file chosen from the computer.
 */

import { getAll } from '@/ai/projects/db'
import type { Project } from '@/ai/projects/store'
import { allCustomRefs } from '../character/customRefs'
import type { SavedGeneration } from '../prompt/generations'

export type AssetKind = 'result' | 'photo' | 'pose' | 'expression'

export interface Asset {
  /** Unique in the list. */
  id: string
  kind: AssetKind
  blob: Blob
  /** A file name for it, with an extension. */
  name: string
  /** What it is: the run's title or prompt, the reference's role, the pose's name. */
  label: string
  /** The project it is kept in, and its tool; none for poses and expressions. */
  project?: { id: string; name: string; tool: string }
  at: number
}

export const assetKinds: Record<AssetKind, { label: string; hint: string }> = {
  result: { label: 'Results', hint: 'Images made by the AI image tools, newest first' },
  photo: { label: 'Photos used', hint: 'Images the runs were sent with: your uploads' },
  pose: { label: 'My poses', hint: 'Poses saved in Character Create or from Clone Pose' },
  expression: {
    label: 'My expressions',
    hint: 'Expressions saved in Character Create or from Clone Expression',
  },
}

const extensionOf = (blob: Blob) =>
  blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png'

const safe = (text: string) =>
  text
    .replace(/[\\/:*?"<>|\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40) || 'image'

/** Every saved image, newest first. */
export async function loadAssets(): Promise<Asset[]> {
  const [projects, runs, refs] = await Promise.all([
    getAll<Project>('projects'),
    getAll<SavedGeneration>('generations'),
    allCustomRefs().catch(() => []),
  ])
  const byId = new Map(projects.map((p) => [p.id, p]))
  const out: Asset[] = []
  // The same photo sent with many runs shows once.
  const seenPhotos = new Set<string>()
  for (const run of runs) {
    const p = byId.get(run.projectId)
    if (!p) continue
    const project = { id: p.id, name: p.name, tool: p.tool }
    const label = (run.title ?? run.prompt ?? '').trim() || p.name
    run.slots.forEach((slot, i) => {
      if (slot.status !== 'done' || !slot.blob) return
      out.push({
        id: `r:${run.id}:${i}`,
        kind: 'result',
        blob: slot.blob,
        name: `${safe(label)}-${i + 1}.${extensionOf(slot.blob)}`,
        label: slot.note ? `${label} · ${slot.note}` : label,
        project,
        at: run.startedAt,
      })
    })
    run.references.forEach((ref, i) => {
      if (!ref.blob) return
      const key = `${ref.name}:${ref.blob.size}`
      if (seenPhotos.has(key)) return
      seenPhotos.add(key)
      out.push({
        id: `p:${run.id}:${i}`,
        kind: 'photo',
        blob: ref.blob,
        name: ref.name || `photo.${extensionOf(ref.blob)}`,
        label: ref.role ? `${ref.role} · ${ref.name}` : ref.name,
        project,
        at: run.startedAt,
      })
    })
  }
  for (const ref of refs)
    out.push({
      id: `c:${ref.id}`,
      kind: ref.kind === 'pose' ? 'pose' : 'expression',
      blob: ref.blob,
      name: `${safe(ref.label)}.${extensionOf(ref.blob)}`,
      label: `${ref.label} · ${ref.gender}`,
      at: ref.createdAt,
    })
  return out.sort((a, b) => b.at - a.at)
}

/** A saved image as a file, to prepare like one chosen from the computer. */
export function assetFile(asset: Asset): File {
  return new File([asset.blob], asset.name, { type: asset.blob.type || 'image/png' })
}
