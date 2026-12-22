/**
 * Templates: a group of nodes, their settings and wires, kept to be added
 * again from the Templates dialog. Built-in ones ship with the tool; your own
 * are kept in this browser. Images are left out: a template is a shape to
 * fill, not a copy of your photos.
 */

import { cloneNodes, sanitizeWorkflow, type Workflow, type WorkflowNode } from './graph'
import { knownTypes, makeNode } from './nodes'

/** Which AI image tool a template is for; combined ones chain several. */
export type TemplateKind =
  | 'prompt-to-image'
  | 'photo-remix'
  | 'fashion-extract'
  | 'clone-pose'
  | 'clone-expression'
  | 'character-create'
  | 'combined'

export const templateKinds: Record<TemplateKind, { label: string; hint: string }> = {
  'prompt-to-image': {
    label: 'Prompt to Image',
    hint: 'A picture from words, with or without images',
  },
  'photo-remix': {
    label: 'Photo Remix',
    hint: 'A template photo with another person, outfit or place',
  },
  'fashion-extract': {
    label: 'Fashion Extract',
    hint: 'The outfit of a photo on a mannequin or as a flat lay',
  },
  'clone-pose': { label: 'Clone Pose', hint: 'The pose of a photo on a white mannequin' },
  'clone-expression': {
    label: 'Clone Expression',
    hint: 'The facial expression on a mannequin head',
  },
  'character-create': { label: 'Character Create', hint: 'A person from height, age and body' },
  combined: { label: 'Combined', hint: 'One tool’s result feeding the next' },
}

export const templateKindOrder = Object.keys(templateKinds) as TemplateKind[]

export interface Template {
  id: string
  name: string
  /** One sentence on what it makes and what to fill in. */
  description?: string
  kind?: TemplateKind
  workflow: Workflow
  builtIn?: boolean
}

const STORAGE_KEY = 'image-workflow:templates'

/** A built-in template, written as nodes and wires. */
function build(
  id: string,
  kind: TemplateKind,
  name: string,
  description: string,
  nodes: [string, string, number, number, Partial<WorkflowNode>?][],
  wires: [string, string, string, string][],
): Template {
  return {
    id,
    name,
    description,
    kind,
    builtIn: true,
    workflow: {
      nodes: nodes.map(([nid, type, x, y, extra]) => ({
        ...makeNode(type, nid, x, y),
        ...extra,
        params: { ...makeNode(type, nid, x, y).params, ...(extra?.params ?? {}) },
      })),
      edges: wires.map(([fn, fp, tn, tp], i) => ({
        id: `${id}-w${i}`,
        from: { node: fn, port: fp },
        to: { node: tn, port: tp },
      })),
    },
  }
}

// Columns of the canvas: inputs, tool, Generate, Output.
const C1 = 0
const C2 = 280
const C3 = 600
const C4 = 920

