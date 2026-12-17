/**
 * Text clips: their content, style (font, fill, stroke, shadow, glow, box),
 * animations (in, out, loop) and the style presets of the Text library.
 * Sizes are in "points": pixels on a frame whose short side is 1080, so a
 * title looks the same at HD and Full HD. Lengths inside a style are in em
 * (fractions of the font size). Pure and unit-tested.
 */
import type { Size } from './transform'

export type TextAlign = 'left' | 'center' | 'right'
export type TextCase = 'none' | 'upper' | 'lower' | 'title'

export interface TextFill {
  kind: 'solid' | 'gradient'
  color: string
  color2: string
  /** Degrees; 0 runs left to right, 90 top to bottom. */
  angle: number
}

export interface TextStroke {
  on: boolean
  color: string
  /** em, outside the letters. */
  width: number
}

export interface TextShadow {
  on: boolean
  color: string
  opacity: number
  /** em */
  blur: number
  /** em */
  distance: number
  /** Degrees; 90 casts straight down. */
  angle: number
}

export interface TextGlow {
  on: boolean
  color: string
  /** em */
  radius: number
  /** 0..1 */
  strength: number
}

export interface TextBox {
  on: boolean
  color: string
  opacity: number
  /** em around the text. */
  padding: number
  /** em */
  radius: number
  /** One box around everything, or one per line (caption style). */
  mode: 'block' | 'lines'
}

export interface TextStyle {
  font: string
  weight: number
  italic: boolean
  /** Points: pixels on a frame whose short side is 1080. */
  size: number
  /** em */
  letterSpacing: number
  /** Multiple of the font size. */
  lineHeight: number
  align: TextAlign
  textCase: TextCase
  fill: TextFill
  stroke: TextStroke
  shadow: TextShadow
  glow: TextGlow
  box: TextBox
  /** Color of the spoken word with the word highlight loop. */
  highlight: string
  /** Wrap width in points, or null to size to the text. */
  width: number | null
}

export type InAnimation =
  | 'none'
  | 'fade'
  | 'slide-up'
  | 'slide-down'
  | 'slide-left'
  | 'slide-right'
  | 'pop'
  | 'bounce'
  | 'blur'
  | 'typewriter'
  | 'words'
  | 'wipe'

export type LoopAnimation = 'none' | 'pulse' | 'float' | 'shake' | 'flicker' | 'highlight'

export interface TextAnimation {
  in: InAnimation
  /** Seconds. */
  inDuration: number
  out: InAnimation
  outDuration: number
  loop: LoopAnimation
  /** Cycles per second for pulse, float and flicker. */
  loopSpeed: number
}

/** When a word is spoken, in seconds from the clip's start (from AI captions). */
export interface WordTime {
  start: number
  end: number
}

export interface TextData {
  content: string
  style: TextStyle
  animation: TextAnimation
  /** One per word of `content`, or null to spread the words over the clip. */
  words: WordTime[] | null
  /** Shares its style with the other linked text on its channel (captions). */
  linked: boolean
  /** The preset it started from, for the library's highlight. */
  preset: string
}

export const MIN_TEXT_SIZE = 8
export const MAX_TEXT_SIZE = 400
export const MAX_ANIMATION = 3
export const DEFAULT_TEXT_DURATION = 3

/** Frame pixels per point. */
export const pointScale = (frame: Size) => Math.min(frame.width, frame.height) / 1080

export const baseStyle: TextStyle = {
  font: 'be-vietnam',
  weight: 700,
  italic: false,
  size: 96,
  letterSpacing: 0,
  lineHeight: 1.2,
  align: 'center',
  textCase: 'none',
  fill: { kind: 'solid', color: '#ffffff', color2: '#a855f7', angle: 0 },
  stroke: { on: false, color: '#000000', width: 0.06 },
  shadow: { on: true, color: '#000000', opacity: 0.45, blur: 0.12, distance: 0.04, angle: 90 },
  glow: { on: false, color: '#a855f7', radius: 0.35, strength: 0.8 },
  box: { on: false, color: '#000000', opacity: 0.75, padding: 0.3, radius: 0.2, mode: 'block' },
  highlight: '#facc15',
  width: null,
}

export const noAnimation: TextAnimation = {
  in: 'none',
  inDuration: 0.5,
  out: 'none',
  outDuration: 0.4,
  loop: 'none',
  loopSpeed: 1,
}

