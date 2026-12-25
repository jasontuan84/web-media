import { afterEach, describe, expect, it, vi } from 'vitest'
import { parseLocal } from '@/ai/connections'
import { AiError } from '@/ai/errors'
import { hiddenOn } from '@/tools/image/ai/prompt/availability'
import {
  listPriceOn,
  localInput,
  maxImagesOn,
  modelOn,
  modelsOn,
  referencesCost,
  runsOn,
  sanitizeOptions,
} from '@/tools/image/ai/prompt/options'
import {
  DEFAULT_URL,
  generateImage,
  getHealth,
  isLoopback,
  normalizeUrl,
  noteOf,
  toError,
} from './client'

afterEach(() => vi.unstubAllGlobals())

const answer = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

describe('the local service address', () => {
  it('is made whole as typed', () => {
    expect(normalizeUrl('')).toBe(DEFAULT_URL)
    expect(normalizeUrl(' 127.0.0.1:9000/ ')).toBe('http://127.0.0.1:9000')
    expect(normalizeUrl('http://localhost:8765/v1/health')).toBe('http://localhost:8765')
    expect(() => normalizeUrl('ftp://x')).toThrow(AiError)
    expect(() => normalizeUrl('not an address')).toThrow(AiError)
    // Another machine is not "this computer": the prompt and photos would leave it.
    expect(() => normalizeUrl('http://192.168.1.20:8765')).toThrow(/this computer/)
    expect(() => normalizeUrl('https://example.com')).toThrow(/this computer/)
  })

  it('knows this computer from another', () => {
    expect(isLoopback('http://127.0.0.1:8765')).toBe(true)
    expect(isLoopback('http://localhost:8765')).toBe(true)
    expect(isLoopback('http://192.168.1.20:8765')).toBe(false)
  })
})

describe('an address that is not this computer', () => {
  it('is never fetched, though it was saved', async () => {
    const fetched = vi.fn()
    vi.stubGlobal('fetch', fetched)
    const far = 'http://192.168.1.20:8765'
    await expect(getHealth(far)).rejects.toThrow(/this computer/)
    await expect(generateImage(far, { prompt: 'x' } as never)).rejects.toThrow(/this computer/)
    await expect(getHealth('http://127.0.0.1@evil.example')).rejects.toThrow(/this computer/)
    expect(fetched).not.toHaveBeenCalled()
    const saved = (key: string) => JSON.stringify({ key, verifiedAt: 1 })
    expect(parseLocal(saved(far))).toBeNull()
    expect(parseLocal(saved(DEFAULT_URL))?.key).toBe(DEFAULT_URL)
  })
})

describe('the local service answers', () => {
  it('keeps the service’s own error words', () => {
    const error = toError(400, { error: { kind: 'input', message: 'A prompt is needed.' } })
    expect([error.kind, error.message, error.status]).toEqual(['input', 'A prompt is needed.', 400])
    expect(toError(500, undefined).kind).toBe('server')
    expect(toError(404, {}).kind).toBe('input')
  })

  it('refuses another program on the port', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => answer({ hello: 'world' })),
    )
    await expect(getHealth(DEFAULT_URL)).rejects.toThrow(/not the WebMedia local service/)
  })

  it('says how to start the service when nothing answers', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await expect(getHealth(DEFAULT_URL)).rejects.toMatchObject({ kind: 'network' })
    await expect(getHealth(DEFAULT_URL)).rejects.toThrow(/local_service\/run\.sh/)
  })

  it('names the step a run is on', () => {
    expect(noteOf({ phase: 'loading' })).toMatch(/Loading the model/)
    expect(noteOf({ phase: 'denoising', step: 1, steps: 4 })).toBe('Step 2 of 4')
    expect(noteOf({ phase: 'denoising', step: 4, steps: 4 })).toBe('Step 4 of 4')
    expect(noteOf({})).toBeUndefined()
  })
})

