/**
 * Body proportions from a height. Image models do not understand "175 cm":
 * nothing in a photo gives them a scale. What they do follow is proportions,
 * so a height written in the details becomes the head-to-body ratio, leg
 * length and landmarks of a well-proportioned person that tall, the way a
 * fashion figure is drawn in head lengths.
 *
 * Averages and spreads are rounded adult figures (about 162 ± 7 cm for women,
 * 175 ± 7 cm for men); a taller person than average gets a little more than
 * the average 7.5 heads and slightly longer legs, capped at 8.25 heads and
 * 50% legs, so nobody is stretched past a real human build.
 */

export type BodyGender = 'female' | 'male'

export interface HeightSpec {
  cm: number
  gender?: BodyGender
  /** The words the height was read from, e.g. "1m75". */
  source: string
}

/**
 * The height a new figure starts at: tall fashion-model builds, so clothes
 * and characters read as on a runway. Used by Character Create and the
 * mannequin of Fashion Item Extraction, in the tools and in Image Workflow.
 */
export const DEFAULT_HEIGHTS: Record<BodyGender, number> = { female: 175, male: 192 }

/** The age a new character starts at. */
export const DEFAULT_AGE = 24

/**
 * The height to show after switching gender: the new gender's default when
 * the height was still the old one's, else the height as it was set.
 */
export function heightForGender(cm: number, from: BodyGender, to: BodyGender): number {
  return from !== to && cm === DEFAULT_HEIGHTS[from] ? DEFAULT_HEIGHTS[to] : cm
}

const MIN_CM = 120
const MAX_CM = 220

const FEMALE =
  /\b(female|woman|women|girl|lady|she|her)\b|(?:^|[\s,.(])(nữ|cô gái|cô ấy|chị ấy|bạn nữ|người mẫu nữ)(?=$|[\s,.)])/i
const MALE =
  /\b(male|man|men|boy|guy|he|his)\b|(?:^|[\s,.(])(nam giới|bạn nam|chàng trai|anh ấy|người mẫu nam|đàn ông)(?=$|[\s,.)])/i

const inRange = (cm: number) => cm >= MIN_CM && cm <= MAX_CM

/**
 * The first height in the details: "175cm", "175 cm", "1m75", "1m7",
 * "1.75m", "1,75 m", "5'9\"" or "5 ft 9". Undefined when there is none.
 */
