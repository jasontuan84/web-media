/**
 * The node types of Image Workflow: their ports, settings and where they sit
 * in the Node library. Free of React; what a node does when it runs is in
 * run.ts.
 */

import { DEFAULT_CAMERA } from '../camera/camera'
import { RECOMMENDED_MODEL } from '../prompt/options'
import { DEFAULT_AGE, DEFAULT_HEIGHTS } from '../remix/body'
import type { PortSpec, PortType, WorkflowNode } from './graph'

export type NodeGroup = 'input' | 'tool' | 'render' | 'setting' | 'output' | 'utility'

export const groupOrder: NodeGroup[] = ['input', 'tool', 'render', 'setting', 'output', 'utility']

export const groups: Record<NodeGroup, { label: string; hint: string }> = {
  input: { label: 'Input', hint: 'Bring images and text in' },
  tool: { label: 'AI tool', hint: 'Write the prompt and pick the images: free, instant' },
  render: { label: 'Render', hint: 'Send it to a model: the only step that costs money' },
  setting: { label: 'Setting', hint: 'Shared by many Generate nodes' },
  output: { label: 'Output', hint: 'See, pick and download results' },
  utility: { label: 'Utility', hint: 'Check and explain the canvas; not part of a run' },
}

export const portInfo: Record<PortType, string> = {
  Image: 'One picture',
  Images: 'Several pictures',
  Text: 'A prompt or details',
  Recipe: 'What a tool hands to Generate',
  Size: 'Image size',
  Camera: 'Camera position and aim',
  Pose: 'A pose for Character Create: a sheet pick or an image',
  Expression: 'An expression for Character Create: a sheet pick, words or an image',
}

export interface NodeType {
  type: string
  name: string
  group: NodeGroup
  description: string
  inputs: PortSpec[]
  outputs: PortSpec[]
  /** Card width on the canvas. */
  width: number
  defaults: () => Record<string, unknown>
}