describe('an image on the local service', () => {
  it('is queued, followed and fetched', async () => {
    const calls: string[] = []
    const states: unknown[] = []
    const jobs = [
      { id: 'j1', status: 'queued', position: 1, known: 'a' },
      { id: 'j1', status: 'running', phase: 'denoising', step: 1, steps: 4, known: 'b' },
      { id: 'j1', status: 'done', seed: 7, file: '/v1/images/j1/file', known: 'c' },
    ]
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${url.replace(DEFAULT_URL, '')}`)
        if (url.endsWith('/file')) return new Response(new Blob(['png'], { type: 'image/png' }))
        return answer(jobs.shift())
      }),
    )
    const result = await generateImage(
      DEFAULT_URL,
      { model: 'flux2-klein-9b', prompt: 'a fox', width: 1024, height: 1024, format: 'png' },
      undefined,
      (state) => states.push(state),
    )
    expect(result.seed).toBe(7)
    expect(result.blob.size).toBe(3)
    expect(calls).toEqual([
      'POST /v1/images',
      'GET /v1/images/j1?wait=20&known=a',
      'GET /v1/images/j1?wait=20&known=b',
      'GET /v1/images/j1/file',
    ])
    expect(states).toEqual([
      { status: 'IN_QUEUE', position: 1 },
      { status: 'IN_PROGRESS', note: 'Step 2 of 4' },
    ])
  })

  it('fails with the service’s words, and cancels on abort', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        answer({ id: 'j2', status: 'error', error: { kind: 'server', message: 'No weights.' } }),
      ),
    )
    const request = {
      model: 'flux2-klein-9b',
      prompt: 'a fox',
      width: 512,
      height: 512,
      format: 'png' as const,
    }
    await expect(generateImage(DEFAULT_URL, request)).rejects.toThrow('No weights.')

    const calls: string[] = []
    const controller = new AbortController()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${url.replace(DEFAULT_URL, '')}`)
        if (init?.method === 'POST') return answer({ id: 'j3', status: 'running', known: 'a' })
        if (init?.method === 'DELETE') return answer({ id: 'j3', status: 'cancelled' })
        controller.abort()
        throw new DOMException('Aborted', 'AbortError')
      }),
    )
    await expect(generateImage(DEFAULT_URL, request, controller.signal)).rejects.toMatchObject({
      kind: 'cancelled',
    })
    expect(calls).toContain('DELETE /v1/images/j3')
  })
})

describe('models on the local service', () => {
  it('are the local ones only, and free', () => {
    expect(modelsOn('local')).toEqual(['klein-9b'])
    expect(runsOn('fal', 'klein-9b')).toBe(false)
    expect(runsOn('local', 'nano-banana-3')).toBe(false)
    expect(listPriceOn('local', 'klein-9b', { width: 2048, height: 2048 })).toBe(0)
    expect(referencesCost('klein-9b', [{ width: 2048, height: 2048 }], 'local')).toBe(0)
    expect(maxImagesOn('local', 'klein-9b')).toBe(4)
  })

  it('take the place of a cloud model when the run moves to this computer', () => {
    expect(modelOn('local', 'nano-banana-3')).toBe('klein-9b')
    expect(modelOn('fal', 'klein-9b')).toBe('nano-banana-3')
    expect(sanitizeOptions({ service: 'local' }).service).toBe('local')
  })

  it('are asked for in pixels, with a seed and at most four images', () => {
    const input = localInput('klein-9b', {
      prompt: 'a fox',
      width: 1080,
      height: 1920,
      format: 'jpeg',
      seed: 5,
      imageUrls: ['a', 'b', 'c', 'd', 'e'],
    })
    expect(input).toEqual({
      model: 'flux2-klein-9b',
      prompt: 'a fox',
      width: 1080,
      height: 1920,
      format: 'jpeg',
      seed: 5,
      images: ['a', 'b', 'c', 'd'],
    })
    expect(localInput('klein-9b', { prompt: 'x', width: 1, height: 1, format: 'png' })).toEqual({
      model: 'flux2-klein-9b',
      prompt: 'x',
      width: 1,
      height: 1,
      format: 'png',
    })
  })

  it('leave the list when the service does not serve them', () => {
    expect(hiddenOn('local', {})).toEqual({})
    expect(hiddenOn('local', { localIds: ['flux2-klein-9b'] })).toEqual({})
    expect(hiddenOn('local', { localIds: ['flux2-klein-4b'] })).toEqual({ 'klein-9b': 'missing' })
  })
})
