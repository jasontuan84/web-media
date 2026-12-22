import { useEffect, useState, useSyncExternalStore } from 'react'
import { downloadBlob } from '@/lib/download'
import { pointerPaths } from '@/lib/files/store'
import { readArchive, writeArchive } from './archive'
import * as db from './db'

/**
 * Saved projects of the AI image tools: a project is a named set of runs of
 * one tool, kept in this browser (its data in IndexedDB, its images as files
 * in the site's private folder; see db.ts) until deleted. Each tool has one
 * open project; with none open, the first run starts one.
 */

export interface Project {
  id: string
  tool: string
  name: string
  createdAt: number
  updatedAt: number
  /** Counted when a run is saved or removed. */
  runs: number
  images: number
  bytes: number
}

/** What the store needs to know of a saved run; generations.ts saves the rest. */
export interface SavedRunShape {
  id: string
  projectId: string
  tool: string
  startedAt: number
  slots: { status: string; blob?: Blob }[]
}

export const MAX_NAME = 80
const CURRENT_KEY = 'projects:current'

type Status = 'loading' | 'ready' | 'error'

let status: Status = 'loading'
let loadError: string | undefined
let projects: Project[] = []
let current: Record<string, string | null> = readCurrent()
/** The last save that failed, shown in the project bar until the next one works. */
let saveError: string | undefined
let started = false
const listeners = new Set<() => void>()

interface Snapshot {
  status: Status
  error?: string
  projects: Project[]
  current: Record<string, string | null>
  saveError?: string
}
let snapshot: Snapshot = { status, projects, current }

function emit() {
  snapshot = { status, error: loadError, projects, current, saveError }
  for (const listener of listeners) listener()
}

export function subscribeProjects(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function readCurrent(): Record<string, string | null> {
  try {
    const v = JSON.parse(localStorage.getItem(CURRENT_KEY) ?? '{}')
    return typeof v === 'object' && v !== null ? v : {}
  } catch {
    return {}
  }
}

function writeCurrent() {
  try {
    localStorage.setItem(CURRENT_KEY, JSON.stringify(current))
  } catch {
    // Private mode or full: the open project is only forgotten on reload.
  }
}

const byRecent = (a: Project, b: Project) => b.updatedAt - a.updatedAt

/** Loads the project list once; every hook calls it. */
export function startProjects() {
  if (started) return
  started = true
  db.getAll<Project>('projects')
    .then((list) => {
      // Keep a project made before the list came back (its save may still be on its way).
      const saved = new Set(list.map((p) => p.id))
      projects = [...projects.filter((p) => !saved.has(p.id)), ...list].sort(byRecent)
      // A remembered project that was deleted elsewhere: open none.
      for (const tool of Object.keys(current)) {
        const id = current[tool]
        if (id && !projects.some((p) => p.id === id)) current = { ...current, [tool]: null }
      }
      status = 'ready'
      emit()
    })
    .catch((error) => {
      status = 'error'
      loadError =
        error instanceof Error ? error.message : 'This browser does not allow saving here.'
      emit()
    })
}

export function reportSaveError(error: unknown) {
  const quota = error instanceof DOMException && error.name === 'QuotaExceededError'
  saveError = quota
    ? 'Not saved: the browser’s storage is full. Delete old projects to make room.'
    : `Not saved: ${error instanceof Error ? error.message : String(error)}`
  emit()
}

export function clearSaveError() {
  if (!saveError) return
  saveError = undefined
  emit()
}

export function useProjectsState(): Snapshot {
  useEffect(startProjects, [])
  return useSyncExternalStore(subscribeProjects, () => snapshot)
}

/** The open project's id; null when the next run starts a new one. */
export function currentProjectId(tool: string): string | null {
  return current[tool] ?? null
}

export function projectById(id: string): Project | undefined {
  return projects.find((p) => p.id === id)
}

export function openProject(tool: string, id: string | null) {
  if ((current[tool] ?? null) === id) return
  current = { ...current, [tool]: id }
  writeCurrent()
  emit()
}

let askedToPersist = false

/** Asks the browser not to clear saved projects when the disk runs low. */
export async function requestPersist(): Promise<boolean> {
  if (!navigator.storage?.persist) return false
  if (await navigator.storage.persisted()) return true
  return navigator.storage.persist()
}

export function nameFrom(text: string) {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return 'Untitled project'
  return clean.length > 48 ? `${clean.slice(0, 47).trimEnd()}…` : clean
}

/** Makes a project and opens it. The record exists at once; saving goes on in the background. */
export function createProject(tool: string, name: string): Project {
  const now = Date.now()
  const project: Project = {
    id: crypto.randomUUID(),
    tool,
    name: name.slice(0, MAX_NAME) || 'Untitled project',
    createdAt: now,
    updatedAt: now,
    runs: 0,
    images: 0,
    bytes: 0,
  }
  projects = [project, ...projects]
  current = { ...current, [tool]: project.id }
  writeCurrent()
  emit()
  db.put('projects', project).catch(reportSaveError)
  if (!askedToPersist) {
    askedToPersist = true
    void requestPersist().catch(() => {})
  }
  return project
}

function replaceProject(next: Project) {
  projects = projects.map((p) => (p.id === next.id ? next : p)).sort(byRecent)
  emit()
}

export async function renameProject(id: string, name: string) {
  const project = projectById(id)
  const clean = name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME)
  if (!project || !clean || clean === project.name) return
  const next = { ...project, name: clean, updatedAt: Date.now() }
  replaceProject(next)
  await db.put('projects', next)
}

