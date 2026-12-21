/**
 * The Pose and Expression nodes: what they hand to Character Create. A pick
 * from the reference sheets (or your own poses and faces), words for an
 * expression, or an image wired in, such as the picked result of a Clone
 * Pose or Clone Expression, with what that run read from it.
 */

import {
  CUSTOM_SET,
  type PosePick,
  pickExpression,
  pickPose,
  type RefPick,
  type Seat,
} from '../character/refs'
import { type Expression, expressions } from '../character/spec'
import type { PreparedReference } from '../prompt/references'
import type { BodyGender } from '../remix/body'
import type { Workflow, WorkflowNode } from './graph'

/** What a Pose node gives: the pick, and the image itself when one is wired in. */
export interface PoseValue {
  pick: PosePick
  image?: PreparedReference
}

/** What an Expression node gives: a face pick (with its image when wired), or words. */
export interface ExpressionValue {
  face?: RefPick
  image?: PreparedReference
  expression: Expression
}

export const SEATS: Seat[] = ['none', 'chair', 'block', 'floor']

export const seatLabels: Record<Seat, string> = {
  none: 'Standing',
  chair: 'On a chair',
  block: 'On a seat',
  floor: 'On the floor',
}

/** A wired image's pick id: the node it came through, so a run can tell it apart. */
export const WIRED_PREFIX = 'workflow:'

/**
 * The gender of the Character Create a Pose or Expression node is wired into:
 * the sheets follow it. Undefined when it feeds none; female when several disagree.
 */
export function characterGenderFor(workflow: Workflow, node: WorkflowNode): BodyGender | undefined {
  const genders = workflow.edges
    .filter((e) => e.from.node === node.id)
    .map((e) => workflow.nodes.find((n) => n.id === e.to.node))
    .filter((n): n is WorkflowNode => n?.type === 'character-create')
    .map((n): BodyGender => (n.params.gender === 'male' ? 'male' : 'female'))
  if (!genders.length) return undefined
  return genders.every((g) => g === genders[0]) ? genders[0] : 'female'
}

/** A sheet pick turned to another gender's sheet, at the same place; custom images stay. */
export function pickFor<T extends RefPick>(
  kind: 'pose' | 'expression',
  pick: T,
  gender: BodyGender,
): T | undefined {
  if (pick.custom) return { ...pick, gender }
  if (pick.gender === gender) return pick
  const again =
    kind === 'pose' ? pickPose(gender, pick.set, pick.n) : pickExpression(gender, pick.set, pick.n)
  return again ? ({ ...pick, ...again } as T) : undefined
}

/** The seat set by hand; undefined for Auto, which takes the one Clone Pose read. */
export const seatOf = (node: WorkflowNode): Seat | undefined =>
  SEATS.includes(node.params.seat as Seat) ? (node.params.seat as Seat) : undefined

export const expressionOf = (node: WorkflowNode): Expression =>
  (node.params.expression as Expression) in expressions
    ? (node.params.expression as Expression)
    : 'neutral'

/** A pick for an image wired into a Pose or Expression node. */
export function wiredPick(
  node: WorkflowNode,
  image: PreparedReference,
  read: { label?: string; seat?: Seat },
): PosePick {
  const words = String(node.params.words ?? '').trim()
  return {
    // Set to the character's gender when the character is written.
    gender: 'female',
    set: CUSTOM_SET,
    n: 0,
    label: read.label ?? node.title ?? (node.type === 'pose' ? 'Pose' : 'Expression'),
    seat: seatOf(node) ?? read.seat ?? 'none',
    custom: { id: `${WIRED_PREFIX}${node.id}`, width: image.width, height: image.height },
    ...(words ? { detail: words } : {}),
  }
}

/** The Pose node's own pick, when no image is wired. */
export function pickedPose(node: WorkflowNode): PosePick | undefined {
  const pick = node.params.pick as PosePick | undefined
  return pick && typeof pick.label === 'string' ? pick : undefined
}

/** The Expression node's own face pick, when no image is wired. */
export function pickedFace(node: WorkflowNode): RefPick | undefined {
  const face = node.params.face as RefPick | undefined
  return face && typeof face.label === 'string' ? face : undefined
}

/** One line for the card. */
export function poseSummary(node: WorkflowNode, wired: boolean): string {
  if (wired) {
    const seat = seatOf(node)
    return `From the wired image${seat ? ` · ${seatLabels[seat].toLowerCase()}` : ''}`
  }
  const pick = pickedPose(node)
  return pick ? pick.label : 'Pick a pose in the panel'
}

export function expressionSummary(node: WorkflowNode, wired: boolean): string {
  if (wired) return 'From the wired image'
  const face = pickedFace(node)
  if (face) return face.label
  const expression = expressionOf(node)
  return expression === 'neutral' ? 'Neutral' : expressions[expression].label
}
