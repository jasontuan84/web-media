import { describe, expect, it, vi } from 'vitest'
import { SYNCED_LOCAL_KEYS, scopes } from './scopes'

// The stores' own modules pull in the whole app; only their names are needed here.
vi.mock('@/ai/projects/db', () => ({ PROJECTS_DB: 'webmedia-projects', openDb: vi.fn() }))
vi.mock('@/gallery/store', () => ({ GALLERY_DB: 'webmedia-gallery', openGalleryDb: vi.fn() }))
vi.mock('@/tools/image/ai/character/customRefs', () => ({
  CUSTOM_REFS_DB: 'webmedia-character-refs',
  openCustomRefsDb: vi.fn(),
}))
vi.mock('@/tools/personal/characters/characters', () => ({
  CHARACTERS_DB: 'webmedia-characters',
  openCharactersDb: vi.fn(),
}))

describe('what sync sends', () => {
  it('never includes the fal.ai key or sync’s own sign-in', () => {
    const keys: readonly string[] = SYNCED_LOCAL_KEYS
    for (const secret of ['webmedia:fal', 'webmedia:sync-token', 'webmedia:sync-account'])
      expect(keys).not.toContain(secret)
    expect(keys.some((k) => /fal|token|secret/i.test(k))).toBe(false)
  })

  it('names each scope once', () => {
    const ids = scopes.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('gallery.items')
    expect(ids).toContain('projects.drafts')
  })

  it('writes only the synced localStorage keys', async () => {
    const store = new Map<string, string>()
    globalThis.localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    } as unknown as Storage
    store.set('webmedia:fal', 'secret')
    const local = scopes.find((s) => s.id === 'local')
    expect(local).toBeDefined()
    expect([...((await local?.readAll()) ?? new Map()).keys()]).toEqual([])
    await local?.write([{ key: 'webmedia:fal', value: 'stolen' }], ['webmedia:fal'])
    expect(store.get('webmedia:fal')).toBe('secret')
  })
})
