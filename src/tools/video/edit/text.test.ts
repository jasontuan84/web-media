import { describe, expect, it } from 'vitest'
import { parseSubtitles, splitSegments, toSrt } from './captions'
import {
  addCaptionClips,
  addChannel,
  addTextClip,
  channelLabel,
  emptyProject,
  projectDuration,
  setTextData,
  splitClips,
  type VProject,
} from './project'
import { layersAt } from './scene'
import {
  clampText,
  displayText,
  newTextData,
  placeOffset,
  textFrame,
  textLabel,
  textPresetById,
  textPresets,
  wordTimes,
} from './text'
import { boxOf, identityTransform } from './transform'

const frame = { width: 1920, height: 1080 }
const preset = textPresets[0]

function withText(): { p: VProject; channelId: string; clipId: string } {
  const { project, channel } = addChannel(emptyProject(), 'visual', 'Text')
  const p = addTextClip(project, {
    channelId: channel.id,
    data: newTextData(preset),
    at: 1,
    duration: 3,
  })
  return { p, channelId: channel.id, clipId: p.selection[0] }
}

describe('text presets', () => {
  it('have unique ids, a sample and a known group', () => {
    const ids = new Set(textPresets.map((p) => p.id))
    expect(ids.size).toBe(textPresets.length)
    for (const p of textPresets) {
      expect(p.sample.trim()).not.toBe('')
      expect(['Titles', 'Captions', 'Social', 'Lower thirds']).toContain(p.group)
    }
    expect(textPresetById('caption-karaoke')?.animation.loop).toBe('highlight')
  })
})

describe('text helpers', () => {
  it('applies letter case and labels', () => {
    expect(displayText('xin chào', 'upper')).toBe('XIN CHÀO')
    expect(displayText('Xin Chào', 'lower')).toBe('xin chào')
    expect(textLabel('\n  First line \nsecond')).toBe('First line')
    expect(textLabel('   ')).toBe('Text')
  })

  it('keeps edited values in range', () => {
    const d = newTextData(preset)
    const c = clampText({ ...d, style: { ...d.style, size: 9999, lineHeight: 0 } })
    expect(c.style.size).toBe(400)
    expect(c.style.lineHeight).toBeGreaterThan(0.5)
  })

  it('places captions low, and higher in portrait', () => {
    const land = placeOffset('caption', frame, { width: 400, height: 100 })
    const port = placeOffset('caption', { width: 1080, height: 1920 }, { width: 400, height: 100 })
    expect(land.x).toBe(0)
    expect(land.y).toBeGreaterThan(0)
    expect(port.y / 1920).toBeLessThan(land.y / 1080)
  })
})

describe('textFrame', () => {
  const base = newTextData(preset)
  const anim = (patch: Partial<typeof base.animation>) => ({
    ...base,
    animation: {
      ...base.animation,
      in: 'none' as const,
      out: 'none' as const,
      loop: 'none' as const,
      ...patch,
    },
  })

  it('rests with no animation', () => {
    const f = textFrame(anim({}), 1, 3)
    expect(f.opacity).toBe(1)
    expect(f.dx).toBe(0)
    expect(f.reveal).toBeNull()
  })

  it('fades in and out', () => {
    const d = anim({ in: 'fade', inDuration: 1, out: 'fade', outDuration: 1 })
    expect(textFrame(d, 0, 4).opacity).toBe(0)
    expect(textFrame(d, 0.5, 4).opacity).toBeGreaterThan(0)
    expect(textFrame(d, 2, 4).opacity).toBe(1)
    expect(textFrame(d, 4, 4).opacity).toBe(0)
  })

  it('types characters in', () => {
    const d = anim({ in: 'typewriter', inDuration: 1 })
    expect(textFrame(d, 0.5, 3).reveal).toEqual({ mode: 'chars', amount: 0.5 })
    expect(textFrame(d, 2, 3).reveal).toBeNull()
  })

  it('never lets in and out overlap past half the clip', () => {
    const d = anim({ in: 'fade', inDuration: 3, out: 'fade', outDuration: 3 })
    expect(textFrame(d, 1, 2).opacity).toBe(1)
  })

  it('highlights the word being spoken', () => {
    const d = {
      ...anim({ loop: 'highlight' }),
      content: 'một hai ba',
      words: [
        { start: 0, end: 1 },
        { start: 1, end: 2 },
        { start: 2, end: 3 },
      ],
    }
    expect(textFrame(d, 0.5, 3).highlight).toBe(0)
    expect(textFrame(d, 1.5, 3).highlight).toBe(1)
    expect(textFrame(d, 3, 3).highlight).toBe(2)
  })

  it('spreads words over the clip without AI times', () => {
    const times = wordTimes({ ...base, content: 'aa bbbb', words: null }, 2)
    expect(times).toHaveLength(2)
    expect(times[0].start).toBe(0)
    expect(times[1].end).toBeCloseTo(2)
    expect(times[1].end - times[1].start).toBeGreaterThan(times[0].end - times[0].start)
  })
})

