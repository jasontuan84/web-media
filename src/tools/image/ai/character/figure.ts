import type { BodyGender, Proportions } from '../remix/body'
import femaleUrl from './assets/mannequin-female.webp'
import maleUrl from './assets/mannequin-male.webp'

/*
 * The mannequin photos (cut out, 640×1024) and where their landmarks sit, in
 * pixels. A figure is drawn in three bands, head, torso and legs, each
 * scaled on its own so the head length, leg length and shoulder width match
 * a person's proportions: a toddler gets a big head and short legs from the
 * same adult mannequin.
 */
export interface MannequinPhoto {
  src: string
  width: number
  height: number
  top: number
  chin: number
  crotch: number
  sole: number
  /** The shoulder width the photo stands for, as a share of the height. */
  shoulders: number
  /** A CSS filter that turns the photo's light grey into white, easier to see on the grey backdrop. */
  whiten: string
}

export const MANNEQUINS: Record<BodyGender, MannequinPhoto> = {
  male: {
    src: maleUrl,
    width: 640,
    height: 1024,
    top: 40,
    chin: 160,
    crotch: 553,
    sole: 984,
    shoulders: 0.245,
    whiten: 'grayscale(1) brightness(1.1)',
  },
  female: {
    src: femaleUrl,
    width: 640,
    height: 1024,
    top: 27,
    chin: 152,
    crotch: 525,
    sole: 992,
    shoulders: 0.225,
    whiten: 'grayscale(1) brightness(1.06)',
  },
}

/** The female mannequin has an adult bust: children are shown on the male one. */
export const FEMALE_MANNEQUIN_AGE = 14

export function mannequinFor(gender: BodyGender, age: number): BodyGender {
  return gender === 'female' && age >= FEMALE_MANNEQUIN_AGE ? 'female' : 'male'
}

/** One band: the whole photo drawn at (x, y, width, height), shown only between clipTop and clipBottom. */
export interface Band {
  clipTop: number
  clipBottom: number
  x: number
  y: number
  width: number
  height: number
}

export interface Figure {
  photo: BodyGender
  bands: Band[]
  /** Pixels from the top of the head to the soles. */
  height: number
  /** Where each head length ends, from the top of the head. */
  headLines: number[]
}

/** Head lengths from the top of the head to a landmark of the 8-head figure. */
export function landmarkAt(p: Pick<Proportions, 'heads' | 'legShare'>, at: number): number {
  const crotch = p.heads * (1 - p.legShare)
  return at <= 4 ? 1 + ((at - 1) / 3) * (crotch - 1) : crotch + ((at - 4) / 4) * (p.heads - crotch)
}

/** The 8-head figure's waist and upper chest: where Half body and Close-up crop. */
export const CROP_AT = { half: 3.1, face: 1.75 } as const

/**
 * A figure whose head top is at `top`, centred on `cx`, `height` pixels tall
 * from head to soles.
 */
export function figureBands(
  p: Pick<Proportions, 'heads' | 'legShare' | 'shoulderShare'>,
  gender: BodyGender,
  age: number,
  box: { cx: number; top: number; height: number },
): Figure {
  const photo = mannequinFor(gender, age)
  const m = MANNEQUINS[photo]
  const { cx, top, height } = box
  const head = height / p.heads
  const crotch = p.heads * (1 - p.legShare)
  // Body width: the whole figure's scale, widened or narrowed to the shoulders.
  const bodyScale = (height / (m.sole - m.top)) * (p.shoulderShare / m.shoulders)
  // A small child's head is a little rounder than the adult mannequin's.
  const headScale = (head / (m.chin - m.top)) * (age < 10 ? 1.06 : 1)

  const band = (from: number, to: number, y0: number, y1: number, xScale: number): Band => {
    const yScale = (y1 - y0) / (to - from)
    return {
      clipTop: y0,
      clipBottom: y1,
      x: cx - (m.width / 2) * xScale,
      y: y0 - from * yScale,
      width: m.width * xScale,
      height: m.height * yScale,
    }
  }
  const chinY = top + head
  const crotchY = top + crotch * head
  const soleY = top + height
  return {
    photo,
    height,
    bands: [
      band(m.top, m.chin, top, chinY, headScale),
      band(m.chin, m.crotch, chinY, crotchY, bodyScale),
      band(m.crotch, m.sole, crotchY, soleY, bodyScale),
    ],
    headLines: Array.from({ length: Math.max(0, Math.floor(p.heads + 1e-6) - 1) }, (_, i) => {
      return top + (i + 1) * head
    }),
  }
}

export type Crop = 'face' | 'half' | 'full'

/**
 * A figure placed in a frame: the whole person for full, down to the hips
 * for half, head and shoulders for face, with a little room above the head.
 */
export function fitFigure(
  p: Pick<Proportions, 'heads' | 'legShare' | 'shoulderShare'>,
  gender: BodyGender,
  age: number,
  frame: { width: number; height: number },
  crop: Crop,
): Figure {
  const margin = frame.height * (crop === 'full' ? 0.05 : 0.06)
  const shown = crop === 'full' ? p.heads : landmarkAt(p, CROP_AT[crop])
  const head = (frame.height - margin * (crop === 'full' ? 2 : 1)) / shown
  return figureBands(p, gender, age, {
    cx: frame.width / 2,
    top: margin,
    height: head * p.heads,
  })
}

const images = new Map<BodyGender, Promise<HTMLImageElement>>()

function loadPhoto(photo: BodyGender): Promise<HTMLImageElement> {
  let loading = images.get(photo)
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Could not load the mannequin.'))
      image.src = MANNEQUINS[photo].src
    })
    images.set(photo, loading)
  }
  return loading
}

/**
 * The proportion guide sent to the AI: the mannequin at the person's
 * proportions on the grey studio backdrop, framed like the result.
 */
export async function renderGuide(
  p: Pick<Proportions, 'heads' | 'legShare' | 'shoulderShare'>,
  gender: BodyGender,
  age: number,
  size: { width: number; height: number },
  crop: Crop,
): Promise<Blob> {
  // The guide only has to show proportions: 1024 px on the long side is plenty.
  const scale = Math.min(1, 1024 / Math.max(size.width, size.height))
  const width = Math.round(size.width * scale)
  const height = Math.round(size.height * scale)
  const figure = fitFigure(p, gender, age, { width, height }, crop)
  const image = await loadPhoto(figure.photo)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is not available.')
  const backdrop = context.createRadialGradient(
    width / 2,
    height * 0.35,
    0,
    width / 2,
    height * 0.35,
    Math.max(width, height) * 0.75,
  )
  backdrop.addColorStop(0, '#b4b4b4')
  backdrop.addColorStop(1, '#858585')
  context.fillStyle = backdrop
  context.fillRect(0, 0, width, height)
  context.imageSmoothingQuality = 'high'
  for (const b of figure.bands) {
    context.save()
    context.beginPath()
    context.rect(0, b.clipTop, width, b.clipBottom - b.clipTop + 0.5)
    context.clip()
    context.filter = MANNEQUINS[figure.photo].whiten
    context.drawImage(image, b.x, b.y, b.width, b.height)
    context.restore()
  }
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not draw the guide.'))),
      'image/jpeg',
      0.9,
    ),
  )
}
