/**
 * Sizes of the editor's panes, set by dragging the splitters: the Library's
 * and the Inspector's widths around the Preview, and the Timeline's height
 * below them. Pure and unit-tested; the sizes are kept in localStorage
 * between visits.
 */

export type PaneSide = 'left' | 'right' | 'timeline'

export interface PaneSizes {
  /** Library width. */
  left: number
  /** Inspector width. */
  right: number
  /** Timeline height. */
  timeline: number
}

export const DEFAULT_PANES: PaneSizes = { left: 260, right: 680, timeline: 300 }

/** Range of each pane, in CSS pixels. */
export const PANE_LIMITS: Record<PaneSide, { min: number; max: number }> = {
  left: { min: 200, max: 520 },
  right: { min: 280, max: 900 },
  timeline: { min: 160, max: 720 },
}

/** The Preview never gets narrower than this while a side pane grows. */
export const PREVIEW_MIN = 320

/**
 * The row above the Timeline never gets shorter than this while the Timeline
 * grows, so on a short screen (768 px) the Timeline gives way to the Preview.
 */
export const MAIN_MIN = 380

/** Thickness of one splitter, which also stands in for the gap between panes. */
export const SPLITTER_WIDTH = 8

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))

/**
 * Sets one pane to `size`, held within its range and, when `total` is known,
 * small enough to leave its neighbour its minimum. For a side pane `total`
 * is the row's full width; for the Timeline it is the height it shares with
 * the row above.
 */
export function resizePane(
  panes: PaneSizes,
  side: PaneSide,
  size: number,
  total?: number,
): PaneSizes {
  const { min, max } = PANE_LIMITS[side]
  let room = Number.POSITIVE_INFINITY
  if (total && side === 'timeline') room = total - MAIN_MIN
  else if (total) {
    const other = side === 'left' ? panes.right : panes.left
    room = total - other - 2 * SPLITTER_WIDTH - PREVIEW_MIN
  }
  const next = Math.round(clamp(size, min, Math.max(min, Math.min(max, room))))
  return { ...panes, [side]: next }
}

/** Reads stored sizes, falling back to the defaults for anything missing or out of range. */
export function parsePanes(raw: unknown): PaneSizes {
  const value = (side: PaneSide) => {
    const n = (raw as Partial<PaneSizes> | null)?.[side]
    const { min, max } = PANE_LIMITS[side]
    return typeof n === 'number' && Number.isFinite(n)
      ? clamp(Math.round(n), min, max)
      : DEFAULT_PANES[side]
  }
  return { left: value('left'), right: value('right'), timeline: value('timeline') }
}

// v2: the Inspector's default doubled to 680 px; widths stored under the old key are dropped.
const PANES_KEY = 'webmedia-editor-panes-v2'

export function loadPanes(): PaneSizes {
  try {
    return parsePanes(JSON.parse(localStorage.getItem(PANES_KEY) ?? 'null'))
  } catch {
    return DEFAULT_PANES
  }
}

export function savePanes(panes: PaneSizes) {
  try {
    localStorage.setItem(PANES_KEY, JSON.stringify(panes))
  } catch {
    // Storage full or private mode: the sizes last for this visit.
  }
}