export const inAnimations: { id: InAnimation; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'fade', name: 'Fade' },
  { id: 'slide-up', name: 'Slide up' },
  { id: 'slide-down', name: 'Slide down' },
  { id: 'slide-left', name: 'Slide left' },
  { id: 'slide-right', name: 'Slide right' },
  { id: 'pop', name: 'Pop' },
  { id: 'bounce', name: 'Bounce' },
  { id: 'blur', name: 'Blur' },
  { id: 'typewriter', name: 'Typewriter' },
  { id: 'words', name: 'Word by word' },
  { id: 'wipe', name: 'Wipe' },
]

export const loopAnimations: { id: LoopAnimation; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'pulse', name: 'Pulse' },
  { id: 'float', name: 'Float' },
  { id: 'shake', name: 'Shake' },
  { id: 'flicker', name: 'Flicker' },
  { id: 'highlight', name: 'Word highlight' },
]

/* Presets. */

export type TextPresetGroup = 'Titles' | 'Captions' | 'Social' | 'Lower thirds'
export const textPresetGroups: TextPresetGroup[] = ['Titles', 'Captions', 'Social', 'Lower thirds']

/** Where a new text goes in the frame. */
export type TextPlace = 'center' | 'caption' | 'lower-left' | 'top'

export interface TextPreset {
  id: string
  name: string
  /** 'My styles': saved by the user. */
  group: TextPresetGroup | 'My styles'
  /** Shown in the library tile and used as the starting content. */
  sample: string
  style: TextStyle
  animation: TextAnimation
  place: TextPlace
}

type StylePatch = Partial<Omit<TextStyle, 'fill' | 'stroke' | 'shadow' | 'glow' | 'box'>> & {
  fill?: Partial<TextFill>
  stroke?: Partial<TextStroke>
  shadow?: Partial<TextShadow>
  glow?: Partial<TextGlow>
  box?: Partial<TextBox>
}

export function patchStyle(base: TextStyle, patch: StylePatch): TextStyle {
  return {
    ...base,
    ...patch,
    fill: { ...base.fill, ...patch.fill },
    stroke: { ...base.stroke, ...patch.stroke },
    shadow: { ...base.shadow, ...patch.shadow },
    glow: { ...base.glow, ...patch.glow },
    box: { ...base.box, ...patch.box },
  }
}

const preset = (
  id: string,
  name: string,
  group: TextPresetGroup,
  sample: string,
  style: StylePatch,
  animation: Partial<TextAnimation>,
  place: TextPlace = 'center',
): TextPreset => ({
  id,
  name,
  group,
  sample,
  style: patchStyle(baseStyle, style),
  animation: { ...noAnimation, ...animation },
  place,
})

const captionBase: StylePatch = {
  size: 54,
  weight: 700,
  lineHeight: 1.25,
  width: 860,
  shadow: { on: false },
}

