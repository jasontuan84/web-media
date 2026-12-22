import { useEffect, useSyncExternalStore } from 'react'
import { changeChannel, mustReload, wrote } from '@/lib/changes'
import { fromStored, pointerPaths, sweep, toStored } from '@/lib/files/store'
import { MAX_AGE, MAX_HEIGHT, MIN_HEIGHT } from '@/tools/image/ai/character/spec'
import type { BodyGender } from '@/tools/image/ai/remix/body'
import { MIN_AGE } from '@/tools/image/ai/remix/body'

/*
 * The user's characters: a person described once (gender, age, height,
 * notes) with one photo of them, kept in this browser and picked in the AI
 * image tools instead of filling the same inputs again. The photo goes to
 * the AI as the tool's character or person photo, as if chosen there.
 * Records are in their own IndexedDB database; the photos are files in the
 * site's private folder, characters/ (src/lib/files/store.ts), prepared as
 * references (scaled, without metadata). They outlive projects.
 */

/** The photo, prepared as a reference. */
export interface CharacterPhoto {
  blob: Blob
  width: number
  height: number
}

export interface Character {
  id: string
  name: string
  gender: BodyGender
  age: number
  /** Height in centimetres. */
  cm: number
  /** Anything the photo does not say: marks, style, what they always wear. */
  notes: string
  photo?: CharacterPhoto
  createdAt: number
  updatedAt: number
}

export const MAX_NAME = 40
export const MAX_NOTES = 600

/** "Female · 28 · 168 cm" */
export function characterLine(character: Pick<Character, 'gender' | 'age' | 'cm'>): string {
  const gender = character.gender === 'female' ? 'Female' : 'Male'
  return `${gender} · ${character.age} · ${character.cm} cm`
}

/** What is wrong with a character before it can be saved, or null. */
export function characterProblem(
  character: Pick<Character, 'name' | 'age' | 'cm' | 'photo'>,
): string | null {
  if (!character.name.trim()) return 'Give the character a name.'
  if (!character.photo) return 'Add a photo of the character.'
  if (!Number.isFinite(character.age) || character.age < MIN_AGE || character.age > MAX_AGE)
    return `Age: ${MIN_AGE} to ${MAX_AGE}.`
  if (!Number.isFinite(character.cm) || character.cm < MIN_HEIGHT || character.cm > MAX_HEIGHT)
    return `Height: ${MIN_HEIGHT} to ${MAX_HEIGHT} cm.`
  return null
}

/** A record as read from storage, checked; null when it cannot be a character. */
// biome-ignore lint/suspicious/noExplicitAny: read from storage, every field is checked.
export function characterFrom(v: any): Character | null {
  if (!v || typeof v !== 'object' || typeof v.id !== 'string') return null
  const p = v.photo
  const photo =
    p?.blob instanceof Blob && p.blob.size > 0 && p.width > 0 && p.height > 0
      ? { blob: p.blob as Blob, width: Number(p.width), height: Number(p.height) }
      : undefined
  return {
    id: v.id,
    name: typeof v.name === 'string' ? v.name.slice(0, MAX_NAME) : 'Character',
    gender: v.gender === 'male' ? 'male' : 'female',
    age: Number.isFinite(v.age) ? v.age : 25,
    cm: Number.isFinite(v.cm) ? v.cm : 168,
    notes: typeof v.notes === 'string' ? v.notes.slice(0, MAX_NOTES) : '',
    ...(photo ? { photo } : {}),
    createdAt: Number.isFinite(v.createdAt) ? v.createdAt : 0,
    updatedAt: Number.isFinite(v.updatedAt) ? v.updatedAt : 0,
  }
}

/**
 * A description with the character's notes added once: after what is there,
 * on a line of their own, cut to `max` characters.
 */
export function withNotes(description: string, notes: string, max: number): string {
  const note = notes.trim()
  if (!note || description.includes(note)) return description
  const before = description.trimEnd()
  return (before ? `${before}\n${note}` : note).slice(0, max)
}

