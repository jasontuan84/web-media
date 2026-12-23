import { describe, expect, it, vi } from 'vitest'
import type { Generation, ImageSlot } from '../prompt/generations'
import type { Workflow } from './graph'
import { makeNode } from './nodes'
import { clonePoseParams, pickedSlot, recipeInto, signatureOf } from './run'

// The image engine runs ffmpeg.wasm, which has no Node build; nothing here calls it.
vi.mock('@/wasm/image/client', () => ({}))

function workflow(count = 1): Workflow {
  const g = makeNode('generate', 'g', 0, 0)
  g.params.count = count
  return {
    nodes: [
      { ...makeNode('text', 't', 0, 0), params: { text: 'a red bicycle' } },
      makeNode('prompt-to-image', 'p', 0, 0),
      g,
      makeNode('output', 'o', 0, 0),
      makeNode('preview', 'v', 0, 0),
    ],
    edges: [
      { id: 'e1', from: { node: 't', port: 'text' }, to: { node: 'p', port: 'prompt' } },
      { id: 'e2', from: { node: 'p', port: 'recipe' }, to: { node: 'g', port: 'recipe' } },
      { id: 'e3', from: { node: 'g', port: 'images' }, to: { node: 'o', port: 'images' } },
      { id: 'e4', from: { node: 'p', port: 'recipe' }, to: { node: 'v', port: 'recipe' } },
    ],
  }
}

const done = (): ImageSlot => ({ status: 'done', blob: new Blob(['x'], { type: 'image/png' }) })

function run(id: string, slots: ImageSlot[], startedAt = 1): Generation {
  return {
    id,
    tool: 'image-workflow',
    projectId: 'p1',
    prompt: '',
    options: {},
    size: { width: 1, height: 1 },
    slots,
    references: [],
    startedAt,
    meta: { nodeId: 'g', signature: '' },
  } as unknown as Generation
}

describe('pickedSlot', () => {
  it('picks the only image of a run by itself', () => {
    const w = workflow()
    expect(pickedSlot(w, w.nodes[3], [run('r1', [done()])])).toMatchObject({ index: 0 })
  })

  it('waits for a pick when the newest run made several', () => {
    const w = workflow(2)
    const older = run('r1', [done(), done()], 1)
    const newer = run('r2', [done(), done()], 2)
    expect(pickedSlot(w, w.nodes[3], [older, newer])).toBeUndefined()
    w.nodes[3].params.pick = { run: 'r2', index: 1 }
    expect(pickedSlot(w, w.nodes[3], [older, newer])).toMatchObject({ index: 1 })
  })

  it('keeps a pick from an older run, and lets go of it once that run is deleted', () => {
    const w = workflow()
    const older = run('r1', [done()], 1)
    const newer = run('r2', [done()], 2)
    w.nodes[3].params.pick = { run: 'r1', index: 0 }
    expect(pickedSlot(w, w.nodes[3], [older, newer])?.run.id).toBe('r1')
    // Deleted: the newest run's only image goes on instead.
    expect(pickedSlot(w, w.nodes[3], [newer])?.run.id).toBe('r2')
  })
})

describe('signatureOf', () => {
  it('changes with what is above a Generate, not with what is beside it', () => {
    const w = workflow()
    const before = signatureOf(w, 'g', [])
    const moved = { ...w, nodes: w.nodes.map((n) => (n.id === 'v' ? { ...n, x: 500 } : n)) }
    expect(signatureOf(moved, 'g', [])).toBe(before)
    const edited = {
      ...w,
      nodes: w.nodes.map((n) => (n.id === 't' ? { ...n, params: { text: 'a blue bicycle' } } : n)),
    }
    expect(signatureOf(edited, 'g', [])).not.toBe(before)
  })
})