export const textPresets: TextPreset[] = [
  // Titles.
  preset('default', 'Basic', 'Titles', 'Your text', {}, { in: 'fade', out: 'fade' }),
  preset(
    'typewriter',
    'Typewriter',
    'Titles',
    'Typing one letter at a time…',
    { font: 'jetbrains', weight: 700, size: 72 },
    { in: 'typewriter', inDuration: 1.5, out: 'fade', outDuration: 0.3 },
  ),
  preset(
    'word-by-word',
    'Word by word',
    'Titles',
    'One word at a time',
    { font: 'montserrat', weight: 800, size: 90 },
    { in: 'words', inDuration: 1.2, out: 'fade', outDuration: 0.3 },
  ),
  preset(
    'bold-title',
    'Bold title',
    'Titles',
    'BIG TITLE',
    { font: 'anton', weight: 400, size: 150, textCase: 'upper', letterSpacing: 0.02 },
    { in: 'pop', out: 'fade' },
  ),
  preset(
    'outline',
    'Outline',
    'Titles',
    'Outline',
    {
      font: 'montserrat',
      weight: 900,
      size: 120,
      fill: { color: '#ffffff' },
      stroke: { on: true, color: '#a855f7', width: 0.08 },
      shadow: { on: false },
    },
    { in: 'slide-up', out: 'fade' },
  ),
  preset(
    'shadow-pop',
    'Shadow pop',
    'Titles',
    'Pop!',
    {
      font: 'lexend',
      weight: 900,
      size: 140,
      fill: { color: '#fde047' },
      stroke: { on: true, color: '#111111', width: 0.05 },
      shadow: { on: true, color: '#ec4899', opacity: 1, blur: 0, distance: 0.09, angle: 45 },
    },
    { in: 'bounce', out: 'pop' },
  ),
  preset(
    'gradient',
    'Gradient',
    'Titles',
    'Gradient',
    {
      font: 'montserrat',
      weight: 800,
      size: 130,
      fill: { kind: 'gradient', color: '#f472b6', color2: '#8b5cf6', angle: 0 },
      shadow: { on: true, opacity: 0.35, blur: 0.2, distance: 0.05 },
    },
    { in: 'wipe', out: 'fade' },
  ),
  preset(
    'neon',
    'Neon glow',
    'Titles',
    'Neon',
    {
      font: 'lobster',
      weight: 400,
      size: 140,
      fill: { color: '#fdf4ff' },
      glow: { on: true, color: '#e879f9', radius: 0.4, strength: 1 },
      shadow: { on: false },
    },
    { in: 'fade', out: 'fade', loop: 'flicker', loopSpeed: 1 },
  ),
  preset(
    'elegant',
    'Serif elegant',
    'Titles',
    'Elegant',
    {
      font: 'playfair',
      weight: 500,
      italic: true,
      size: 110,
      letterSpacing: 0.04,
      shadow: { on: true, opacity: 0.3, blur: 0.25, distance: 0.02 },
    },
    { in: 'blur', inDuration: 0.8, out: 'fade' },
  ),
  // Captions.
  preset(
    'caption-box',
    'Black box',
    'Captions',
    'Captions look like this',
    {
      ...captionBase,
      box: { on: true, color: '#000000', opacity: 0.7, padding: 0.25, radius: 0.18, mode: 'lines' },
    },
    {},
    'caption',
  ),
  preset(
    'caption-white',
    'White box',
    'Captions',
    'Short and clear',
    {
      ...captionBase,
      fill: { color: '#111111' },
      box: { on: true, color: '#ffffff', opacity: 1, padding: 0.28, radius: 0.25, mode: 'lines' },
    },
    { in: 'pop', inDuration: 0.25 },
    'caption',
  ),
  preset(
    'caption-yellow',
    'Yellow subtitle',
    'Captions',
    'Classic subtitles',
    {
      ...captionBase,
      fill: { color: '#fde047' },
      stroke: { on: true, color: '#000000', width: 0.07 },
    },
    {},
    'caption',
  ),
  preset(
    'caption-karaoke',
    'Word highlight',
    'Captions',
    'Every word lights up',
    {
      ...captionBase,
      font: 'montserrat',
      weight: 900,
      textCase: 'upper',
      stroke: { on: true, color: '#000000', width: 0.08 },
      highlight: '#4ade80',
    },
    { loop: 'highlight' },
    'caption',
  ),
  // Social.
  preset(
    'subscribe',
    'Subscribe',
    'Social',
    'SUBSCRIBE',
    {
      font: 'montserrat',
      weight: 800,
      size: 64,
      letterSpacing: 0.06,
      shadow: { on: false },
      box: { on: true, color: '#ef4444', opacity: 1, padding: 0.45, radius: 0.3, mode: 'block' },
    },
    { in: 'pop', out: 'pop', loop: 'pulse', loopSpeed: 1.2 },
    'lower-left',
  ),
  preset(
    'sale',
    'Sale tag',
    'Social',
    '-50% TODAY',
    {
      font: 'anton',
      weight: 400,
      size: 96,
      fill: { color: '#111111' },
      shadow: { on: false },
      box: { on: true, color: '#facc15', opacity: 1, padding: 0.3, radius: 0.12, mode: 'block' },
    },
    { in: 'bounce', out: 'fade', loop: 'shake', loopSpeed: 1 },
  ),
  preset(
    'quote',
    'Quote',
    'Social',
    '“Make it simple.”',
    { font: 'playfair', weight: 600, italic: true, size: 84, width: 820, lineHeight: 1.3 },
    { in: 'words', inDuration: 1.2, out: 'fade' },
  ),
  // Lower thirds.
  preset(
    'name-bar',
    'Name bar',
    'Lower thirds',
    'Your Name',
    {
      font: 'inter',
      weight: 700,
      size: 58,
      align: 'left',
      shadow: { on: false },
      box: { on: true, color: '#7c3aed', opacity: 0.95, padding: 0.4, radius: 0.15, mode: 'block' },
    },
    { in: 'slide-right', out: 'slide-left' },
    'lower-left',
  ),
  preset(
    'minimal-third',
    'Minimal',
    'Lower thirds',
    'Ho Chi Minh City',
    {
      font: 'lexend',
      weight: 500,
      size: 52,
      align: 'left',
      letterSpacing: 0.08,
      textCase: 'upper',
      shadow: { on: true, opacity: 0.6, blur: 0.15, distance: 0.03 },
    },
    { in: 'wipe', out: 'fade' },
    'lower-left',
  ),
  preset(
    'two-line',
    'Two lines',
    'Lower thirds',
    'Your Name\nVideo creator',
    {
      font: 'be-vietnam',
      weight: 600,
      size: 50,
      align: 'left',
      lineHeight: 1.35,
      shadow: { on: false },
      box: { on: true, color: '#0f172a', opacity: 0.85, padding: 0.45, radius: 0.2, mode: 'block' },
    },
    { in: 'slide-up', out: 'fade' },
    'lower-left',
  ),
]

