import { landmarkAt } from '../character/figure'
import { type CharacterSpec, closeShot, poseOf, proportionsOf } from '../character/spec'
import type { Subject } from './shot'

/**
 * The person of Character Create as the camera sees them: their real
 * eye and body heights (lower when the pose sits), and the frame the framing
 * puts on them, which with the lens sets the distance.
 */
export function characterSubject(spec: CharacterSpec): Subject {
  const p = proportionsOf(spec)
  const seat = poseOf(spec)?.seat ?? 'none'
  // Sitting takes about seven tenths of the standing height; on the floor, half.
  const top = Math.round(spec.cm * (seat === 'none' ? 1 : seat === 'floor' ? 0.5 : 0.72))
  const at = (heads: number) => Math.round(top - p.headCm * landmarkAt(p, heads))
  const upper: [number, string][] = [
    [Math.round(top - p.headCm / 2), 'their eyes'],
    [at(1.33), 'their shoulders'],
    [at(2), 'their chest'],
    [at(2.9), 'their waist'],
  ]
  const lower: [number, string][] =
    seat === 'none'
      ? [
          [at(3.33), 'their hips'],
          [at(5.85), 'their knees'],
        ]
      : seat === 'floor'
        ? []
        : [[Math.round(spec.cm * 0.28), 'their knees']]
  const frameCm =
    !spec.turnaround && spec.framing !== 'full'
      ? closeShot(spec, spec.framing).frameCm
      : // The full figure with some space above and below.
        top * 1.12
  return {
    noun: 'the person',
    topCm: top,
    eyeCm: upper[0][0],
    marks: [...upper, ...lower],
    frameCm,
  }
}