export async function deleteProject(id: string) {
  await db.removeProject(id)
  projects = projects.filter((p) => p.id !== id)
  for (const tool of Object.keys(current)) {
    if (current[tool] === id) current = { ...current, [tool]: null }
  }
  writeCurrent()
  emit()
}

export async function deleteAllProjects() {
  await db.clearAll()
  projects = []
  current = {}
  writeCurrent()
  emit()
}

/* Covers: a small WebP of the project's newest image, for the Projects page. */

const COVER_SIDE = 480
let coverVersion = 0

async function makeCover(blob: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  try {
    const scale = Math.min(1, COVER_SIDE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No canvas')
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, width, height)
    return await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 })
  } finally {
    bitmap.close()
  }
}

const refreshing = new Map<string, Promise<void>>()
const again = new Set<string>()

/**
 * Counts a project's runs, images and bytes from what is saved, and remakes
 * its cover when the newest image changed. Calls made while one runs are
 * folded into one more pass.
 */
export function refreshProject(id: string): Promise<void> {
  const running = refreshing.get(id)
  if (running) {
    again.add(id)
    return running
  }
  const pass = (async () => {
    try {
      do {
        again.delete(id)
        await refreshOnce(id)
      } while (again.has(id))
    } finally {
      refreshing.delete(id)
    }
  })()
  refreshing.set(id, pass)
  return pass
}

async function refreshOnce(id: string) {
  const project = projectById(id)
  if (!project) return
  const runs = await db.getByIndex<SavedRunShape>('generations', 'projectId', id)
  let images = 0
  let bytes = 0
  let newest: { at: number; blob: Blob } | undefined
  for (const run of runs) {
    for (const slot of run.slots) {
      if (slot.status !== 'done' || !slot.blob) continue
      images++
      bytes += slot.blob.size
      if (!newest || run.startedAt > newest.at) newest = { at: run.startedAt, blob: slot.blob }
    }
  }
  const latest = projectById(id)
  if (!latest) return
  const next: Project = { ...latest, runs: runs.length, images, bytes, updatedAt: Date.now() }
  replaceProject(next)
  await db.put('projects', next)
  if (newest) {
    try {
      await db.putKeyed('thumbs', id, await makeCover(newest.blob))
    } catch {
      // No cover is fine: the card shows the tool's icon.
    }
  } else {
    await db.remove('thumbs', id)
  }
  coverVersion++
  emit()
  // Files of removed runs and old covers: delete them once nothing points to them.
  void db.sweepProject(id).catch(() => {})
}