export const textPresetById = (id: string) => textPresets.find((p) => p.id === id)

export function newTextData(presetOrStyle: TextPreset, content?: string): TextData {
  return {
    content: content ?? presetOrStyle.sample,
    style: presetOrStyle.style,
    animation: presetOrStyle.animation,
    words: null,
    linked: false,
    preset: presetOrStyle.id,
  }
}

/**
 * Center offset (transform x, y) for a text placed in the frame. Captions
 * sit low; in portrait they stay above the app buttons at the bottom.
 */
export function placeOffset(
  place: TextPlace,
  frame: Size,
  textSize: Size,
): { x: number; y: number } {
  const portrait = frame.height > frame.width
  const margin = Math.min(frame.width, frame.height) * 0.06
  switch (place) {
    case 'caption':
      return { x: 0, y: frame.height * (portrait ? 0.16 : 0.32) }
    case 'lower-left':
      return {
        x: -frame.width / 2 + margin + textSize.width / 2,
        y: frame.height * (portrait ? 0.22 : 0.28),
      }
    case 'top':
      return { x: 0, y: -frame.height * 0.32 }
    default:
      return { x: 0, y: 0 }
  }
}

/** The content as drawn: with its case applied. */
export function displayText(content: string, textCase: TextCase): string {
  if (textCase === 'upper') return content.toLocaleUpperCase()
  if (textCase === 'lower') return content.toLocaleLowerCase()
  if (textCase === 'title')
    return content.replace(
      /(^|\s)(\S)/gu,
      (_, space: string, ch: string) => space + ch.toLocaleUpperCase(),
    )
  return content
}

/** The words of a content, in order, as the renderer and word timings count them. */
export function wordsOf(content: string): string[] {
  return content.split(/\s+/u).filter(Boolean)
}

/** Shortest label for a text clip on the timeline. */
export function textLabel(content: string): string {
  const line = content.split('\n').find((l) => l.trim()) ?? ''
  return line.trim().slice(0, 60) || 'Text'
}

/* Animation. */

/** What an animated text looks like at one moment. */
export interface TextFrame {
  opacity: number
  /** em */
  dx: number
  dy: number
  scale: number
  /** Degrees. */
  rotation: number
  /** Part of the text shown, or null for all of it. */
  reveal: { mode: 'chars' | 'words' | 'wipe'; amount: number } | null
  /** em */
  blur: number
  /** Word being spoken (highlight loop), or -1. */
  highlight: number
}

export const restingFrame: TextFrame = {
  opacity: 1,
  dx: 0,
  dy: 0,
  scale: 1,
  rotation: 0,
  reveal: null,
  blur: 0,
  highlight: -1,
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const easeOut = (x: number) => 1 - (1 - x) ** 3
const easeOutBack = (x: number) => {
  const c = 1.70158
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2
}
const easeOutBounce = (x: number) => {
  const n = 7.5625
  const d = 2.75
  if (x < 1 / d) return n * x * x
  if (x < 2 / d) return n * (x - 1.5 / d) ** 2 + 0.75
  if (x < 2.5 / d) return n * (x - 2.25 / d) ** 2 + 0.9375
  return n * (x - 2.625 / d) ** 2 + 0.984375
}

/** Deterministic noise in -1..1, so preview and export shake alike. */
const noise = (n: number) => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
}

