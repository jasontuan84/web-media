import { AiError as FalError } from '@/ai/errors'
import { renderGuide } from '../character/figure'
import type { SlotContext, SlotRunner } from '../prompt/generations'
import type { ModelId, OutputFormat } from '../prompt/options'
import { type PreparedReference, toDataUrl } from '../prompt/references'
import { describeImages, runImage } from '../prompt/run'
import { bodyProportions } from '../remix/body'
import femaleUrl from './assets/mannequin-female.webp'
import maleUrl from './assets/mannequin-male.webp'
import {
  buildClonePosePrompt,
  DESCRIBE_MODELS,
  DESCRIBE_PROMPT,
  type Gender,
  MANNEQUIN_SIZE,
  NO_READING,
  noteOf,
  type PoseReading,
  parseReading,
} from './recipe'

/** The mannequins' pictures, for the picker. */
export const mannequinUrl: Record<Gender, string> = { female: femaleUrl, male: maleUrl }

/** Adult proportions for the drawn mannequin: no child's build. */
const ADULT = 25

export interface ClonePosePlan {
  photo: PreparedReference
  gender: Gender
  /** The mannequin's height, in cm. */
  cm: number
  details: string
  model: ModelId
  format: OutputFormat
  seed: string
  width: number
  height: number
}

/**
 * The pose and the photo's props, read by a vision model. With no usable
 * answer, the template gets plain defaults and the pose is left to the image.
 */
async function readPose(photo: PreparedReference, context: SlotContext): Promise<PoseReading> {
  for (const model of DESCRIBE_MODELS) {
    try {
      const output = await describeImages(
        {
          model,
          prompt: DESCRIBE_PROMPT,
          images: [photo.dataUrl],
          temperature: 0.2,
          maxTokens: 1200,
        },
        context,
      )
      const reading = parseReading(output)
      if (reading) return reading
      console.warn(`Clone Pose: ${model} gave no usable reading`, output)
    } catch (error) {
      // A wrong key, no balance or Stop end the run; anything else tries the next model.
      const ends = ['auth', 'balance', 'cancelled']
      if (error instanceof FalError && ends.includes(error.kind)) throw error
      context.signal.throwIfAborted()
      console.warn(`Clone Pose: ${model} could not read the pose`, error)
    }
  }
  return NO_READING
}

/**
 * One clone: the pose read in words, then the photo and the mannequin in one
 * edit request. The mannequin is drawn here at the height's proportions,
 * full body on the studio grey, as Fashion Extract draws it.
 */
export function clonePoseRunner(plan: ClonePosePlan): SlotRunner {
  // Read once for all the images of the run.
  let mannequin: Promise<string> | undefined
  let pose: Promise<PoseReading> | undefined
  return async (context) => {
    mannequin ??= renderGuide(
      bodyProportions(plan.cm, plan.gender),
      plan.gender,
      ADULT,
      MANNEQUIN_SIZE,
      'full',
    ).then(toDataUrl)
    context.step('Step 1 of 2: reading the pose')
    pose ??= readPose(plan.photo, context)
    const [described, mannequinData] = await Promise.all([pose, mannequin])
    context.signal.throwIfAborted()

    context.step('Step 2 of 2: posing the mannequin')
    const seed = plan.seed === '' ? undefined : Number(plan.seed) + context.index
    const result = await runImage(
      plan.model,
      {
        prompt: buildClonePosePrompt(plan.gender, plan.details, described, plan.cm),
        imageUrls: [plan.photo.dataUrl, mannequinData],
        width: plan.width,
        height: plan.height,
        format: plan.format,
        seed,
      },
      context,
    )
    return {
      blob: result.blob,
      seed: result.seed,
      flagged: result.flagged,
      note: noteOf(described, plan.cm),
    }
  }
}
