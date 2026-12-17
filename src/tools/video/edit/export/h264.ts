/**
 * Pure helpers for the export: H.264 codec strings to try, turning encoder
 * output into an Annex B stream, and the ffmpeg arguments that wrap it and
 * the mixed audio into an MP4. Unit-tested.
 */

/**
 * Codec strings to offer the encoder, best first: High, Main, then Baseline
 * profile. Level 4.0 covers 1080p at 30 fps; bigger or faster needs 4.2.
 */
export function codecCandidates(width: number, height: number, fps: number): string[] {
  const macroblocks = Math.ceil(width / 16) * Math.ceil(height / 16)
  const level = macroblocks <= 8192 && fps <= 30 ? '28' : '2a'
  return [`avc1.6400${level}`, `avc1.4d00${level}`, `avc1.42e0${level}`]
}

/** True when the bytes already start with an Annex B start code. */
export function isAnnexB(data: Uint8Array): boolean {
  return (
    (data.length >= 4 && data[0] === 0 && data[1] === 0 && data[2] === 0 && data[3] === 1) ||
    (data.length >= 3 && data[0] === 0 && data[1] === 0 && data[2] === 1)
  )
}

export interface AvcConfig {
  lengthSize: number
  sps: Uint8Array[]
  pps: Uint8Array[]
}

/** Reads an avcC box (the encoder's `description`): NAL length size, SPS and PPS. */
export function parseAvcC(description: Uint8Array): AvcConfig {
  const d = description
  if (d.length < 7 || d[0] !== 1) throw new Error('Not an avcC record.')
  const lengthSize = (d[4] & 0x03) + 1
  let i = 5
  const sps: Uint8Array[] = []
  const pps: Uint8Array[] = []
  const spsCount = d[i++] & 0x1f
  for (let n = 0; n < spsCount; n++) {
    const len = (d[i] << 8) | d[i + 1]
    i += 2
    sps.push(d.subarray(i, i + len))
    i += len
  }
  const ppsCount = d[i++]
  for (let n = 0; n < ppsCount; n++) {
    const len = (d[i] << 8) | d[i + 1]
    i += 2
    pps.push(d.subarray(i, i + len))
    i += len
  }
  return { lengthSize, sps, pps }
}

const START = [0, 0, 0, 1]

/**
 * Length-prefixed NAL units to Annex B. Keyframes get the SPS and PPS in
 * front, so the raw stream can be read from any keyframe.
 */
export function toAnnexB(data: Uint8Array, config: AvcConfig, keyFrame: boolean): Uint8Array {
  const parts: Uint8Array[] = []
  const start = Uint8Array.from(START)
  if (keyFrame) {
    for (const nal of [...config.sps, ...config.pps]) parts.push(start, nal)
  }
  let i = 0
  while (i + config.lengthSize <= data.length) {
    let len = 0
    for (let k = 0; k < config.lengthSize; k++) len = len * 256 + data[i + k]
    i += config.lengthSize
    parts.push(start, data.subarray(i, Math.min(data.length, i + len)))
    i += len
  }
  return concat(parts)
}

/** Joins byte chunks into one array. */
export function concat(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const out = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

/**
 * ffmpeg arguments: the raw H.264 stream is copied as is (no re-encode) and
 * the float mix, if any, is encoded to AAC.
 */
export function muxArgs({
  video,
  audio,
  output,
  fps,
  sampleRate,
  audioKbps,
  title,
}: {
  video: string
  audio: string | null
  output: string
  fps: number
  sampleRate: number
  audioKbps: number
  title: string
}): string[] {
  return [
    '-hide_banner',
    '-fflags',
    '+genpts',
    '-framerate',
    String(fps),
    '-i',
    video,
    ...(audio ? ['-f', 'f32le', '-ar', String(sampleRate), '-ac', '2', '-i', audio] : []),
    '-map',
    '0:v:0',
    ...(audio ? ['-map', '1:a:0', '-c:a', 'aac', '-b:a', `${audioKbps}k`] : []),
    '-c:v',
    'copy',
    '-metadata',
    `title=${title}`,
    '-movflags',
    '+faststart',
    '-y',
    output,
  ]
}

/** "My video" → "My video.mp4"; strips characters file systems reject. */
export function videoFileName(name: string): string {
  const base =
    name
      .replace(/[\\/:*?"<>|]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Video'
  return `${base}.mp4`
}
