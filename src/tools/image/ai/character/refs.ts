import type { BodyGender } from '../remix/body'
import manifest from './refs.json'

/*
 * The pose and expression reference sheets, cut into one image per pose or
 * face by scripts/slice-character-sheets.mjs: white mannequins, a list for
 * women and one for men. The picked image goes to the model with the prompt,
 * which copies the pose or the face from it.
 */

export type RefKind = 'pose' | 'expression'

/** What a pose rests on: nothing (standing), a chair, a cube seat or the floor. */
export type Seat = 'none' | 'chair' | 'block' | 'floor'

/** One sheet: a set of poses or faces. */
export interface RefSet {
  id: string
  label: string
  seat?: Seat
  /** Each cell's seat, cell 1 first, where a sheet mixes them; over seat. */
  seats?: Seat[]
  /** The size of each cell image, in pixels. */
  size: [number, number]
  /** Each cell's label, cell 1 first. */
  items: string[]
  /** Each cell's pose or face in words, every part named, sent to the model. */
  details: string[]
}

/**
 * How a cell's words start when their left and right are the figure's own:
 * the women's newer sheets are described that way, the others as seen in the
 * picture.
 */
export const OWN_SIDES = "Left and right are the figure's own."

/** The set of the user's own images, after the sheets. */
export const CUSTOM_SET = 'custom'

/** A picked cell. Numbers count from 1, as on the sheet. */
export interface RefPick {
  gender: BodyGender
  set: string
  n: number
  label: string
  /** The user's own image instead of a sheet cell (set is CUSTOM_SET, n is 0). */
  custom?: { id: string; width: number; height: number }
  /** The cell's pose or face in words; a custom image has them when saved from a clone. */
  detail?: string
}

export interface PosePick extends RefPick {
  seat: Seat
}

const sheets = manifest as Record<BodyGender, Record<RefKind, RefSet[]>>

export function refSets(gender: BodyGender, kind: RefKind): RefSet[] {
  return sheets[gender][kind]
}

function findSet(kind: RefKind, pick: Pick<RefPick, 'gender' | 'set'>): RefSet | undefined {
  return sheets[pick.gender]?.[kind]?.find((s) => s.id === pick.set)
}

/** The image of a cell: the full one for the model, or the small one for the picker. */
export function refUrl(kind: RefKind, pick: Omit<RefPick, 'label'>, thumb = false): string {
  const name = `${pick.set}-${String(pick.n).padStart(2, '0')}`
  return `/character-refs/${pick.gender}/${kind}/${name}${thumb ? '.thumb' : ''}.webp`
}

/** The cell's size, for the price of the images sent. */
export function refSize(kind: RefKind, pick: RefPick): { width: number; height: number } {
  if (pick.custom) return { width: pick.custom.width, height: pick.custom.height }
  const [width, height] = findSet(kind, pick)?.size ?? [480, 538]
  return { width, height }
}

export function pickPose(gender: BodyGender, set: string, n: number): PosePick | undefined {
  const s = findSet('pose', { gender, set })
  const label = s?.items[n - 1]
  if (!s || !label) return undefined
  const seat = s.seats?.[n - 1] ?? s.seat ?? 'none'
  return { gender, set, n, label, seat, detail: s.details[n - 1] }
}

export function pickExpression(gender: BodyGender, set: string, n: number): RefPick | undefined {
  const s = findSet('expression', { gender, set })
  const label = s?.items[n - 1]
  return s && label ? { gender, set, n, label, detail: s.details[n - 1] } : undefined
}

/** "Chair · Arm on backrest". */
export function pickTitle(kind: RefKind, pick: RefPick): string {
  if (pick.custom) return `Custom · ${pick.label}`
  const s = findSet(kind, pick)
  return s && kind === 'pose' ? `${s.label} · ${pick.label}` : pick.label
}

/**
 * A pick as the sheets have it now: a pick saved in an older project lacks
 * the words added since. A custom pick stays as it is.
 */
export function freshPick<T extends RefPick>(kind: RefKind, pick: T): T {
  if (pick.custom) return pick
  const now =
    kind === 'pose'
      ? pickPose(pick.gender, pick.set, pick.n)
      : pickExpression(pick.gender, pick.set, pick.n)
  return now ? ({ ...pick, ...now } as T) : pick
}

/** A pick of one of the user's own images. */
export function customPick(item: {
  id: string
  gender: BodyGender
  label: string
  seat?: Seat
  detail?: string
  width: number
  height: number
}): PosePick {
  return {
    gender: item.gender,
    set: CUSTOM_SET,
    n: 0,
    label: item.label,
    seat: item.seat ?? 'none',
    custom: { id: item.id, width: item.width, height: item.height },
    ...(item.detail ? { detail: item.detail } : {}),
  }
}

/**
 * A custom pick with the words its image has now: a pick made before the
 * image got them (or kept in a project) would send the image without them.
 */
export function withLiveDetail<T extends RefPick>(
  pick: T,
  items: readonly { id: string; detail?: string }[],
): T {
  const item = pick.custom && items.find((i) => i.id === pick.custom?.id)
  if (!item || item.detail === pick.detail) return pick
  const { detail: _old, ...rest } = pick
  return (item.detail ? { ...rest, detail: item.detail } : rest) as T
}

/** The longest name of a custom image. */
export const MAX_LABEL = 40

/** A custom image's name from its file name: "my-pose_02.png" → "my pose 02". */
export function labelFrom(fileName: string): string {
  const label = fileName
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[-_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_LABEL)
  return label || 'Custom'
}
