import { describe, expect, it } from 'vitest'
import { mimeOf } from '@/lib/mime'
import { setPendingFiles, takePendingFile, takePendingFiles } from '@/lib/pendingFile'
import { categories, visibleCategories } from './categories'
import { categoryForFile, matchesMime, tools, toolsForFiles, toolsIn } from './registry'

const file = (name: string, type = '') => new File([new Uint8Array(1)], name, { type })

describe('mimeOf', () => {
  it('keeps a real MIME type', () => {
    expect(mimeOf(file('a.bin', 'image/png'))).toBe('image/png')
  })

  it('guesses from the extension when the type is missing or generic', () => {
    expect(mimeOf(file('IMG_0001.HEIC'))).toBe('image/heic')
    expect(mimeOf(file('clip.mov', 'application/octet-stream'))).toBe('video/quicktime')
    expect(mimeOf(file('song.opus'))).toBe('audio/ogg')
    expect(mimeOf(file('notes.txt'))).toBe('')
  })
})

describe('matchesMime', () => {
  it('handles wildcards and exact types', () => {
    expect(matchesMime('image/heic', ['image/*'])).toBe(true)
    expect(matchesMime('video/mp4', ['audio/*'])).toBe(false)
    expect(matchesMime('audio/flac', ['audio/mpeg', 'audio/flac'])).toBe(true)
  })
})

describe('categoryForFile', () => {
  it('uses the extension for files without a type', () => {
    expect(categoryForFile(file('IMG_0001.heic'))).toBe('image')
    expect(categoryForFile(file('a.mp4', 'video/mp4'))).toBe('video')
    expect(categoryForFile(file('a.wav', 'audio/wav'))).toBe('audio')
    expect(categoryForFile(file('a.txt'))).toBeUndefined()
  })
})

describe('toolsForFiles', () => {
  const slugs = (files: File[]) => toolsForFiles(files).map((tool) => tool.slug)

  it('puts tools of the files’ own category first', () => {
    const images = slugs([file('a.jpg', 'image/jpeg'), file('b.heic')])
    expect(images[0]).toBe('image-convert')
    expect(images).toContain('video-edit') // the editor takes images too

    const video = slugs([file('a.mp4', 'video/mp4')])
    expect(video.slice(0, 3).every((slug) => slug.startsWith('video-'))).toBe(true)
    expect(video).toContain('audio-split')
  })

  it('ranks tools that take one file last when there are several', () => {
    const list = toolsForFiles([file('a.mp4', 'video/mp4'), file('b.mp4', 'video/mp4')])
    const firstSingle = list.findIndex((tool) => !tool.multiple && tool.category === 'video')
    const lastMulti = list.findLastIndex((tool) => tool.multiple && tool.category === 'video')
    expect(firstSingle).toBeGreaterThan(lastMulti)
  })

  it('keeps only tools that take every file', () => {
    expect(slugs([file('a.mp4', 'video/mp4'), file('b.jpg', 'image/jpeg')])).toEqual(['video-edit'])
    expect(slugs([file('a.txt', 'text/plain')])).toEqual([])
  })
})

describe('pending files', () => {
  it('hands over every file, or the first, once', () => {
    setPendingFiles([file('a.jpg'), file('b.jpg')])
    expect(takePendingFiles().map((f) => f.name)).toEqual(['a.jpg', 'b.jpg'])
    expect(takePendingFiles()).toEqual([])

    setPendingFiles([file('a.jpg'), file('b.jpg')])
    expect(takePendingFile()?.name).toBe('a.jpg')
    expect(takePendingFile()).toBeNull()
  })
})

describe('Workflow, a menu of its own', () => {
  it('is listed only once an AI service is connected', () => {
    const workflow = tools.find((t) => t.slug === 'image-workflow')
    expect(workflow?.requires).toBe('fal')
    expect(toolsIn('workflow', false)).toEqual([])
    expect(toolsIn('workflow', true).map((t) => t.slug)).toEqual(['image-workflow'])
    expect(visibleCategories(false)).not.toContain('workflow')
    expect(visibleCategories(true)).toContain('workflow')
  })

  it('is not in the Images menu, and its header word opens the tool', () => {
    expect(toolsIn('image', true).some((t) => t.slug === 'image-workflow')).toBe(false)
    expect(categories.workflow.opens).toBe('image-workflow')
  })
})
