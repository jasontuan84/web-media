import { describe, expect, it } from 'vitest'
import { parseProbe } from './probe'

describe('parseProbe', () => {
  it('reads duration and the first audio and video streams', () => {
    const info = parseProbe([
      "Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'job1.mp4':",
      '  Duration: 00:01:02.50, start: 0.000000, bitrate: 2210 kb/s',
      '  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709, progressive), 1280x720 [SAR 1:1 DAR 16:9], 2080 kb/s, 30 fps',
      '  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s (default)',
    ])
    expect(info).toEqual({
      duration: 62.5,
      video: { codec: 'h264', width: 1280, height: 720 },
      audio: { codec: 'aac', sampleRate: 48000, channels: 'stereo' },
    })
  })

  it('ignores cover art and handles hours', () => {
    const info = parseProbe([
      '  Duration: 01:00:03.03, start: 0.025057, bitrate: 193 kb/s',
      '  Stream #0:0: Audio: mp3, 44100 Hz, mono, fltp, 192 kb/s',
      '  Stream #0:1: Video: mjpeg (Baseline), yuvj420p, 600x600, 90k tbn (attached pic)',
    ])
    expect(info.duration).toBeCloseTo(3603.03)
    expect(info.audio).toEqual({ codec: 'mp3', sampleRate: 44100, channels: 'mono' })
    expect(info.video).toBeUndefined()
  })

  it('reports nothing for garbage', () => {
    expect(parseProbe(['job1.txt: Invalid data found when processing input'])).toEqual({})
  })
})