/** One entrance (or exit, run backwards) at progress p, 0 = hidden, 1 = settled. */
function enter(frame: TextFrame, kind: InAnimation, p: number, exiting: boolean): TextFrame {
  if (kind === 'none' || p >= 1) return frame
  const e = easeOut(p)
  const f = { ...frame }
  const away = exiting ? -1 : 1
  switch (kind) {
    case 'fade':
      f.opacity *= e
      break
    case 'slide-up':
      f.dy += (1 - e) * 0.8 * away
      f.opacity *= e
      break
    case 'slide-down':
      f.dy -= (1 - e) * 0.8 * away
      f.opacity *= e
      break
    case 'slide-left':
      f.dx += (1 - e) * 1.5 * away
      f.opacity *= e
      break
    case 'slide-right':
      f.dx -= (1 - e) * 1.5 * away
      f.opacity *= e
      break
    case 'pop':
      f.scale *= exiting ? 0.6 + 0.4 * e : 0.4 + 0.6 * easeOutBack(p)
      f.opacity *= clamp01(p * 3)
      break
    case 'bounce':
      f.dy -= (1 - (exiting ? e : easeOutBounce(p))) * 1.6 * away
      f.opacity *= clamp01(p * 4)
      break
    case 'blur':
      f.blur = Math.max(f.blur, (1 - e) * 0.35)
      f.opacity *= e
      break
    case 'typewriter':
      f.reveal = { mode: 'chars', amount: p }
      break
    case 'words':
      f.reveal = { mode: 'words', amount: p }
      break
    case 'wipe':
      f.reveal = { mode: 'wipe', amount: e }
      break
  }
  return f
}

/** Times of each word: the AI's, or spread over the clip by length. */
export function wordTimes(data: TextData, duration: number): WordTime[] {
  const words = wordsOf(data.content)
  if (data.words && data.words.length === words.length) return data.words
  const weights = words.map((w) => w.length + 1)
  const total = weights.reduce((a, b) => a + b, 0) || 1
  let at = 0
  return weights.map((w) => {
    const start = (at / total) * duration
    at += w
    return { start, end: (at / total) * duration }
  })
}

/** The text's look `t` seconds into a clip of `duration` seconds. */
export function textFrame(data: TextData, t: number, duration: number): TextFrame {
  const a = data.animation
  let f: TextFrame = { ...restingFrame }
  const inLen = Math.min(a.inDuration, duration / 2)
  const outLen = Math.min(a.outDuration, duration / 2)
  if (a.in !== 'none' && inLen > 0) f = enter(f, a.in, clamp01(t / inLen), false)
  if (a.out !== 'none' && outLen > 0) f = enter(f, a.out, clamp01((duration - t) / outLen), true)
  const cycle = t * a.loopSpeed
  switch (a.loop) {
    case 'pulse':
      f.scale *= 1 + 0.06 * Math.sin(cycle * Math.PI * 2)
      break
    case 'float':
      f.dy += 0.12 * Math.sin(cycle * Math.PI * 2)
      break
    case 'shake': {
      const step = Math.floor(t * 24)
      f.dx += noise(step) * 0.03
      f.dy += noise(step + 99) * 0.03
      f.rotation += noise(step + 7) * 1.2
      break
    }
    case 'flicker': {
      const step = Math.floor(cycle * 12)
      if (noise(step) > 0.75) f.opacity *= 0.35 + 0.3 * (noise(step + 3) + 1)
      break
    }
    case 'highlight': {
      const times = wordTimes(data, duration)
      f.highlight = times.findIndex((w) => t >= w.start && t < w.end)
      if (f.highlight < 0 && times.length && t >= times[times.length - 1].end)
        f.highlight = times.length - 1
      break
    }
  }
  return f
}

/** Keeps edited values in range. */
export function clampText(data: TextData): TextData {
  const s = data.style
  const a = data.animation
  const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
  return {
    ...data,
    style: {
      ...s,
      size: clamp(s.size, MIN_TEXT_SIZE, MAX_TEXT_SIZE),
      lineHeight: clamp(s.lineHeight, 0.7, 3),
      letterSpacing: clamp(s.letterSpacing, -0.2, 1),
      width: s.width === null ? null : clamp(s.width, 80, 4000),
    },
    animation: {
      ...a,
      inDuration: clamp(a.inDuration, 0.05, MAX_ANIMATION),
      outDuration: clamp(a.outDuration, 0.05, MAX_ANIMATION),
      loopSpeed: clamp(a.loopSpeed, 0.1, 4),
    },
  }
}
