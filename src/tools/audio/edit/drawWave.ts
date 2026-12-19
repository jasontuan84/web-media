import { type Clip, fadeEnvelope } from './project'
import { PEAK_RATE } from './sources'

/**
 * Draws the part of a clip's waveform that is on screen into `canvas`.
 * `from` and `width` are in CSS pixels from the clip's left edge. Bars follow
 * the clip gain and fades, so what you see is what you hear.
 */
export function drawWave(
  canvas: HTMLCanvasElement,
  peaks: Float32Array,
  clip: Pick<Clip, 'offset' | 'duration' | 'gain' | 'fadeIn' | 'fadeOut' | 'speed'>,
  pps: number,
  from: number,
  width: number,
  height: number,
  color: string,
) {
  const dpr = window.devicePixelRatio || 1
  const w = Math.max(1, Math.round(width * dpr))
  const h = Math.max(1, Math.round(height * dpr))
  if (canvas.width !== w) canvas.width = w
  if (canvas.height !== h) canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = color

  const fadeShape = { duration: clip.duration, gain: 1, fadeIn: clip.fadeIn, fadeOut: clip.fadeOut }
  const envelopeAt = (t: number) =>
    clip.fadeIn || clip.fadeOut ? fadeEnvelope(fadeShape, t)[0].value : 1
  const mid = h / 2
  // One bar per 2 device pixels at most, with a gap once there is room for it.
  const step = Math.max(1, Math.round(dpr * (pps > 40 ? 3 : 2)))
  const bar = Math.max(1, step - (step > 2 ? 1 : 0))
  for (let x = 0; x < w; x += step) {
    const t0 = (from + x / dpr) / pps
    const t1 = (from + (x + step) / dpr) / pps
    if (t0 >= clip.duration) break
    const speed = clip.speed ?? 1
    const b0 = Math.floor((clip.offset + t0 * speed) * PEAK_RATE)
    const b1 = Math.max(
      b0 + 1,
      Math.ceil((clip.offset + Math.min(t1, clip.duration) * speed) * PEAK_RATE),
    )
    let peak = 0
    for (let b = b0; b < b1 && b < peaks.length; b++) if (peaks[b] > peak) peak = peaks[b]
    const level = Math.min(1, peak * clip.gain * envelopeAt((t0 + t1) / 2))
    // A square-root curve keeps quiet passages visible without flattening loud ones.
    const half = Math.max(0.5 * dpr, Math.sqrt(level) * (mid - dpr))
    ctx.fillRect(x, mid - half, bar, half * 2)
  }
}
