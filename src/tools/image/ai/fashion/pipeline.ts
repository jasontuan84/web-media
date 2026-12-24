import { AiError as FalError } from '@/ai/errors'
import { renderGuide } from '../character/figure'
import { DESCRIBE_MODELS } from '../pose/recipe'
import type { SlotContext, SlotRunner } from '../prompt/generations'
import type { ModelId, OutputFormat } from '../prompt/options'
import { type PreparedReference, toDataUrl } from '../prompt/references'
import { describeImages, runImage } from '../prompt/run'
import {
  buildFlatLayPrompt,
  buildMannequinPrompt,
  type Gender,
  type Mode,
  mannequinProportions,
  noteOfOutfit,
  OUTFIT_PROMPT,
  type OutfitReading,
  parseOutfit,
} from './recipe'

export interface FlatLayPlan {
  photo: PreparedReference
  details: string
  model: ModelId
  format: OutputFormat
  seed: string
  width: number
  height: number
}

export interface ExtractPlan extends FlatLayPlan {
  mode: Mode
  gender: Gender
  /** The mannequin's height, in cm. */
  cm: number
}

/** Adult proportions for the drawn mannequin: no child's build. */
const ADULT = 25

async function edit(
  plan: FlatLayPlan,
  prompt: string,
  imageUrls: string[],
  context: SlotContext,
): Promise<{ blob: Blob; seed?: number; flagged: boolean }> {
  const seed = plan.seed === '' ? undefined : Number(plan.seed) + context.index
  const result = await runImage(
    plan.model,
    {
      prompt,
      imageUrls,
      width: plan.width,
      height: plan.height,
      format: plan.format,
      seed,
    },
    context,
  )
  return { blob: result.blob, seed: result.seed, flagged: result.flagged }
}

/** One flat lay: the photo and the prompt, one request to the model's edit endpoint. */
export function flatLayRunner(plan: FlatLayPlan): SlotRunner {
  const prompt = buildFlatLayPrompt(plan.details)
  return (context) => edit(plan, prompt, [plan.photo.dataUrl], context)
}

/**
 * The outfit item by item, read by a vision model. With no usable answer the
 * template leaves the outfit to the image.
 */
async function readOutfit(
  photo: PreparedReference,
  context: SlotContext,
): Promise<OutfitReading | undefined> {
  for (const model of DESCRIBE_MODELS) {
    try {
      const output = await describeImages(
        {
          model,
          prompt: OUTFIT_PROMPT,
          images: [photo.dataUrl],
          temperature: 0.2,
          maxTokens: 1600,
        },
        context,
      )
      const reading = parseOutfit(output)
      if (reading) return reading
      console.warn(`Fashion Extract: ${model} gave no usable outfit`, output)
    } catch (error) {
      // A wrong key, no balance or Stop end the run; anything else tries the next model.
      const ends = ['auth', 'balance', 'cancelled']
      if (error instanceof FalError && ends.includes(error.kind)) throw error
      context.signal.throwIfAborted()
      console.warn(`Fashion Extract: ${model} could not read the outfit`, error)
    }
  }
  return undefined
}

/**
 * The outfit on a mannequin: read in words, then the mannequin and the photo
 * in one edit request. The mannequin is drawn here at the height's
 * proportions, full body on the studio grey, framed like the result.
 */
export function mannequinRunner(plan: ExtractPlan): SlotRunner {
  // Read once for all the images of the run.
  let mannequin: Promise<string> | undefined
  let outfit: Promise<OutfitReading | undefined> | undefined
  return async (context) => {
    mannequin ??= renderGuide(
      mannequinProportions(plan.cm, plan.gender),
      plan.gender,
      ADULT,
      { width: plan.width, height: plan.height },
      'full',
    ).then(toDataUrl)
    context.step('Step 1 of 2: reading the outfit')
    outfit ??= readOutfit(plan.photo, context)
    const [reading, mannequinData] = await Promise.all([outfit, mannequin])
    context.signal.throwIfAborted()

    context.step('Step 2 of 2: dressing the mannequin')
    const result = await edit(
      plan,
      buildMannequinPrompt(plan.gender, plan.details, reading, plan.cm),
      // The mannequin first: it is the image being edited.
      [mannequinData, plan.photo.dataUrl],
      context,
    )
    return { ...result, note: noteOfOutfit(reading, plan.cm) }
  }
}

/** The runner for a mode. */
export function extractRunner(plan: ExtractPlan): SlotRunner {
  return plan.mode === 'mannequin' ? mannequinRunner(plan) : flatLayRunner(plan)
}