describe('text clips in the project', () => {
  it('adds a selected text clip that counts toward the duration', () => {
    const { p, channelId, clipId } = withText()
    const clip = p.clips.find((c) => c.id === clipId)
    expect(clip?.kind).toBe('text')
    expect(clip?.start).toBe(1)
    expect(projectDuration(p)).toBe(4)
    const channel = p.tracks.find((t) => t.id === channelId)
    if (!channel) throw new Error('no channel')
    expect(channelLabel(p, channel)).toBe('Text')
  })

  it('refuses audio channels', () => {
    const { project, channel } = addChannel(emptyProject(), 'audio')
    const p = addTextClip(project, {
      channelId: channel.id,
      data: newTextData(preset),
      at: 0,
      duration: 3,
    })
    expect(p).toBe(project)
  })

  it('split duplicates the text', () => {
    const { p } = withText()
    const { project } = splitClips(p, 2)
    const texts = project.clips.filter((c) => c.kind === 'text')
    expect(texts).toHaveLength(2)
    expect(texts[0].text?.content).toBe(texts[1].text?.content)
  })

  it('shows on the scene with its animation frame', () => {
    const { p } = withText()
    const layers = layersAt(p, 2, () => undefined)
    expect(layers).toHaveLength(1)
    const layer = layers[0]
    expect(layer.kind).toBe('clip')
    if (layer.kind === 'clip') expect(layer.text?.opacity).toBe(1)
    expect(layersAt(p, 0.5, () => undefined)).toHaveLength(0)
  })

  it('drops word times when the words change', () => {
    const { p, clipId } = withText()
    const clip = p.clips.find((c) => c.id === clipId)
    if (!clip?.text) throw new Error('no text')
    const timed = setTextData(p, clipId, {
      ...clip.text,
      content: 'a b',
      words: [
        { start: 0, end: 1 },
        { start: 1, end: 2 },
      ],
    })
    const t1 = timed.clips.find((c) => c.id === clipId)?.text
    expect(t1?.words).toHaveLength(2)
    expect(timed.clips.find((c) => c.id === clipId)?.name).toBe('a b')
    const edited = setTextData(timed, clipId, { ...(t1 ?? clip.text), content: 'a b c' })
    expect(edited.clips.find((c) => c.id === clipId)?.text?.words).toBeNull()
  })
})

describe('captions', () => {
  const srt = `1
00:00:01,000 --> 00:00:02,500
Xin chào <i>các bạn</i>

2
00:00:03,000 --> 00:00:04,000
Hẹn gặp lại
`

  it('parses SRT and VTT, and writes SRT back', () => {
    const cues = parseSubtitles(srt)
    expect(cues).toEqual([
      { start: 1, end: 2.5, text: 'Xin chào các bạn' },
      { start: 3, end: 4, text: 'Hẹn gặp lại' },
    ])
    expect(parseSubtitles(toSrt(cues))).toEqual(cues)
    const vtt = parseSubtitles('WEBVTT\n\n00:01.000 --> 00:02.000 align:start\nHello\n')
    expect(vtt).toEqual([{ start: 1, end: 2, text: 'Hello' }])
  })

  it('splits long segments into readable captions with word times', () => {
    const cues = splitSegments(
      [
        {
          start: 0,
          end: 10,
          text: 'Đầu tiên, hãy chọn một bài hát thật hay. Sau đó cắt các đoạn phim thành những phần nhỏ.',
        },
      ],
      { maxChars: 26, maxDuration: 3 },
    )
    expect(cues.length).toBeGreaterThan(2)
    for (const c of cues) {
      expect(c.text.length).toBeLessThanOrEqual(26)
      expect(c.words).toHaveLength(c.text.split(' ').length)
    }
    for (let i = 1; i < cues.length; i++)
      expect(cues[i].start).toBeGreaterThanOrEqual(cues[i - 1].end)
  })

  it('lays linked caption clips and shares their style', () => {
    const { project, channel } = addChannel(emptyProject(), 'visual', 'Captions')
    const template = { ...newTextData(preset, ''), linked: true }
    const { project: p, added } = addCaptionClips(
      project,
      channel.id,
      parseSubtitles(srt),
      template,
      { x: 0, y: 300 },
    )
    expect(added).toBe(2)
    const [a, b] = p.clips
    expect(a.transform.y).toBe(300)
    if (!a.text) throw new Error('no text')
    const restyled = setTextData(p, a.id, { ...a.text, style: { ...a.text.style, size: 50 } })
    expect(restyled.clips.find((c) => c.id === b.id)?.text?.style.size).toBe(50)
    expect(restyled.clips.find((c) => c.id === b.id)?.text?.content).toBe('Hẹn gặp lại')
    const unlinked = setTextData(restyled, a.id, {
      ...a.text,
      linked: false,
      style: { ...a.text.style, size: 70 },
    })
    expect(unlinked.clips.find((c) => c.id === b.id)?.text?.style.size).toBe(50)
  })
})

describe('boxOf natural', () => {
  it('uses the text size as the scale 1 size', () => {
    const box = boxOf({ ...identityTransform, scale: 2 }, { width: 300, height: 100 }, frame, true)
    expect(box.width).toBe(600)
    expect(box.height).toBe(200)
  })
})
