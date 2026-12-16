/** What `ffmpeg -i` says about a file, parsed from its log. */
export interface ProbeInfo {
  duration?: number
  audio?: { codec: string; sampleRate?: number; channels?: string }
  /** A real video stream; cover art ("attached pic") does not count. */
  video?: { codec: string; width?: number; height?: number }
}

export function parseProbe(lines: string[]): ProbeInfo {
  const info: ProbeInfo = {}
  for (const line of lines) {
    const duration = line.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/)
    if (duration && info.duration === undefined) {
      info.duration = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
    }
    const audio = line.match(/Stream #\d+:\d+.*?: Audio: (\w+)/)
    if (audio && !info.audio) {
      info.audio = {
        codec: audio[1],
        sampleRate: Number(line.match(/(\d+) Hz/)?.[1]) || undefined,
        channels: line.match(/Hz, ([^,]+),/)?.[1],
      }
    }
    const video = line.match(/Stream #\d+:\d+.*?: Video: (\w+)/)
    if (video && !info.video && !line.includes('attached pic')) {
      const size = line.match(/, (\d{2,5})x(\d{2,5})/)
      info.video = {
        codec: video[1],
        width: size ? Number(size[1]) : undefined,
        height: size ? Number(size[2]) : undefined,
      }
    }
  }
  return info
}
