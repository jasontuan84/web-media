import { describe, expect, it } from 'vitest'
import {
  codecCandidates,
  concat,
  isAnnexB,
  muxArgs,
  parseAvcC,
  toAnnexB,
  videoFileName,
} from './h264'

describe('h264', () => {
  it('picks level 4.0 for 1080p30 and 4.2 beyond', () => {
    expect(codecCandidates(1080, 1920, 30)[0]).toBe('avc1.640028')
    expect(codecCandidates(1080, 1920, 60)[0]).toBe('avc1.64002a')
    expect(codecCandidates(2520, 1080, 30)[0]).toBe('avc1.64002a')
    expect(codecCandidates(720, 1280, 30)).toHaveLength(3)
  })

  it('reads an avcC record and converts length-prefixed NAL units', () => {
    const sps = [0x67, 0x64, 0x00, 0x28]
    const pps = [0x68, 0xee]
    const avcC = Uint8Array.from([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 4, ...sps, 1, 0, 2, ...pps])
    const config = parseAvcC(avcC)
    expect(config.lengthSize).toBe(4)
    expect([...config.sps[0]]).toEqual(sps)
    expect([...config.pps[0]]).toEqual(pps)

    const frame = Uint8Array.from([0, 0, 0, 2, 0x65, 0x88, 0, 0, 0, 1, 0x06])
    const key = toAnnexB(frame, config, true)
    expect([...key]).toEqual([
      0,
      0,
      0,
      1,
      ...sps,
      0,
      0,
      0,
      1,
      ...pps,
      0,
      0,
      0,
      1,
      0x65,
      0x88,
      0,
      0,
      0,
      1,
      0x06,
    ])
    expect(isAnnexB(key)).toBe(true)
    expect([...toAnnexB(frame, config, false)]).toEqual([0, 0, 0, 1, 0x65, 0x88, 0, 0, 0, 1, 0x06])
    expect(isAnnexB(frame)).toBe(false)
  })

  it('joins chunks', () => {
    expect([...concat([Uint8Array.from([1]), Uint8Array.from([2, 3])])]).toEqual([1, 2, 3])
  })

  it('copies the video stream and encodes the mix to AAC', () => {
    const args = muxArgs({
      video: 'v.h264',
      audio: 'a.raw',
      output: 'o.mp4',
      fps: 30,
      sampleRate: 48000,
      audioKbps: 192,
      title: 'T',
    })
    expect(args.join(' ')).toContain('-framerate 30 -i v.h264 -f f32le -ar 48000 -ac 2 -i a.raw')
    expect(args.join(' ')).toContain('-c:a aac -b:a 192k -c:v copy')
    const silent = muxArgs({
      video: 'v.h264',
      audio: null,
      output: 'o.mp4',
      fps: 25,
      sampleRate: 48000,
      audioKbps: 192,
      title: 'T',
    })
    expect(silent).not.toContain('aac')
    expect(videoFileName(' My: clip ')).toBe('My clip.mp4')
  })
})