export function parseHeight(details: string): HeightSpec | undefined {
  const text = details.normalize('NFC')
  const gender = FEMALE.test(text) ? 'female' : MALE.test(text) ? 'male' : undefined
  const found = (cm: number, source: string): HeightSpec | undefined =>
    inRange(cm) ? { cm: Math.round(cm), gender, source } : undefined

  const patterns: [RegExp, (m: RegExpMatchArray) => number][] = [
    [/(\d{3})\s*cm\b/i, (m) => Number(m[1])],
    [/\b([12])\s*m\s*(\d{1,2})\b/i, (m) => Number(m[1]) * 100 + Number(m[2].padEnd(2, '0'))],
    [/\b([12])[.,](\d{1,2})\s*m\b/i, (m) => Number(m[1]) * 100 + Number(m[2].padEnd(2, '0'))],
    [
      /\b([4-7])\s*(?:'|’|ft|feet|foot)\s*(\d{1,2})?\s*(?:"|”|''|in|inch|inches)?/i,
      (m) => (Number(m[1]) * 12 + Number(m[2] ?? 0)) * 2.54,
    ],
  ]
  for (const [pattern, toCm] of patterns) {
    const match = text.match(pattern)
    if (match) {
      const spec = found(toCm(match), match[0].trim())
      if (spec) return spec
    }
  }
  return undefined
}

const NORMS: Record<BodyGender | 'any', { mean: number; sd: number }> = {
  female: { mean: 162, sd: 7 },
  male: { mean: 175, sd: 7 },
  any: { mean: 168, sd: 9 },
}

/** Adults are measured against the norms above from this age. */
export const ADULT_AGE = 18

/**
 * How a growing body is built at each age, before the height nudges it:
 * [age, head lengths, floor-to-crotch share, shoulders (girls), shoulders (boys)].
 * Rounded from growth references and figure-drawing proportions: a toddler is
 * about 4.5 heads with short legs, a teenager nears the adult 7.5.
 */
const GROWTH: [number, number, number, number, number][] = [
  [2, 4.5, 0.4, 0.215, 0.215],
  [3, 4.75, 0.41, 0.215, 0.215],
  [5, 5.25, 0.43, 0.215, 0.215],
  [6, 5.5, 0.44, 0.215, 0.215],
  [8, 6, 0.45, 0.215, 0.215],
  [10, 6.5, 0.46, 0.215, 0.215],
  [12, 6.75, 0.465, 0.22, 0.22],
  [14, 7, 0.47, 0.222, 0.232],
  [16, 7.25, 0.47, 0.225, 0.24],
  [18, 7.5, 0.47, 0.225, 0.245],
]

/** Median height and spread by age, rounded: [age, girls, boys, sd]. */
const HEIGHTS: [number, number, number, number][] = [
  [2, 86, 87, 3.5],
  [3, 95, 96, 4],
  [4, 102, 103, 4.3],
  [5, 109, 110, 4.6],
  [6, 115, 116, 5],
  [8, 127, 128, 5.6],
  [10, 138, 138, 6.2],
  [12, 151, 149, 7],
  [14, 160, 164, 7],
  [16, 162, 173, 7],
  [18, 162, 175, 7],
]

/** Youngest age the tables cover. */
export const MIN_AGE = 2

/** Row of a table at an age, each column interpolated between the ages around it. */
function rowAt<T extends number[]>(table: T[], age: number): T {
  const first = table[0]
  const last = table[table.length - 1]
  if (age <= first[0]) return first
  if (age >= last[0]) return last
  for (let i = 1; i < table.length; i++) {
    const [a, b] = [table[i - 1], table[i]]
    if (age <= b[0]) {
      const t = (age - a[0]) / (b[0] - a[0])
      return a.map((v, j) => v + (b[j] - v) * t) as T
    }
  }
  return last
}

/** The usual height at an age: median, spread, and the range most people fall in (±2 sd). */
export function typicalHeight(age: number, gender?: BodyGender) {
  if (age >= ADULT_AGE) {
    const n = NORMS[gender ?? 'any']
    return {
      mean: n.mean,
      sd: n.sd,
      low: Math.round(n.mean - 2 * n.sd),
      high: Math.round(n.mean + 2 * n.sd),
    }
  }
  const [, girls, boys, sd] = rowAt(HEIGHTS, age)
  const mean = gender === 'female' ? girls : gender === 'male' ? boys : (girls + boys) / 2
  return { mean, sd, low: Math.round(mean - 2 * sd), high: Math.round(mean + 2 * sd) }
}

/** How far a height is from the usual one at that age, in spreads. */
export function heightScore(cm: number, age: number, gender?: BodyGender): number {
  const { mean, sd } = typicalHeight(age, gender)
  return (cm - mean) / sd
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number, step: number) => Math.round(v / step) * step

export interface Proportions {
  cm: number
  gender?: BodyGender
  /** Set for a child or teenager; adults leave it out. */
  age?: number
  /** Total height in head lengths. */
  heads: number
  headCm: number
  /** Floor to crotch, as a share of the height. */
  legShare: number
  legCm: number
  /** Shoulder width (outer edges), as a share of the height. */
  shoulderShare: number
  shoulderCm: number
  /**
   * Where each landmark sits, in head lengths from the top of the head, on an
   * 8-head fashion figure scaled to this person's number of heads.
   */
  landmarks: { name: string; heads: number }[]
}

/** Landmarks of the 8-head fashion figure: chin at 1, crotch at 4, feet at 8. */
const FIGURE_8: { name: string; at: number }[] = [
  { name: 'chin', at: 1 },
  { name: 'shoulders', at: 1.33 },
  { name: 'bust', at: 2 },
  { name: 'waist', at: 2.9 },
  { name: 'hips', at: 3.33 },
  { name: 'crotch', at: 4 },
  { name: 'fingertips', at: 4.6 },
  { name: 'knees', at: 5.85 },
  { name: 'ankles', at: 7.6 },
]

/**
 * Proportions of a person this tall. With an age under 18 the build is a
 * child's or a teenager's: fewer head lengths and shorter legs, nudged by how
 * tall they are for their age, as an adult is by how tall they are.
 */
export function bodyProportions(cm: number, gender?: BodyGender, age?: number): Proportions {
  const young = age !== undefined && age < ADULT_AGE
  const [, baseHeads, baseLeg, girlsShoulders, boysShoulders] = young
    ? rowAt(GROWTH, age)
    : GROWTH[GROWTH.length - 1]
  const z = clamp(
    young
      ? heightScore(cm, age, gender)
      : (cm - NORMS[gender ?? 'any'].mean) / NORMS[gender ?? 'any'].sd,
    -3,
    3,
  )
  const heads = round(clamp(baseHeads + 0.25 * z, baseHeads - 0.5, baseHeads + 0.75), 0.25)
  const legShare = round(
    clamp(baseLeg + 0.006 * z, baseLeg - 0.02, Math.min(0.5, baseLeg + 0.03)),
    0.005,
  )
  const shoulderShare =
    gender === 'male'
      ? boysShoulders
      : gender === 'female'
        ? girlsShoulders
        : (girlsShoulders + boysShoulders) / 2
  // The figure's head-length landmarks, with the body below the chin
  // stretched or shrunk to this many heads and the crotch at the leg share.
  const crotch = heads * (1 - legShare)
  const landmarks = FIGURE_8.map(({ name, at }) => {
    const heads8 =
      at <= 4
        ? 1 + ((at - 1) / 3) * (crotch - 1) // chin to crotch
        : crotch + ((at - 4) / 4) * (heads - crotch) // crotch to feet
    return { name, heads: Math.round(heads8 * 10) / 10 }
  })
  return {
    cm,
    gender,
    ...(young ? { age } : {}),
    heads,
    headCm: Math.round((cm / heads) * 10) / 10,
    legShare,
    legCm: Math.round(cm * legShare),
    shoulderShare,
    shoulderCm: Math.round(cm * shoulderShare),
    landmarks,
  }
}

const percent = (share: number) => `${Math.round(share * 1000) / 10}%`

/** The prompt block for a height: proportions the model can draw, and the limits it must keep. */
export function proportionsPrompt(spec: Pick<HeightSpec, 'cm' | 'gender'>): string {
  const p = bodyProportions(spec.cm, spec.gender)
  const low = Math.round((p.heads - 0.25) * 4) / 4
  const high = Math.round((p.heads + 0.25) * 4) / 4
  return [
    'BODY PROPORTIONS',
    `- Height: ${p.cm} cm, shown only through proportions${p.gender ? ` (${p.gender})` : ''}.`,
    '- Body type: naturally proportioned, balanced fashion-model build.',
    `- Head-to-body ratio: about 1:${p.heads} (between 1:${low} and 1:${high}): the whole body is ${p.heads} head lengths tall.`,
    `- Legs: floor to crotch about ${percent(p.legShare)} of the total height; the crotch at about ${p.landmarks.find((l) => l.name === 'crotch')?.heads} head lengths from the top of the head.`,
    `- Landmarks, in head lengths from the top of the head: ${p.landmarks.map((l) => `${l.name} ${l.heads}`).join(', ')}, soles ${p.heads}.`,
    `- Shoulders: about ${percent(p.shoulderShare)} of the height across, proportionate to the skeleton.`,
    '- Torso naturally aligned with the pelvis; waist naturally defined, not exaggerated; hips balanced with the shoulders and waist.',
    '- Arms of natural length: the fingertips reach mid-thigh with the arms down. Hands and feet of realistic size.',
    'ANATOMICAL CONSTRAINTS',
    '- Realistic human skeleton and consistent proportions; no artificially elongated legs, no oversized head or undersized torso, no exaggerated waist-to-hip ratio, no distorted joints or limb lengths.',
    '- Keep a realistic posture and balance; where the pose foreshortens a limb, apply the proportions as they would look from this camera.',
  ].join('\n')
}
