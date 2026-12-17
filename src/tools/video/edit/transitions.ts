/**
 * The 30 transitions between neighbouring clips on a channel. Each has an
 * index into the transition shader, and a CSS sketch for the picker tile.
 * Pure and unit-tested.
 */

export type TransitionGroup = 'Basic' | 'Slide' | 'Wipe' | 'Shape' | 'Zoom & 3D' | 'Effects'
export const transitionGroups: TransitionGroup[] = [
  'Basic',
  'Slide',
  'Wipe',
  'Shape',
  'Zoom & 3D',
  'Effects',
]

export interface TransitionDef {
  id: string
  name: string
  group: TransitionGroup
  /** Case number in the transition shader. */
  shader: number
  /** Inline style for the incoming (B) layer of the picker tile. */
  tile: string
}

const t = (
  id: string,
  name: string,
  group: TransitionGroup,
  shader: number,
  tile: string,
): TransitionDef => ({ id, name, group, shader, tile })

export const transitions: TransitionDef[] = [
  t('cross-dissolve', 'Cross Dissolve', 'Basic', 1, 'opacity:0.5'),
  t(
    'fade-black',
    'Fade to Black',
    'Basic',
    2,
    'background:linear-gradient(90deg,#4f46e5,#000 50%,#db2777)',
  ),
  t(
    'fade-white',
    'Fade to White',
    'Basic',
    3,
    'background:linear-gradient(90deg,#4f46e5,#fff 50%,#db2777)',
  ),
  t(
    'dip-color',
    'Dip to Color',
    'Basic',
    4,
    'background:linear-gradient(90deg,#4f46e5,#a855f7 50%,#db2777)',
  ),
  t('flash', 'Flash', 'Basic', 5, 'background:radial-gradient(circle,#fff 20%,#db2777 70%)'),
  t('slide-left', 'Slide Left', 'Slide', 6, 'left:45%'),
  t('slide-right', 'Slide Right', 'Slide', 7, 'right:45%'),
  t('slide-up', 'Slide Up', 'Slide', 8, 'top:45%'),
  t('slide-down', 'Slide Down', 'Slide', 9, 'bottom:45%'),
  t('push-left', 'Push Left', 'Slide', 10, 'left:50%;box-shadow:-40px 0 0 #312e81'),
  t('push-right', 'Push Right', 'Slide', 11, 'right:50%;box-shadow:40px 0 0 #312e81'),
  t('wipe-left', 'Wipe Left', 'Wipe', 12, 'clip-path:inset(0 0 0 50%)'),
  t('wipe-right', 'Wipe Right', 'Wipe', 13, 'clip-path:inset(0 50% 0 0)'),
  t('wipe-up', 'Wipe Up', 'Wipe', 14, 'clip-path:inset(50% 0 0 0)'),
  t('wipe-down', 'Wipe Down', 'Wipe', 15, 'clip-path:inset(0 0 50% 0)'),
  t('diagonal-wipe', 'Diagonal Wipe', 'Wipe', 16, 'clip-path:polygon(100% 0,100% 100%,0 100%)'),
  t(
    'clock-wipe',
    'Clock Wipe',
    'Wipe',
    17,
    'background:conic-gradient(#db2777 0 220deg,transparent 220deg)',
  ),
  t(
    'blinds',
    'Blinds',
    'Wipe',
    18,
    'background:repeating-linear-gradient(90deg,#db2777 0 9px,transparent 9px 18px)',
  ),
  t('barn-door', 'Barn Door', 'Wipe', 19, 'clip-path:inset(0 30%)'),
  t('circle-open', 'Circle Open', 'Shape', 20, 'clip-path:circle(32% at 50% 50%)'),
  t(
    'circle-close',
    'Circle Close',
    'Shape',
    21,
    'background:radial-gradient(circle,transparent 30%,#db2777 31%)',
  ),
  t('diamond', 'Diamond', 'Shape', 22, 'clip-path:polygon(50% 8%,85% 50%,50% 92%,15% 50%)'),
  t(
    'heart',
    'Heart',
    'Shape',
    23,
    'clip-path:polygon(50% 90%,15% 55%,15% 30%,32% 18%,50% 32%,68% 18%,85% 30%,85% 55%)',
  ),
  t('zoom-in', 'Zoom In', 'Zoom & 3D', 24, 'inset:22% 28%;border-radius:4px'),
  t('zoom-out', 'Zoom Out', 'Zoom & 3D', 25, 'inset:-10%;opacity:0.6'),
  t('spin', 'Spin', 'Zoom & 3D', 26, 'inset:18% 26%;transform:rotate(25deg)'),
  t('flip', 'Flip', 'Zoom & 3D', 27, 'inset:10% 35%;transform:perspective(80px) rotateY(35deg)'),
  t(
    'cube',
    'Cube',
    'Zoom & 3D',
    28,
    'left:48%;transform:perspective(90px) rotateY(-30deg);transform-origin:left center',
  ),
  t('blur', 'Blur', 'Effects', 29, 'opacity:0.55;filter:blur(4px)'),
  t(
    'glitch',
    'Glitch',
    'Effects',
    30,
    'background:repeating-linear-gradient(180deg,#db2777 0 6px,#22d3ee 6px 8px,transparent 8px 14px)',
  ),
]

export const transitionById = (id: string) => transitions.find((x) => x.id === id)

export type Easing = 'ease-in-out' | 'linear' | 'ease-in' | 'ease-out'
export const easings: { value: Easing; label: string }[] = [
  { value: 'ease-in-out', label: 'Ease in out' },
  { value: 'linear', label: 'Linear' },
  { value: 'ease-in', label: 'Ease in' },
  { value: 'ease-out', label: 'Ease out' },
]

export interface TransitionSettings {
  id: string
  /** Seconds, centered on the cut. */
  duration: number
  easing: Easing
}

/** Timing the next new transition starts with: the last one the user set. */
export type TransitionDefaults = Pick<TransitionSettings, 'duration' | 'easing'>

export const MIN_TRANSITION = 0.1
export const MAX_TRANSITION = 5
/** One-click durations in the Transition tab, in seconds. */
export const durationPresets = [0.3, 0.5, 1, 1.5, 2, 3]
export const defaultTransition: TransitionSettings = {
  id: 'cross-dissolve',
  // Long enough to read as a smooth blend, short enough to keep the pace.
  duration: 1,
  easing: 'ease-in-out',
}

/** Maps linear progress 0..1 through the easing curve. */
export function ease(progress: number, easing: Easing): number {
  const x = Math.min(1, Math.max(0, progress))
  switch (easing) {
    case 'linear':
      return x
    case 'ease-in':
      return x * x
    case 'ease-out':
      return 1 - (1 - x) * (1 - x)
    case 'ease-in-out':
      return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2
  }
}