describe('recipeInto', () => {
  it('shows the prompt that Prompt to Image will send', async () => {
    const w = workflow()
    const recipe = await recipeInto(w, w.nodes[4], [])
    expect(recipe.preview).toBe('a red bicycle')
    const render = { model: 'nano-banana-3', format: 'png', seed: '', width: 1, height: 1 } as const
    expect(recipe.build(render).prompt).toBe('a red bicycle')
    // A camera: its angle first, the prompt, then the CAMERA block.
    const lines = recipe
      .build({
        ...render,
        cameraSettings: {
          direction: 0,
          level: 'ground',
          lens: 'wide',
          place: 'center',
          shot: 'full',
        },
      })
      .prompt.split('\n')
    expect(lines[0]).toMatch(/^Shot as a full-body shot.*photographed from the floor/)
    expect(lines[1]).toBe('a red bicycle')
    expect(lines[2]).toMatch(/^CAMERA: /)
  })

  it('keeps the camera off the tools that keep their photo’s camera', async () => {
    const remix = makeNode('photo-remix', 'r', 0, 0)
    const img = {
      name: 'a.png',
      blob: new Blob(['x']),
      dataUrl: 'data:image/png;base64,eA==',
      width: 10,
      height: 10,
    }
    const w: Workflow = {
      nodes: [
        { ...makeNode('image', 'i', 0, 0), params: { image: img } },
        { ...makeNode('text', 't', 0, 0), params: { text: 'make it night' } },
        remix,
        makeNode('preview', 'v', 0, 0),
      ],
      edges: [
        { id: 'a', from: { node: 'i', port: 'image' }, to: { node: 'r', port: 'template' } },
        { id: 'b', from: { node: 't', port: 'text' }, to: { node: 'r', port: 'details' } },
        { id: 'c', from: { node: 'r', port: 'recipe' }, to: { node: 'v', port: 'recipe' } },
      ],
    }
    const recipe = await recipeInto(w, w.nodes[3], [])
    expect(recipe.usesCamera).toBeFalsy()
  })

  it('names the node that is missing an input', async () => {
    const w = workflow()
    w.edges = w.edges.filter((e) => e.id !== 'e1')
    await expect(recipeInto(w, w.nodes[4], [])).rejects.toMatchObject({ nodeId: 'p' })
  })
})

