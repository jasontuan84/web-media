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

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
const round = (v: number, step: number) => Math.round(v / step) * step

export interface Proportions {
  cm: number
  gender?: BodyGender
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

export function bodyProportions(cm: number, gender?: BodyGender): Proportions {
  const norm = NORMS[gender ?? 'any']
  const z = clamp((cm - norm.mean) / norm.sd, -3, 3)
  const heads = round(clamp(7.5 + 0.25 * z, 7, 8.25), 0.25)
  const legShare = round(clamp(0.47 + 0.006 * z, 0.45, 0.5), 0.005)
  const shoulderShare = gender === 'male' ? 0.245 : gender === 'female' ? 0.225 : 0.235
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
