/**
 * Fonts for text clips: self-hosted (OFL, from Fontsource, bundled by Vite),
 * so no request leaves the site. Each @font-face covers one subset; the
 * browser downloads a file only when text needs it. Canvas text does not
 * trigger that download, so drawing waits for `ensureFont` first.
 */
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/500.css'
import '@fontsource/be-vietnam-pro/600.css'
import '@fontsource/be-vietnam-pro/700.css'
import '@fontsource/be-vietnam-pro/800.css'
import '@fontsource/be-vietnam-pro/900.css'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/montserrat/index.css'
import '@fontsource-variable/roboto/index.css'
import '@fontsource-variable/nunito/index.css'
import '@fontsource-variable/lexend/index.css'
import '@fontsource-variable/oswald/index.css'
import '@fontsource/anton/400.css'
import '@fontsource-variable/playfair-display/index.css'
import '@fontsource-variable/dancing-script/index.css'
import '@fontsource/pacifico/400.css'
import '@fontsource/lobster/400.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import { useSyncExternalStore } from 'react'

export type FontCategory = 'Sans' | 'Display' | 'Serif' | 'Handwriting' | 'Mono'

export const fontCategories: FontCategory[] = ['Sans', 'Display', 'Serif', 'Handwriting', 'Mono']

export interface FontDef {
  id: string
  name: string
  /** CSS font-family. */
  family: string
  category: FontCategory
  /** Weights the font has; others snap to the nearest. */
  weights: number[]
}

const range = (from: number, to: number) =>
  [100, 200, 300, 400, 500, 600, 700, 800, 900].filter((w) => w >= from && w <= to)

/** Every font here has Vietnamese glyphs (checked when the list was made). */
export const fonts: FontDef[] = [
  {
    id: 'be-vietnam',
    name: 'Be Vietnam Pro',
    family: 'Be Vietnam Pro',
    category: 'Sans',
    weights: range(400, 900),
  },
  {
    id: 'inter',
    name: 'Inter',
    family: 'Inter Variable',
    category: 'Sans',
    weights: range(100, 900),
  },
  {
    id: 'montserrat',
    name: 'Montserrat',
    family: 'Montserrat Variable',
    category: 'Sans',
    weights: range(100, 900),
  },
  {
    id: 'roboto',
    name: 'Roboto',
    family: 'Roboto Variable',
    category: 'Sans',
    weights: range(100, 900),
  },
  {
    id: 'nunito',
    name: 'Nunito',
    family: 'Nunito Variable',
    category: 'Sans',
    weights: range(200, 900),
  },
  {
    id: 'lexend',
    name: 'Lexend',
    family: 'Lexend Variable',
    category: 'Sans',
    weights: range(100, 900),
  },
  {
    id: 'oswald',
    name: 'Oswald',
    family: 'Oswald Variable',
    category: 'Display',
    weights: range(200, 700),
  },
  { id: 'anton', name: 'Anton', family: 'Anton', category: 'Display', weights: [400] },
  {
    id: 'playfair',
    name: 'Playfair Display',
    family: 'Playfair Display Variable',
    category: 'Serif',
    weights: range(400, 900),
  },
  {
    id: 'dancing',
    name: 'Dancing Script',
    family: 'Dancing Script Variable',
    category: 'Handwriting',
    weights: range(400, 700),
  },
  { id: 'pacifico', name: 'Pacifico', family: 'Pacifico', category: 'Handwriting', weights: [400] },
  { id: 'lobster', name: 'Lobster', family: 'Lobster', category: 'Handwriting', weights: [400] },
  {
    id: 'jetbrains',
    name: 'JetBrains Mono',
    family: 'JetBrains Mono Variable',
    category: 'Mono',
    weights: range(100, 800),
  },
]

export const DEFAULT_FONT = 'be-vietnam'

export const fontById = (id: string) => fonts.find((f) => f.id === id) ?? fonts[0]

/** The weight the font really has nearest to `weight`. */
export function nearestWeight(font: FontDef, weight: number): number {
  return font.weights.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a))
}

/** A CSS/canvas font shorthand. */
export function cssFont(fontId: string, weight: number, italic: boolean, px: number): string {
  const font = fontById(fontId)
  return `${italic ? 'italic ' : ''}${nearestWeight(font, weight)} ${px}px "${font.family}", "Be Vietnam Pro", sans-serif`
}

/** Latin and Vietnamese letters, so both subsets load. */
const SAMPLE = 'Aa Ăă Ơơ Ưư Đđ Ếế Ữữ'

let version = 0
const listeners = new Set<() => void>()
const loading = new Map<string, Promise<void>>()

/** Loads a font face (both subsets) once; resolves when it can be drawn. */
export function ensureFont(fontId: string, weight: number, italic = false): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return Promise.resolve()
  const spec = cssFont(fontId, weight, italic, 40)
  let promise = loading.get(spec)
  if (!promise) {
    promise = document.fonts
      .load(spec, SAMPLE)
      .then(() => {
        version++
        for (const l of listeners) l()
      })
      .catch(() => {})
    loading.set(spec, promise)
  }
  return promise
}

/** True when the face is ready; otherwise starts loading it. */
export function fontReady(fontId: string, weight: number, italic = false): boolean {
  if (typeof document === 'undefined' || !document.fonts) return true
  const spec = cssFont(fontId, weight, italic, 40)
  if (loading.has(spec) && document.fonts.check(spec, SAMPLE)) return true
  void ensureFont(fontId, weight, italic)
  return false
}

/** Changes whenever another font finishes loading, so pictures are redrawn. */
export function fontsVersion(): number {
  return version
}

export function useFontsVersion(): number {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => version,
  )
}