describe('Character Create', () => {
  function characterFlow(params: Record<string, unknown> = {}): Workflow {
    const ch = makeNode('character-create', 'c', 0, 0)
    ch.params = { ...ch.params, description: 'short black hair', ...params }
    return {
      nodes: [ch, makeNode('preview', 'v', 0, 0)],
      edges: [{ id: 'e1', from: { node: 'c', port: 'recipe' }, to: { node: 'v', port: 'recipe' } }],
    }
  }

  it('writes the Character Create prompt from the node settings', async () => {
    const w = characterFlow()
    const recipe = await recipeInto(w, w.nodes[1], [])
    // New nodes start at the default female height and age.
    expect(recipe.title).toContain('175 cm · 24 y')
    expect(recipe.preview).toContain('short black hair')
    expect(recipe.defaultSize.height).toBeGreaterThan(recipe.defaultSize.width)
  })

  it('asks for a height left empty', async () => {
    const w = characterFlow({ cm: Number.NaN })
    await expect(recipeInto(w, w.nodes[1], [])).rejects.toMatchObject({ nodeId: 'c' })
  })

  it('takes the view and camera words from a wired Camera', async () => {
    const w = characterFlow()
    const recipe = await recipeInto(w, w.nodes[1], [])
    const render = {
      model: 'nano-banana-3',
      format: 'png',
      seed: '',
      width: 900,
      height: 1600,
    } as const
    const plain = recipe.build(render).prompt
    const turned = recipe.build({
      ...render,
      cameraSettings: { direction: 90, level: 'low', lens: 'wide', place: 'center', shot: 'auto' },
    }).prompt
    expect(turned).not.toBe(plain)
    expect(turned).toContain('24 mm wide-angle lens')
    expect(turned).toContain('True side profile')
    expect(plain).toContain('Front view')
  })

  it('says a shot from below in the first sentence and lets it change the body’s look', async () => {
    const w = characterFlow()
    const recipe = await recipeInto(w, w.nodes[1], [])
    const render = {
      model: 'nano-banana-3',
      format: 'png',
      seed: '',
      width: 900,
      height: 1600,
    } as const
    const low = recipe.build({
      ...render,
      cameraSettings: {
        direction: 0,
        level: 'ground',
        lens: 'normal',
        place: 'left',
        shot: 'auto',
      },
    }).prompt
    expect(low.split('\n')[0]).toContain("worm's-eye view looking up")
    expect(low).toContain('PERSPECTIVE:')
    expect(low).not.toContain('Do not enlarge the head')
    expect(low).not.toContain('elongated limbs')
    // Character Create frames on its own: the camera's place in the frame is not sent.
    expect(low).not.toContain('third of the frame')
    // Level, as a reference sheet: the proportions keep all their rules.
    const level = recipe.build({
      ...render,
      cameraSettings: { direction: 0, level: 'eye', lens: 'tele', place: 'center', shot: 'auto' },
    }).prompt
    expect(level).not.toContain('PERSPECTIVE:')
    expect(level).toContain('Do not enlarge the head')
  })

  it('takes the pose and expression from wired Pose and Expression nodes', async () => {
    const w = characterFlow()
    const pose = makeNode('pose', 'po', 0, 0)
    pose.params.pick = {
      gender: 'female',
      set: 'standing',
      n: 1,
      label: 'Hands on hips',
      seat: 'none',
    }
    const face = makeNode('expression', 'ex', 0, 0)
    face.params.expression = 'smile'
    w.nodes.push(pose, face)
    w.edges.push(
      { id: 'p', from: { node: 'po', port: 'pose' }, to: { node: 'c', port: 'pose' } },
      { id: 'x', from: { node: 'ex', port: 'expression' }, to: { node: 'c', port: 'expression' } },
    )
    const recipe = await recipeInto(w, w.nodes[1], [])
    expect(recipe.preview).toContain('closed-mouth smile')
    expect(recipe.preview).toMatch(/pose/i)
    // Without the nodes: a neutral face.
    const plain = await recipeInto(characterFlow(), characterFlow().nodes[1], [])
    expect(plain.preview).not.toContain('closed-mouth smile')
  })

  it('uses a picked Clone Pose result as the pose, with what it rests on', async () => {
    const w = characterFlow()
    const g = makeNode('generate', 'g', 0, 0)
    const out = makeNode('output', 'o', 0, 0)
    const pose = makeNode('pose', 'po', 0, 0)
    w.nodes.push(g, out, pose)
    w.edges.push(
      { id: 'a', from: { node: 'g', port: 'images' }, to: { node: 'o', port: 'images' } },
      { id: 'b', from: { node: 'o', port: 'picked' }, to: { node: 'po', port: 'image' } },
      { id: 'c', from: { node: 'po', port: 'pose' }, to: { node: 'c', port: 'pose' } },
    )
    const prepared = {
      name: 'pose.png',
      blob: new Blob(['x']),
      dataUrl: 'data:image/png;base64,eA==',
      width: 600,
      height: 900,
    }
    const slot = { ...done(), note: 'Crouching, chin on hand · on the floor' }
    const runs = [run('r1', [slot])]
    const prep = await import('../prompt/references')
    const spy = vi.spyOn(prep, 'prepareReference').mockResolvedValue(prepared)
    const recipe = await recipeInto(w, w.nodes[1], runs)
    spy.mockRestore()
    expect(recipe.references.map((r) => r.role)).toContain('Pose')
    // On the floor: a squarer picture than standing.
    const standing = await recipeInto(characterFlow(), characterFlow().nodes[1], [])
    expect(recipe.defaultSize.height / recipe.defaultSize.width).toBeLessThan(
      standing.defaultSize.height / standing.defaultSize.width,
    )
  })

  it('stops at an empty Image node, also on an optional input, and names it', async () => {
    const w = characterFlow()
    const face = makeNode('image', 'face', 0, 0)
    face.title = 'Face (optional)'
    w.nodes.push(face)
    w.edges.push({
      id: 'f',
      from: { node: 'face', port: 'image' },
      to: { node: 'c', port: 'character' },
    })
    await expect(recipeInto(w, w.nodes[1], [])).rejects.toMatchObject({
      nodeId: 'face',
      message: expect.stringContaining('Face (optional) has no image yet'),
    })
  })

  it('still stops at an empty Image node on a required input', async () => {
    const remix = makeNode('photo-remix', 'r', 0, 0)
    const w: Workflow = {
      nodes: [makeNode('image', 'i', 0, 0), remix, makeNode('preview', 'v', 0, 0)],
      edges: [
        { id: 'a', from: { node: 'i', port: 'image' }, to: { node: 'r', port: 'template' } },
        { id: 'b', from: { node: 'r', port: 'recipe' }, to: { node: 'v', port: 'recipe' } },
      ],
    }
    await expect(recipeInto(w, w.nodes[2], [])).rejects.toMatchObject({ nodeId: 'i' })
  })

  it('faces the camera without a Camera node, whatever an older node saved', async () => {
    const w = characterFlow({ angle: 90 })
    const recipe = await recipeInto(w, w.nodes[1], [])
    expect(recipe.preview).toContain('Front view')
    expect(recipe.preview).not.toContain('True side profile')
  })
})

describe('Clone Pose node', () => {
  it('starts each mannequin at its own default height, and keeps the height set', () => {
    const node = makeNode('clone-pose', 'cp', 0, 0)
    expect(clonePoseParams(node)).toEqual({
      gender: 'female',
      heights: { female: 175, male: 192 },
      cm: 175,
    })
    const male = { ...node, params: { ...node.params, gender: 'male' } }
    expect(clonePoseParams(male).cm).toBe(192)
    const set = { ...node, params: { gender: 'female', heights: { female: 160, male: 192 } } }
    expect(clonePoseParams(set).cm).toBe(160)
  })

  it('gives a node saved before heights the defaults, and checks what it reads', () => {
    const old = { ...makeNode('clone-pose', 'cp', 0, 0), params: { gender: 'male' } }
    expect(clonePoseParams(old).cm).toBe(192)
    const wrong = { ...old, params: { gender: 'robot', heights: { female: 999, male: 'x' } } }
    expect(clonePoseParams(wrong)).toEqual({
      gender: 'female',
      heights: { female: 175, male: 192 },
      cm: 175,
    })
  })
})