export const builtInTemplates: Template[] = [
  // Prompt to Image
  build(
    'starter-prompt',
    'prompt-to-image',
    'Prompt to image',
    'Type a prompt; size and camera are set beside it.',
    [
      ['t', 'text', C1, 0, { title: 'Prompt' }],
      ['p', 'prompt-to-image', C2, 20],
      ['s', 'size', C2, 170],
      ['c', 'camera', C2, 320],
      ['g', 'generate', C3, 60],
      ['o', 'output', C4, 60],
    ],
    [
      ['t', 'text', 'p', 'prompt'],
      ['p', 'recipe', 'g', 'recipe'],
      ['s', 'size', 'g', 'size'],
      ['c', 'camera', 'g', 'camera'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  build(
    'prompt-edit',
    'prompt-to-image',
    'Edit with reference images',
    'Two images and what to do with them: “put the cat from image 2 on the sofa in image 1”.',
    [
      ['a', 'image', C1, 0, { title: 'Image 1' }],
      ['b', 'image', C1, 230, { title: 'Image 2' }],
      ['t', 'text', C1, 460, { title: 'What to do' }],
      ['p', 'prompt-to-image', C2, 200],
      ['s', 'size', C2, 360],
      ['g', 'generate', C3, 200],
      ['o', 'output', C4, 200],
    ],
    [
      ['a', 'image', 'p', 'refs'],
      ['b', 'image', 'p', 'refs'],
      ['t', 'text', 'p', 'prompt'],
      ['p', 'recipe', 'g', 'recipe'],
      ['s', 'size', 'g', 'size'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  build(
    'prompt-variations',
    'prompt-to-image',
    'One prompt, two models',
    'The same prompt rendered by two Generate nodes, to compare models side by side.',
    [
      ['t', 'text', C1, 0, { title: 'Prompt' }],
      ['p', 'prompt-to-image', C2, 20],
      ['s', 'size', C2, 170],
      ['g1', 'generate', C3, 0, { title: 'Model A' }],
      ['g2', 'generate', C3, 300, { title: 'Model B' }],
      ['o1', 'output', C4, 0],
      ['o2', 'output', C4, 300],
    ],
    [
      ['t', 'text', 'p', 'prompt'],
      ['p', 'recipe', 'g1', 'recipe'],
      ['p', 'recipe', 'g2', 'recipe'],
      ['s', 'size', 'g1', 'size'],
      ['s', 'size', 'g2', 'size'],
      ['g1', 'images', 'o1', 'images'],
      ['g2', 'images', 'o2', 'images'],
    ],
  ),
  // Photo Remix
  build(
    'remix-person',
    'photo-remix',
    'Swap the person in a photo',
    'The template photo stays as it is: camera, light and pose. The person comes from the second image.',
    [
      ['tpl', 'image', C1, 0, { title: 'Template' }],
      ['person', 'image', C1, 230, { title: 'Person' }],
      ['t', 'text', C1, 460, { title: 'Details (optional)' }],
      ['r', 'photo-remix', C2, 120],
      ['s', 'size', C2, 330],
      ['g', 'generate', C3, 120],
      ['o', 'output', C4, 120],
    ],
    [
      ['tpl', 'image', 'r', 'template'],
      ['person', 'image', 'r', 'person'],
      ['t', 'text', 'r', 'details'],
      ['r', 'recipe', 'g', 'recipe'],
      ['s', 'size', 'g', 'size'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  build(
    'remix-full',
    'photo-remix',
    'Remix person, outfit and place',
    'A template photo with another person, another outfit and another setting, each from its own image.',
    [
      ['tpl', 'image', C1, 0, { title: 'Template' }],
      ['person', 'image', C1, 230, { title: 'Person' }],
      ['outfit', 'image', C1, 460, { title: 'Outfit' }],
      ['place', 'image', C1, 690, { title: 'Setting' }],
      ['r', 'photo-remix', C2, 300],
      ['g', 'generate', C3, 300],
      ['o', 'output', C4, 300],
    ],
    [
      ['tpl', 'image', 'r', 'template'],
      ['person', 'image', 'r', 'person'],
      ['outfit', 'image', 'r', 'outfit'],
      ['place', 'image', 'r', 'setting'],
      ['r', 'recipe', 'g', 'recipe'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  // Fashion Extract
  build(
    'fashion-mannequin',
    'fashion-extract',
    'Dress a mannequin in an outfit',
    'A photo of a person in, the same outfit worn by a white mannequin out, front on and full body.',
    [
      ['photo', 'image', C1, 0, { title: 'Look' }],
      ['fx', 'fashion-extract', C2, 10, { params: { mode: 'mannequin', gender: 'female' } }],
      ['g', 'generate', C3, 0],
      ['o', 'output', C4, 0],
    ],
    [
      ['photo', 'image', 'fx', 'photo'],
      ['fx', 'recipe', 'g', 'recipe'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  build(
    'fashion-flatlay',
    'fashion-extract',
    'Extract an outfit as a flat lay',
    'A photo of a person in, a flat lay of every item they wear out.',
    [
      ['photo', 'image', C1, 0, { title: 'Look' }],
      ['fx', 'fashion-extract', C2, 10, { params: { mode: 'flatlay' } }],
      ['s', 'size', C2, 170],
      ['g', 'generate', C3, 0],
      ['o', 'output', C4, 0],
    ],
    [
      ['photo', 'image', 'fx', 'photo'],
      ['fx', 'recipe', 'g', 'recipe'],
      ['s', 'size', 'g', 'size'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  // Clone Pose
  build(
    'starter-pose',
    'clone-pose',
    'Clone a pose',
    'Any photo of a person in, the same pose on a white mannequin out, to save to your poses.',
    [
      ['photo', 'image', C1, 0, { title: 'Photo' }],
      ['pose', 'clone-pose', C2, 10],
      ['g', 'generate', C3, 0],
      ['o', 'output', C4, 0],
    ],
    [
      ['photo', 'image', 'pose', 'photo'],
      ['pose', 'recipe', 'g', 'recipe'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  // Clone Expression
  build(
    'expression-clone',
    'clone-expression',
    'Clone an expression',
    'A photo of a face in, the same expression on a white mannequin head out.',
    [
      ['photo', 'image', C1, 0, { title: 'Face' }],
      ['ex', 'clone-expression', C2, 10],
      ['g', 'generate', C3, 0],
      ['o', 'output', C4, 0],
    ],
    [
      ['photo', 'image', 'ex', 'photo'],
      ['ex', 'recipe', 'g', 'recipe'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  // Character Create
  build(
    'character-basic',
    'character-create',
    'Character',
    'A person from gender, height, age and a description, with a pose and an expression from the sheets.',
    [
      ['pose', 'pose', C1, 0],
      ['face', 'expression', C1, 200],
      ['ch', 'character-create', C2, 0],
      ['g', 'generate', C3, 40],
      ['o', 'output', C4, 40],
    ],
    [
      ['pose', 'pose', 'ch', 'pose'],
      ['face', 'expression', 'ch', 'expression'],
      ['ch', 'recipe', 'g', 'recipe'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  build(
    'starter-character',
    'character-create',
    'Character with a camera',
    'The same person shot from your own camera: direction, height, aim and lens.',
    [
      ['face', 'image', C1, 0, { title: 'Face (optional)' }],
      ['pose', 'pose', C1, 230],
      ['ch', 'character-create', C2, 0],
      ['cam', 'camera', C2, 260],
      ['g', 'generate', C3, 40],
      ['o', 'output', C4, 40],
    ],
    [
      ['face', 'image', 'ch', 'character'],
      ['pose', 'pose', 'ch', 'pose'],
      ['ch', 'recipe', 'g', 'recipe'],
      ['cam', 'camera', 'g', 'camera'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  build(
    'character-scene',
    'character-create',
    'Character in a place, with objects',
    'A face, an outfit, a place and things to put beside the person (tag them @name in the description).',
    [
      ['face', 'image', C1, 0, { title: 'Face' }],
      ['outfit', 'image', C1, 230, { title: 'Outfit' }],
      ['place', 'image', C1, 460, { title: 'Setting' }],
      ['obj', 'image', C1, 690, { title: 'Object' }],
      ['ch', 'character-create', C2, 260],
      ['cam', 'camera', C2, 560],
      ['g', 'generate', C3, 300],
      ['o', 'output', C4, 300],
    ],
    [
      ['face', 'image', 'ch', 'character'],
      ['outfit', 'image', 'ch', 'outfit'],
      ['place', 'image', 'ch', 'setting'],
      ['obj', 'image', 'ch', 'objects'],
      ['ch', 'recipe', 'g', 'recipe'],
      ['cam', 'camera', 'g', 'camera'],
      ['g', 'images', 'o', 'images'],
    ],
  ),
  // Combined
  build(
    'starter-outfit-remix',
    'combined',
    'Extract an outfit, then remix it',
    'Fashion Extract lays out a look; the picked flat lay dresses the person of a Photo Remix.',
    [
      ['look', 'image', C1, 0, { title: 'Street look' }],
      ['fx', 'fashion-extract', C2, 10, { params: { mode: 'flatlay' } }],
      ['g1', 'generate', C3, 0],
      ['o1', 'output', C4, 0],
      ['size', 'size', C2, 170, { title: 'Shared size' }],
      ['tpl', 'image', C1, 330, { title: 'Template' }],
      ['person', 'image', C1, 560, { title: 'Person' }],
      ['remix', 'photo-remix', C3, 330],
      ['g2', 'generate', C4, 330],
      ['o2', 'output', C4 + 320, 330],
    ],
    [
      ['look', 'image', 'fx', 'photo'],
      ['fx', 'recipe', 'g1', 'recipe'],
      ['size', 'size', 'g1', 'size'],
      ['g1', 'images', 'o1', 'images'],
      ['tpl', 'image', 'remix', 'template'],
      ['person', 'image', 'remix', 'person'],
      ['o1', 'picked', 'remix', 'outfit'],
      ['remix', 'recipe', 'g2', 'recipe'],
      ['size', 'size', 'g2', 'size'],
      ['g2', 'images', 'o2', 'images'],
    ],
  ),
  build(
    'character-into-photo',
    'combined',
    'Character, then into a photo',
    'Character Create makes a person; the picked image becomes the person of a Photo Remix template.',
    [
      ['ch', 'character-create', C1, 0],
      ['g1', 'generate', C2, 40],
      ['o1', 'output', C3, 40],
      ['tpl', 'image', C3, 360, { title: 'Template photo' }],
      ['remix', 'photo-remix', C4, 200],
      ['g2', 'generate', C4 + 320, 200],
      ['o2', 'output', C4 + 640, 200],
    ],
    [
      ['ch', 'recipe', 'g1', 'recipe'],
      ['g1', 'images', 'o1', 'images'],
      ['o1', 'picked', 'remix', 'person'],
      ['tpl', 'image', 'remix', 'template'],
      ['remix', 'recipe', 'g2', 'recipe'],
      ['g2', 'images', 'o2', 'images'],
    ],
  ),
  build(
    'outfit-on-character',
    'combined',
    'Outfit from a photo on a new character',
    'Fashion Extract lays out a look; the picked flat lay dresses a person made by Character Create.',
    [
      ['look', 'image', C1, 0, { title: 'Look' }],
      ['fx', 'fashion-extract', C2, 10, { params: { mode: 'flatlay' } }],
      ['g1', 'generate', C3, 0],
      ['o1', 'output', C4, 0],
      ['ch', 'character-create', C4 + 320, 0],
      ['cam', 'camera', C4 + 320, 300],
      ['g2', 'generate', C4 + 640, 40],
      ['o2', 'output', C4 + 960, 40],
    ],
    [
      ['look', 'image', 'fx', 'photo'],
      ['fx', 'recipe', 'g1', 'recipe'],
      ['g1', 'images', 'o1', 'images'],
      ['o1', 'picked', 'ch', 'outfit'],
      ['ch', 'recipe', 'g2', 'recipe'],
      ['cam', 'camera', 'g2', 'camera'],
      ['g2', 'images', 'o2', 'images'],
    ],
  ),
  build(
    'clone-into-character',
    'combined',
    'Pose and expression from photos, on a new character',
    'Clone Pose and Clone Expression read two photos; their picked results feed the Pose and Expression of a Character Create.',
    [
      ['p1', 'image', C1, 0, { title: 'Pose photo' }],
      ['cp', 'clone-pose', C2, 10],
      ['g1', 'generate', C3, 0],
      ['o1', 'output', C4, 0],
      ['p2', 'image', C1, 360, { title: 'Face photo' }],
      ['ce', 'clone-expression', C2, 370],
      ['g2', 'generate', C3, 360],
      ['o2', 'output', C4, 360],
      ['pose', 'pose', C4 + 320, 0],
      ['face', 'expression', C4 + 320, 360],
      ['ch', 'character-create', C4 + 600, 120],
      ['cam', 'camera', C4 + 600, 420],
      ['g3', 'generate', C4 + 920, 160],
      ['o3', 'output', C4 + 1240, 160],
    ],
    [
      ['p1', 'image', 'cp', 'photo'],
      ['cp', 'recipe', 'g1', 'recipe'],
      ['g1', 'images', 'o1', 'images'],
      ['p2', 'image', 'ce', 'photo'],
      ['ce', 'recipe', 'g2', 'recipe'],
      ['g2', 'images', 'o2', 'images'],
      ['o1', 'picked', 'pose', 'image'],
      ['o2', 'picked', 'face', 'image'],
      ['pose', 'pose', 'ch', 'pose'],
      ['face', 'expression', 'ch', 'expression'],
      ['ch', 'recipe', 'g3', 'recipe'],
      ['cam', 'camera', 'g3', 'camera'],
      ['g3', 'images', 'o3', 'images'],
    ],
  ),
  build(
    'pose-into-character',
    'combined',
    'Pose from a photo, on a new character',
    'Clone Pose reads the pose of a photo; the picked mannequin becomes the pose of a Character Create, with what it rests on.',
    [
      ['p1', 'image', C1, 0, { title: 'Pose photo' }],
      ['cp', 'clone-pose', C2, 10],
      ['g1', 'generate', C3, 0],
      ['o1', 'output', C4, 0],
      ['pose', 'pose', C4 + 320, 0],
      ['ch', 'character-create', C4 + 600, 0],
      ['g2', 'generate', C4 + 920, 40],
      ['o2', 'output', C4 + 1240, 40],
    ],
    [
      ['p1', 'image', 'cp', 'photo'],
      ['cp', 'recipe', 'g1', 'recipe'],
      ['g1', 'images', 'o1', 'images'],
      ['o1', 'picked', 'pose', 'image'],
      ['pose', 'pose', 'ch', 'pose'],
      ['ch', 'recipe', 'g2', 'recipe'],
      ['g2', 'images', 'o2', 'images'],
    ],
  ),
]

/** A node's settings without images or picks: those belong to one project. */
function shapeOf(node: WorkflowNode): WorkflowNode {
  const { image: _image, pick: _pick, ...params } = node.params
  return { ...node, params }
}

export function loadTemplates(): Template[] {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    return raw
      .filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string')
      .map((t) => ({ id: t.id, name: t.name, workflow: sanitizeWorkflow(t.workflow, knownTypes) }))
      .filter((t) => t.workflow.nodes.length > 0)
  } catch {
    return []
  }
}

function store(templates: Template[]) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(
      templates.filter((t) => !t.builtIn).map(({ id, name, workflow }) => ({ id, name, workflow })),
    ),
  )
}

/** Saves some nodes of a workflow (and the wires between them) as a template. */
export function saveTemplate(name: string, workflow: Workflow, ids: Set<string>): Template {
  const minX = Math.min(...workflow.nodes.filter((n) => ids.has(n.id)).map((n) => n.x))
  const minY = Math.min(...workflow.nodes.filter((n) => ids.has(n.id)).map((n) => n.y))
  let n = 0
  const part = cloneNodes(workflow, ids, { x: -minX, y: -minY }, () => `n${n++}`)
  const template: Template = {
    id: crypto.randomUUID(),
    name: name.trim().slice(0, 60) || 'My template',
    workflow: { nodes: part.nodes.map(shapeOf), edges: part.edges },
  }
  store([...loadTemplates(), template])
  return template
}

export function deleteTemplate(id: string) {
  store(loadTemplates().filter((t) => t.id !== id))
}

/** A template's nodes with fresh ids, placed at a point of the canvas. */
export function placeTemplate(
  template: Template,
  at: { x: number; y: number },
  newId: () => string,
): Workflow {
  const all = new Set(template.workflow.nodes.map((n) => n.id))
  return cloneNodes(template.workflow, all, at, newId)
}
