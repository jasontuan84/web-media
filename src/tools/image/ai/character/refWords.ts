import type { RefKind } from './refs'

/*
 * A saved Clone Pose or Clone Expression result in words, as the reference
 * sheets' cells have them (refs.json "details"), so a custom pose or face
 * sends Character Create the same "in words" line a sheet cell does. The
 * mannequin result is read, not the original photo: the words then describe
 * the image that is sent, and sides are as seen in the picture, as Character
 * Create reads them (the photo reading used the person's own left and right).
 * Free of React and network code, so the prompts can be tested.
 */

/** The longest description kept: about as long as the sheets' longest. */
export const MAX_DETAIL = 600

const POSE_PROMPT = `This image shows a faceless white mannequin in a pose. Describe the pose for a sheet of reference poses, so an image model can put a real person into exactly this pose.

Write two to five short sentences of plain visible facts, in this order: which way the body faces (facing the camera, or turned about how many degrees toward the left or the right of the picture, or in side profile); the head's turn and tilt when it differs from the body; the torso (upright, leaning, twisted, arched); each arm and hand (where it is, the elbow bent or straight, what the hand does, an arm reaching toward the camera); the hips and the weight; each leg and foot. Describe only what is in the picture: when the frame cuts the body, leave out what is cut off.

Sides are as seen in the picture: say "the arm on the left of the picture", never the mannequin's own left or right. Do not describe the mannequin, its material, the light or the background.

Answer with one JSON object only, no markdown: {"detail": "…"}

Example: {"detail":"Facing the camera, the body turned a little toward the right of the picture. The arm on the right of the picture bent, hand on the hip; the other arm hanging, hand by the thigh. Legs crossed at the knees, the leg on the left of the picture in front; the hips tilted, pushed toward the right of the picture."}`

const EXPRESSION_PROMPT = `This image shows a faceless white mannequin head with a facial expression sculpted into it. Describe the expression for a sheet of reference expressions, so an image model can put exactly this expression on a real person's face.

Start with a name of two to five words and a colon, then short phrases separated by semicolons, of plain visible shapes: the mouth (closed or how far open, its corners, which teeth or the tongue show), the cheeks, the eyes (how open the lids are, the shape of the lower lids), the eyebrows, and any creases on the forehead or nose. The mannequin has no eyeballs: say where the eyes look only when the head and lids make it plain. Sides are as seen in the picture.

Do not describe the mannequin, its material, the light or the background.

Answer with one JSON object only, no markdown: {"detail": "…"}

Example: {"detail":"Big smile: a wide open smile showing the upper and lower teeth; cheeks raised; eyes slightly narrowed by the smile."}`

/** An example of the words, for the field where they are written by hand. */
export const DETAIL_EXAMPLE: Record<RefKind, string> = {
  pose: 'Turned about 45° toward the right of the picture, the head turned back to the camera and tilted. The arm on the left of the picture stretched straight toward the camera, fingers spread; the other arm hanging behind the body.',
  expression:
    'Big smile: the mouth open, the upper teeth showing; cheeks raised; eyes narrowed by the smile.',
}

export const REF_WORDS_PROMPT: Record<RefKind, string> = {
  pose: POSE_PROMPT,
  expression: EXPRESSION_PROMPT,
}

/** The vision model's description, tidied; undefined when it holds none. */
export function parseDetail(answer: string): string | undefined {
  const raw = detailOf(answer)
  if (raw === undefined) return undefined
  const detail = raw.replace(/\s+/g, ' ').trim()
  if (!detail) return undefined
  const clipped =
    detail.length > MAX_DETAIL ? detail.slice(0, detail.lastIndexOf(' ', MAX_DETAIL)) : detail
  // "Where these words and image N differ" follows it: end on a full stop.
  return /[.!?]$/.test(clipped) ? clipped : `${clipped.replace(/[,;:]$/, '')}.`
}

/**
 * The words in the answer: its "detail", or the answer itself when the model
 * wrote plain sentences instead of the JSON asked for.
 */
function detailOf(answer: string): string | undefined {
  const start = answer.indexOf('{')
  const end = answer.lastIndexOf('}')
  if (start < 0 || end <= start) {
    const plain = answer.replace(/```[a-z]*/gi, '').trim()
    // A cut-off JSON answer is not words.
    return plain.length >= 20 && !plain.includes('{') ? plain.replace(/^"|"$/g, '') : undefined
  }
  try {
    const v = JSON.parse(answer.slice(start, end + 1))
    const raw = v && typeof v === 'object' ? v.detail : undefined
    return typeof raw === 'string' ? raw : undefined
  } catch {
    return undefined
  }
}