const types: NodeType[] = [
  {
    type: 'image',
    name: 'Image',
    group: 'input',
    description: 'A photo from your computer. Its picture shows on the card.',
    inputs: [],
    outputs: [{ key: 'image', type: 'Image' }],
    width: 208,
    defaults: () => ({}),
  },
  {
    type: 'text',
    name: 'Text',
    group: 'input',
    description: 'A prompt or extra details, typed once and wired to any tool.',
    inputs: [],
    outputs: [{ key: 'text', type: 'Text' }],
    width: 208,
    defaults: () => ({ text: '' }),
  },
  {
    type: 'prompt-to-image',
    name: 'Prompt to Image',
    group: 'tool',
    description: 'Your prompt, with reference images if you wire any.',
    inputs: [
      { key: 'prompt', type: 'Text', required: true },
      { key: 'refs', type: 'Images', many: true },
    ],
    outputs: [{ key: 'recipe', type: 'Recipe' }],
    width: 220,
    defaults: () => ({}),
  },
  {
    type: 'photo-remix',
    name: 'Photo Remix',
    group: 'tool',
    description:
      'Swaps a person, an outfit or a setting into a template photo. Pose and expression stay.',
    inputs: [
      { key: 'template', type: 'Image', required: true },
      { key: 'person', type: 'Image' },
      { key: 'outfit', type: 'Image' },
      { key: 'setting', type: 'Image' },
      { key: 'details', type: 'Text' },
    ],
    outputs: [{ key: 'recipe', type: 'Recipe' }],
    width: 220,
    defaults: () => ({}),
  },
  {
    type: 'fashion-extract',
    name: 'Fashion Item Extraction',
    group: 'tool',
    description:
      'Everything the person wears, worn by a white mannequin or laid out flat, on a plain grey backdrop.',
    inputs: [
      { key: 'photo', type: 'Image', required: true },
      { key: 'details', type: 'Text' },
    ],
    outputs: [{ key: 'recipe', type: 'Recipe' }],
    width: 232,
    // Nodes saved before the mannequin have no mode: they stay flat lays (run.ts).
    defaults: () => ({ mode: 'mannequin', gender: 'female', heights: { ...DEFAULT_HEIGHTS } }),
  },
  {
    type: 'clone-pose',
    name: 'Clone Pose',
    group: 'tool',
    description: 'A plain mannequin in exactly the pose of the person in the photo.',
    inputs: [
      { key: 'photo', type: 'Image', required: true },
      { key: 'details', type: 'Text' },
    ],
    outputs: [{ key: 'recipe', type: 'Recipe' }],
    width: 220,
    // Nodes saved before the heights take each gender's default (run.ts).
    defaults: () => ({ gender: 'female', heights: { ...DEFAULT_HEIGHTS } }),
  },
  {
    type: 'clone-expression',
    name: 'Clone Expression',
    group: 'tool',
    description: 'A mannequin head with the facial expression of the person in the photo.',
    inputs: [
      { key: 'photo', type: 'Image', required: true },
      { key: 'details', type: 'Text' },
    ],
    outputs: [{ key: 'recipe', type: 'Recipe' }],
    width: 220,
    defaults: () => ({ gender: 'female', intensity: 'same' }),
  },
  {
    type: 'character-create',
    name: 'Character Create',
    group: 'tool',
    description:
      'A person from height, age and gender, with framing; the pose and expression come from Pose and Expression nodes, the view from a Camera node (facing the camera without one). Optional face, outfit, setting and object photos; tag objects as @name in the description.',
    inputs: [
      { key: 'pose', type: 'Pose' },
      { key: 'expression', type: 'Expression' },
      { key: 'character', type: 'Image' },
      { key: 'outfit', type: 'Image' },
      { key: 'setting', type: 'Image' },
      { key: 'objects', type: 'Images', many: true },
      { key: 'details', type: 'Text' },
    ],
    outputs: [{ key: 'recipe', type: 'Recipe' }],
    width: 230,
    defaults: () => ({
      gender: 'female',
      cm: DEFAULT_HEIGHTS.female,
      age: DEFAULT_AGE,
      framing: 'full',
      turnaround: false,
      description: '',
    }),
  },
  {
    type: 'pose',
    name: 'Pose',
    group: 'input',
    description:
      'A pose for Character Create, in its gender: one from the reference sheets or your own poses, or an image wired in, such as the picked result of a Clone Pose.',
    inputs: [{ key: 'image', type: 'Image' }],
    outputs: [{ key: 'pose', type: 'Pose' }],
    width: 208,
    defaults: () => ({ seat: 'auto', words: '' }),
  },
  {
    type: 'expression',
    name: 'Expression',
    group: 'input',
    description:
      'An expression for Character Create, in its gender: a face from the sheets or your own, one in words, or an image wired in, such as the picked result of a Clone Expression.',
    inputs: [{ key: 'image', type: 'Image' }],
    outputs: [{ key: 'expression', type: 'Expression' }],
    width: 208,
    defaults: () => ({ expression: 'neutral', words: '' }),
  },
  {
    type: 'generate',
    name: 'Generate',
    group: 'render',
    description: 'Renders a recipe with an AI model. Its Run button renders this node only.',
    inputs: [
      { key: 'recipe', type: 'Recipe', required: true },
      { key: 'size', type: 'Size' },
      { key: 'camera', type: 'Camera' },
    ],
    outputs: [{ key: 'images', type: 'Images' }],
    width: 240,
    defaults: () => ({ model: RECOMMENDED_MODEL, count: 1, format: 'png', seed: '' }),
  },
  {
    type: 'size',
    name: 'Size',
    group: 'setting',
    description: 'One image size, wired to as many Generate nodes as you like.',
    inputs: [],
    outputs: [{ key: 'size', type: 'Size' }],
    width: 208,
    defaults: () => ({ size: '2k_portrait' }),
  },
  {
    type: 'camera',
    name: 'Camera',
    group: 'setting',
    description:
      'Shot direction, camera height, lens and position in the frame, added to the prompt.',
    inputs: [],
    outputs: [{ key: 'camera', type: 'Camera' }],
    width: 228,
    defaults: () => ({ camera: { ...DEFAULT_CAMERA } }),
  },
  {
    type: 'output',
    name: 'Output',
    group: 'output',
    description: 'Shows the results of a Generate. The one you pick goes out as one image.',
    inputs: [{ key: 'images', type: 'Images', required: true }],
    outputs: [{ key: 'picked', type: 'Image' }],
    width: 256,
    defaults: () => ({}),
  },
  {
    type: 'preview',
    name: 'Prompt preview',
    group: 'utility',
    description: 'Shows the prompt a recipe sends, before any run.',
    inputs: [{ key: 'recipe', type: 'Recipe', required: true }],
    outputs: [],
    width: 260,
    defaults: () => ({}),
  },
  {
    type: 'note',
    name: 'Note',
    group: 'utility',
    description: 'A note on the canvas. Not part of a run.',
    inputs: [],
    outputs: [],
    width: 220,
    defaults: () => ({ text: '' }),
  },
  {
    type: 'group',
    name: 'Group',
    group: 'utility',
    description:
      'A titled frame around nodes: drag its title bar to move them together. Select nodes and press Group (⌘/Ctrl+G) to make one around them.',
    inputs: [],
    outputs: [],
    width: 400,
    defaults: () => ({ w: 400, h: 260, color: 'purple' }),
  },
]

export const nodeTypes: Record<string, NodeType> = Object.fromEntries(types.map((t) => [t.type, t]))

/**
 * Why a tool does without a Camera node: it keeps the camera of its photo or
 * shoots in a fixed way, and camera words would only fight its prompt.
 */
export const cameraIgnored: Record<string, string> = {
  'photo-remix': 'Photo Remix keeps the camera of its template photo.',
  'clone-pose': 'Clone Pose keeps the camera and crop of its photo.',
  'clone-expression': 'Clone Expression always shoots the head straight on.',
  'fashion-extract':
    'Fashion Extract shoots the mannequin from the front, or the flat lay from above.',
}

export const knownTypes = new Set(Object.keys(nodeTypes))

export function typeOf(node: WorkflowNode): NodeType {
  return nodeTypes[node.type]
}

export function titleOf(node: WorkflowNode): string {
  return node.title?.trim() || nodeTypes[node.type]?.name || node.type
}

/** A new node of a type, with its default settings. */
export function makeNode(type: string, id: string, x: number, y: number): WorkflowNode {
  return { id, type, x: Math.round(x), y: Math.round(y), params: nodeTypes[type].defaults() }
}
