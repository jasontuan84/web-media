/** Encodes planar float channels as a 16-bit PCM WAV: plays everywhere, small enough to preview. */
export function encodeWav(channels: Float32Array[], sampleRate: number): Blob {
  const count = channels.length
  const frames = channels[0]?.length ?? 0
  const dataBytes = frames * count * 2
  const buffer = new ArrayBuffer(44 + dataBytes)
  const view = new DataView(buffer)
  const text = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  text(0, 'RIFF')
  view.setUint32(4, 36 + dataBytes, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, count, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * count * 2, true)
  view.setUint16(32, count * 2, true)
  view.setUint16(34, 16, true)
  text(36, 'data')
  view.setUint32(40, dataBytes, true)
  let offset = 44
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < count; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]))
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
      offset += 2
    }
  }
  return new Blob([buffer], { type: 'audio/wav' })
}

/** Interleaves planar channels into raw little-endian float32 bytes (ffmpeg `-f f32le`). */
export function interleaveF32(channels: Float32Array[]): Uint8Array<ArrayBuffer> {
  const count = channels.length
  const frames = channels[0]?.length ?? 0
  const out = new Float32Array(frames * count)
  for (let i = 0; i < frames; i++)
    for (let c = 0; c < count; c++) out[i * count + c] = channels[c][i]
  return new Uint8Array(out.buffer)
}

/** Splits interleaved float32 samples into planar channels. */
export function deinterleave(data: Float32Array, count: number): Float32Array[] {
  const frames = Math.floor(data.length / count)
  const channels = Array.from({ length: count }, () => new Float32Array(frames))
  for (let i = 0; i < frames; i++)
    for (let c = 0; c < count; c++) channels[c][i] = data[i * count + c]
  return channels
}
