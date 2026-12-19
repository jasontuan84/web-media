/**
 * 3D LUTs from .cube files (Adobe / Resolve format). Loaded tables live in
 * a registry for the session; clips keep only the key, so undo, copy and
 * the export all find the same table. Parsing is pure and unit-tested.
 */

export interface Lut {
  name: string
  /** Points per side: the table has size³ RGB entries, red changing fastest. */
  size: number
  data: Float32Array
}

/** Largest table accepted: 65³ is the biggest in common use. */
export const MAX_LUT_SIZE = 65

/** Reads a .cube file. Throws with a readable message when it is not one. */
export function parseCube(text: string, name = 'LUT'): Lut {
  let size = 0
  let title = ''
  let min = [0, 0, 0]
  let max = [1, 1, 1]
  const values: number[] = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const parts = line.split(/\s+/)
    const key = parts[0].toUpperCase()
    if (key === 'TITLE') {
      title = line.slice(5).trim().replace(/^"|"$/g, '')
    } else if (key === 'LUT_3D_SIZE') {
      size = Number(parts[1])
    } else if (key === 'LUT_1D_SIZE') {
      throw new Error('1D LUTs are not supported. Use a 3D .cube file.')
    } else if (key === 'DOMAIN_MIN') {
      min = parts.slice(1, 4).map(Number)
    } else if (key === 'DOMAIN_MAX') {
      max = parts.slice(1, 4).map(Number)
    } else if (/^[-+.\d]/.test(key)) {
      if (parts.length < 3) throw new Error('A line of the table has fewer than 3 values.')
      for (let i = 0; i < 3; i++) values.push(Number(parts[i]))
    }
  }
  if (!Number.isInteger(size) || size < 2 || size > MAX_LUT_SIZE)
    throw new Error(`The file has no valid LUT_3D_SIZE (2 to ${MAX_LUT_SIZE}).`)
  if (values.length !== size * size * size * 3)
    throw new Error(`Expected ${size ** 3} table lines, found ${Math.floor(values.length / 3)}.`)
  if (values.some((v) => !Number.isFinite(v)))
    throw new Error('The table has a value that is not a number.')
  const data = new Float32Array(values.length)
  for (let i = 0; i < values.length; i++) {
    const c = i % 3
    const span = max[c] - min[c] || 1
    data[i] = Math.min(1, Math.max(0, (values[i] - min[c]) / span))
  }
  return { name: title || name, size, data }
}

const registry = new Map<string, Lut>()
let counter = 0

/** Keeps a table for the session and returns its key. */
export function registerLut(lut: Lut): string {
  const id = `lut${Date.now().toString(36)}${(counter++).toString(36)}`
  registry.set(id, lut)
  return id
}

export const lutById = (id: string) => registry.get(id)