/** The project's cover as an object URL, or null while there is none. */
export function useCover(id: string): string | null {
  // Changes when any cover is remade: read this one again.
  const version = useSyncExternalStore(subscribeProjects, () => coverVersion)
  const [url, setUrl] = useState<string | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: version says when to read again
  useEffect(() => {
    let alive = true
    let made: string | null = null
    db.get<Blob>('thumbs', id)
      .then((blob) => {
        if (!alive) return
        made = blob ? URL.createObjectURL(blob) : null
        setUrl(made)
      })
      .catch(() => {
        if (alive) setUrl(null)
      })
    return () => {
      alive = false
      if (made) URL.revokeObjectURL(made)
    }
  }, [id, version])
  return url
}

/* Export and import: one zip per project. */

interface ProjectArchive {
  project: Project
  generations: SavedRunShape[]
  /** The tool's form as it was left; older files have none. */
  draft?: unknown
}

function fileName(name: string) {
  const safe = name
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  return `${safe || 'project'}.webmedia.zip`
}

export async function exportProject(id: string) {
  const project = projectById(id)
  if (!project) return
  const generations = await db.getByIndex<SavedRunShape>('generations', 'projectId', id)
  generations.sort((a, b) => a.startedAt - b.startedAt)
  const draft = await db.get<unknown>('drafts', id)
  const archive: ProjectArchive = { project, generations, ...(draft ? { draft } : {}) }
  downloadBlob(await writeArchive(archive), fileName(project.name))
}

/**
 * Adds a project from a file exportProject wrote, under new ids: importing
 * the same file twice gives two projects. Returns the new project.
 */
export async function importProject(file: Blob, knownTools: string[]): Promise<Project> {
  const data = (await readArchive(file)) as Partial<ProjectArchive>
  // Files come in the zip, never as pointers into this browser's own folder.
  if (pointerPaths(data).size) throw new Error('The project file is damaged.')
  const source = data.project
  if (!source || typeof source.tool !== 'string' || !Array.isArray(data.generations)) {
    throw new Error('The project file is damaged.')
  }
  if (!knownTools.includes(source.tool)) {
    throw new Error('This project belongs to a tool this version of WebMedia does not have.')
  }
  const now = Date.now()
  const project: Project = {
    id: crypto.randomUUID(),
    tool: source.tool,
    name: String(source.name ?? 'Imported project').slice(0, MAX_NAME),
    createdAt: typeof source.createdAt === 'number' ? source.createdAt : now,
    updatedAt: now,
    runs: 0,
    images: 0,
    bytes: 0,
  }
  const generations = data.generations.map((g) => ({
    ...g,
    id: crypto.randomUUID(),
    projectId: project.id,
    tool: project.tool,
  }))
  await db.put('projects', project)
  if (generations.length) await db.put('generations', ...generations)
  if (data.draft && typeof data.draft === 'object')
    await db.putKeyed('drafts', project.id, data.draft)
  projects = [project, ...projects]
  emit()
  await refreshProject(project.id)
  void requestPersist().catch(() => {})
  return project
}

/* Storage: how much the browser lets this site keep, and whether it may clear it. */

export interface StorageInfo {
  usage?: number
  quota?: number
  persisted?: boolean
}

export async function storageInfo(): Promise<StorageInfo> {
  const storage = navigator.storage
  if (!storage) return {}
  const [estimate, persisted] = await Promise.all([
    storage.estimate?.().catch(() => undefined),
    storage.persisted?.().catch(() => undefined),
  ])
  return { usage: estimate?.usage, quota: estimate?.quota, persisted }
}
