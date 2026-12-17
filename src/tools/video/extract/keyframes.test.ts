import { describe, expect, it } from 'vitest'
import {
  buildFrameArgs,
  frameAt,
  frameFileName,
  frameStamp,
  isEmptyChunkFailure,
  parseShowinfoTime,
  planChunks,
  splitWebpStream,
} from './keyframes'

/** A minimal RIFF/WEBP container with `body` as its payload after "WEBP". */
function webp(body: number[]): number[] {
  const size = 4 + body.length
  const bytes = [...'RIFF'].map((c) => c.charCodeAt(0))
  bytes.push(size & 0xff, (size >> 8) & 0xff, (size >> 16) & 0xff, size >>> 24)
  bytes.push(...[...'WEBP'].map((c) => c.charCodeAt(0)), ...body)
  return size % 2 ? [...bytes, 0] : bytes
}

describe('splitWebpStream', () => {
  it('splits concatenated images by their RIFF sizes, padding included', () => {
    const a = webp([1, 2, 3, 4])
    const b = webp([0x52, 0x49, 0x46, 0x46, 9]) // odd size, holds "RIFF" in its body
    const images = splitWebpStream(new Uint8Array([...a, ...b]))
    expect(images.map((x) => [...x])).toEqual([a, b.slice(0, -1)])
  })

  it('returns nothing for empty or truncated data', () => {
    expect(splitWebpStream(new Uint8Array())).toEqual([])
    expect(splitWebpStream(new Uint8Array(webp([1, 2, 3, 4]).slice(0, -1)))).toEqual([])
  })
})

describe('parseShowinfoTime', () => {
  it('reads pts_time from showinfo lines only', () => {
    const line =
      '[Parsed_showinfo_1 @ 0x1a2b] n:   3 pts:  90000 pts_time:12.345  duration: 1 fmt:yuvj420p'
    expect(parseShowinfoTime(line)).toBe(12.345)
    expect(parseShowinfoTime('[Parsed_showinfo_0 @ 0x1] n:0 pts:0 pts_time:0 pos:48')).toBe(0)
    expect(parseShowinfoTime('frame=  12 fps=0.0 time=00:00:12.34')).toBeUndefined()
  })
})

describe('planChunks', () => {
  it('cuts keyframe mode into minute chunks covering the whole video', () => {
    expect(planChunks(150, { mode: 'keyframes', interval: 5 })).toEqual([
      { start: 0, duration: 60 },
      { start: 60, duration: 60 },
      { start: 120, duration: 30 },
    ])
  })

  it('keeps interval chunks a multiple of the interval', () => {
    const chunks = planChunks(100, { mode: 'interval', interval: 7 })
    expect(chunks[0]).toEqual({ start: 0, duration: 35 })
    expect(chunks.every((c) => c.start % 7 === 0)).toBe(true)
  })

  it('falls back to one open chunk when the duration is unknown', () => {
    expect(planChunks(Number.NaN, { mode: 'scene', interval: 5 })).toEqual([
      { start: 0, duration: 0 },
    ])
  })
})

describe('buildFrameArgs', () => {
  it('decodes only keyframes in keyframe mode and seeks before the input', () => {
    const args = buildFrameArgs(
      'in.mp4',
      'out.webp',
      { start: 60, duration: 60 },
      {
        mode: 'keyframes',
        interval: 5,
      },
    )
    expect(args.slice(0, 8)).toEqual([
      '-hide_banner',
      '-skip_frame',
      'nokey',
      '-ss',
      '60',
      '-t',
      '60',
      '-i',
    ])
    expect(args[args.indexOf('-vf') + 1]).toBe('showinfo')
    expect(args.at(-1)).toBe('out.webp')
  })

  it('keeps the first frame only in the first scene chunk', () => {
    const vf = (start: number) => {
      const args = buildFrameArgs('i', 'o', { start, duration: 20 }, { mode: 'scene', interval: 5 })
      return args[args.indexOf('-vf') + 1]
    }
    expect(vf(0)).toBe("select='eq(n,0)+gt(scene,0.3)',showinfo")
    expect(vf(20)).toBe("select='gt(scene,0.3)',showinfo")
  })
})

describe('file names', () => {
  it('stamps frames so names sort in time order', () => {
    expect(frameStamp(42.25)).toBe('00m42s250')
    expect(frameStamp(3725)).toBe('1h02m05s000')
    expect(frameFileName('trip.final.mp4', 0.5, 'png')).toBe('trip.final - 00m00s500.png')
  })
})

describe('frameAt', () => {
  it('finds the last frame at or before a time', () => {
    const times = [0, 2, 4, 6]
    expect(frameAt(times, 3.9)).toBe(1)
    expect(frameAt(times, 4)).toBe(2)
    expect(frameAt(times, 99)).toBe(3)
    expect(frameAt([1], 0.5)).toBe(-1)
  })
})

describe('isEmptyChunkFailure', () => {
  it('recognizes a chunk that kept no frames', () => {
    expect(
      isEmptyChunkFailure([
        '[out#0/image2pipe @ 0x1] Nothing was written into output file, because at least one of its streams received no packets.',
      ]),
    ).toBe(true)
    expect(isEmptyChunkFailure(['Invalid data found when processing input'])).toBe(false)
  })
})