/** The character's photo as a file, to be prepared like one chosen from the computer. */
export function characterFile(character: Character): File | undefined {
  const photo = character.photo
  if (!photo) return undefined
  const name =
    character.name
      .replace(/[\\/:*?"<>|\n]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40) || 'character'
  const ext = photo.blob.type === 'image/png' ? 'png' : 'jpg'
  return new File([photo.blob], `${name}.${ext}`, { type: photo.blob.type || 'image/jpeg' })
}

/* Storage. */

export const CHARACTERS_DB = 'webmedia-characters'
const NAME = CHARACTERS_DB
const STORE = 'characters'
const FOLDER = 'characters'

let opening: Promise<IDBDatabase> | null = null

export function openCharactersDb(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE))
        request.result.createObjectStore(STORE, { keyPath: 'id' })
    }
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => {
        db.close()
        opening = null
      }
      resolve(db)
    }
    request.onerror = () => {
      opening = null
      reject(request.error)
    }
  })
  return opening
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await openCharactersDb()
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const request = work(tx.objectStore(STORE))
    tx.oncomplete = () => resolve(request.result)
    tx.onerror = () => reject(tx.error ?? request.error)
    tx.onabort = () => reject(tx.error ?? new Error('Saving the character was cancelled.'))
  })
}

let items: Character[] = []
/** Set once the first read is done, whether it found any or failed. */
let ready = false
let started: Promise<void> | null = null
let error: string | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

const byNewest = (a: Character, b: Character) => b.updatedAt - a.updatedAt

/** Reads the characters once; later calls wait for the same read. */
export function startCharacters(): Promise<void> {
  started ??= run<unknown[]>('readonly', (store) => store.getAll())
    .then(async (records) => {
      // Files of characters deleted on an earlier visit, or of a save that failed.
      void sweep(FOLDER, pointerPaths(records)).catch(() => {})
      const read = (await fromStored(records)).flatMap((r) => characterFrom(r) ?? [])
      const known = new Set(read.map((c) => c.id))
      // Characters saved while reading stay.
      items = [...read, ...items.filter((c) => !known.has(c.id))].sort(byNewest)
      ready = true
      emit()
    })
    .catch((e: unknown) => {
      error = e instanceof Error ? e.message : 'Saved characters could not be read.'
      started = null
      ready = true
      emit()
    })
  return started
}

// Another tab or sync saved or deleted one: read them again, as they are saved now.
const channel = changeChannel(NAME)
channel.listen((message) => {
  if (!mustReload(message)) return
  run<unknown[]>('readonly', (store) => store.getAll())
    .then((records) => fromStored(records))
    .then((records) => {
      items = records.flatMap((r) => characterFrom(r) ?? []).sort(byNewest)
      emit()
    })
    .catch(() => {})
})
const notifyOthers = () => wrote(channel)

/** Every character, newest first, and a read or save error. Re-renders when they change. */
export function useCharacters() {
  useEffect(() => {
    void startCharacters()
  }, [])
  const list = useSyncExternalStore(subscribe, () => items)
  const problem = useSyncExternalStore(subscribe, () => error)
  const loaded = useSyncExternalStore(subscribe, () => ready)
  return { characters: list, error: problem, loaded }
}

export function characterById(id: string): Character | undefined {
  return items.find((c) => c.id === id)
}

/** Saves a new or changed character; resolves once it is stored. */
export async function saveCharacter(character: Character): Promise<Character> {
  const record: Character = { ...character, updatedAt: Date.now() }
  try {
    const stored = await toStored(record, FOLDER)
    await run('readwrite', (store) => store.put(stored))
    error = null
  } catch (e) {
    error =
      e instanceof DOMException && e.name === 'QuotaExceededError'
        ? 'The browser is out of space for saved characters.'
        : 'The character could not be saved in this browser.'
    emit()
    throw e
  }
  items = [record, ...items.filter((c) => c.id !== record.id)].sort(byNewest)
  emit()
  notifyOthers()
  return record
}

export async function deleteCharacter(id: string): Promise<void> {
  items = items.filter((c) => c.id !== id)
  emit()
  // Its files stay until the next visit: a form may still show a photo.
  await run('readwrite', (store) => store.delete(id))
  notifyOthers()
}

/** A new, empty character. */
export function newCharacter(gender: BodyGender = 'female'): Character {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    name: '',
    gender,
    age: 25,
    cm: gender === 'female' ? 165 : 178,
    notes: '',
    createdAt: now,
    updatedAt: now,
  }
}
