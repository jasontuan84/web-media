import { runQueued } from '@/ai/fal/client'
import { DESCRIBE_ENDPOINT, DESCRIBE_MODELS } from '../pose/recipe'
import type { RefKind } from './refs'
import { parseDetail, REF_WORDS_PROMPT } from './refWords'

/** The words read from an image, or why there are none. */
export type DescribeResult = { detail?: string; problem?: string }

/**
 * A pose or an expression image read into words, for saving it as a custom
 * reference. Billed by tokens, a fraction of a cent. The next model is tried
 * when one fails; with none, the last model's problem, so the save can say
 * why the image was kept without words.
 */
export async function describeRef(
  kind: RefKind,
  image: string,
  key: string,
  signal?: AbortSignal,
): Promise<DescribeResult> {
  let problem = 'no vision model answered'
  for (const model of DESCRIBE_MODELS) {
    try {
      const result = await runQueued<{ output?: string }>(
        DESCRIBE_ENDPOINT,
        {
          model,
          prompt: REF_WORDS_PROMPT[kind],
          image_urls: [image],
          temperature: 0.2,
          // A thinking model spends tokens before it answers: as the clones' readings allow.
          max_tokens: 1500,
        },
        { key, signal },
      )
      const detail = parseDetail(result.output ?? '')
      if (detail) return { detail }
      const answer = (result.output ?? '').replace(/\s+/g, ' ').trim()
      problem = answer
        ? `${model} answered without usable words ("${answer.slice(0, 80)}${answer.length > 80 ? '…' : ''}")`
        : `${model} gave an empty answer`
      console.warn(`Describe ${kind}: ${problem}`, result)
    } catch (error) {
      signal?.throwIfAborted()
      problem = `${model}: ${error instanceof Error ? error.message : String(error)}`
      console.warn(`Describe ${kind}: ${model} could not describe the image`, error)
    }
  }
  return { problem }
}
