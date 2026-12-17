/**
 * Subtitles: reading SRT and WebVTT, writing SRT, and cutting recognised
 * speech into captions short enough to read, with a time for each word.
 * Pure and unit-tested.
 */
import type { WordTime } from './text'

export interface Cue {
  /** Seconds on the timeline. */
  start: number
  end: number
  text: string
  /** Seconds from the cue's start, one per word, when known. */
  words?: WordTime[]
}

/** "00:01:02,345", "01:02.345" or "1:02:03.4" → seconds. */
export function parseTimestamp(text: string): number | null {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(text.trim())
  if (!m) return null
  const [, h = '0', min, s, frac = '0'] = m
  return Number(h) * 3600 + Number(min) * 60 + Number(s) + Number(frac.padEnd(3, '0')) / 1000
}

/** Reads SRT or WebVTT; tags such as <i> and VTT cue settings are dropped. */
export function parseSubtitles(source: string): Cue[] {
  const text = source.replace(/^﻿/, '').replace(/\r\n?/g, '\n')
  const cues: Cue[] = []
  for (const block of text.split(/\n{2,}/)) {
    const lines = block.split('\n').filter((l) => l.trim() !== '')
    const at = lines.findIndex((l) => l.includes('-->'))
    if (at < 0) continue
    const [from, rest] = lines[at].split('-->')
    const start = parseTimestamp(from)
    const end = parseTimestamp(rest.trim().split(/\s+/)[0])
    if (start === null || end === null || end <= start) continue
    const body = lines
      .slice(at + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\{\\[^}]*\}/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .trim()
    if (body) cues.push({ start, end, text: body })
  }
  return cues.sort((a, b) => a.start - b.start)
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0')

export function formatSrtTime(seconds: number): string {
  const ms = Math.max(0, Math.round(seconds * 1000))
  const h = Math.floor(ms / 3_600_000)
  const m = Math.floor((ms % 3_600_000) / 60_000)
  const s = Math.floor((ms % 60_000) / 1000)
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`
}

export function toSrt(cues: Cue[]): string {
  return `${cues
    .map((c, i) => `${i + 1}\n${formatSrtTime(c.start)} --> ${formatSrtTime(c.end)}\n${c.text}`)
    .join('\n\n')}\n`
}

/** Spreads the words of a text over a span, by length. Seconds from `start`. */
export function spreadWords(words: string[], duration: number): WordTime[] {
  const weights = words.map((w) => w.length + 1)
  const total = weights.reduce((a, b) => a + b, 0) || 1
  let at = 0
  return weights.map((w) => {
    const start = (at / total) * duration
    at += w
    return { start, end: (at / total) * duration }
  })
}

export interface SplitOptions {
  /** Longest caption, in characters. */
  maxChars: number
  /** Longest caption, in seconds. */
  maxDuration: number
}

export const captionLengths = {
  short: { maxChars: 26, maxDuration: 3 },
  normal: { maxChars: 42, maxDuration: 5 },
} satisfies Record<string, SplitOptions>

/**
 * Cuts recognised segments into readable captions: at sentence and clause
 * ends when it can, never longer than the limits, word times kept.
 */
export function splitSegments(
  segments: { start: number; end: number; text: string }[],
  options: SplitOptions,
): Cue[] {
  const cues: Cue[] = []
  for (const seg of segments) {
    const words = seg.text.split(/\s+/u).filter(Boolean)
    if (!words.length || seg.end <= seg.start) continue
    const times = spreadWords(words, seg.end - seg.start)
    let from = 0
    while (from < words.length) {
      let to = from
      let chars = 0
      let best = -1
      while (to < words.length) {
        const add = words[to].length + (to > from ? 1 : 0)
        const span = times[to].end - times[from].start
        if (to > from && (chars + add > options.maxChars || span > options.maxDuration)) break
        chars += add
        // A clause end makes a good place to cut.
        if (/[.!?…,;:]$/u.test(words[to])) best = to
        to++
      }
      // Cut after the last punctuation if that keeps the caption at least half full.
      let end = to
      if (to < words.length && best >= from) {
        const kept = words.slice(from, best + 1).join(' ').length
        if (kept >= options.maxChars / 2) end = best + 1
      }
      const offset = times[from].start
      cues.push({
        start: round(seg.start + offset),
        end: round(seg.start + times[end - 1].end),
        text: words.slice(from, end).join(' '),
        words: times.slice(from, end).map((w) => ({
          start: round(w.start - offset),
          end: round(w.end - offset),
        })),
      })
      from = end
    }
  }
  // No overlaps: each caption ends where the next begins.
  for (let i = 0; i + 1 < cues.length; i++) {
    if (cues[i].end > cues[i + 1].start) cues[i].end = cues[i + 1].start
  }
  return cues.filter((c) => c.end - c.start > 0.05)
}

const round = (x: number) => Math.round(x * 1000) / 1000

/** A file name for subtitles next to a video. */
export function subtitleFileName(title: string): string {
  const base = title.trim().replace(/[\\/:*?"<>|]+/g, '-') || 'captions'
  return `${base}.srt`
}
