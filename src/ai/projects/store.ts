import { useEffect, useSyncExternalStore } from 'react'
import { mustReload } from '@/lib/changes'
import { downloadBlob } from '@/lib/download'
import { pointerPaths } from '@/lib/files/store'
import { readArchive, writeArchive } from './archive'
import * as db from './db'

/**
 * Saved projects: a project is a named set of runs of one tool, kept in this
 * browser (its data in IndexedDB, its images as files in the site's private
 * folder; see db.ts) until deleted. Only Image Workflow keeps projects (its
 * saved workflows); the other AI image tools stopped in 1.6 and keep what the
 * user wants in the Gallery instead. Their old projects are deleted once.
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
/** The tools that still keep projects. */
const PROJECT_TOOLS = new Set(['image-workflow'])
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
    .then(async (all) => {
      // Projects of the tools that no longer keep any: deleted, once.
      const list = all.filter((p) => PROJECT_TOOLS.has(p.tool))
      for (const p of all) {
        if (PROJECT_TOOLS.has(p.tool)) continue
        await db.removeProject(p.id).catch(() => {})
        if (current[p.tool] !== undefined) {
          const { [p.tool]: _gone, ...rest } = current
          current = rest
          writeCurrent()
        }
      }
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

/** Reads the list again, as it is saved now: another tab or sync changed it. */
db.projectsChannel.listen((message) => {
  if (!mustReload(message) || status !== 'ready') return
  db.getAll<Project>('projects')
    .then((all) => {
      projects = all.filter((p) => PROJECT_TOOLS.has(p.tool)).sort(byRecent)
      for (const tool of Object.keys(current)) {
        const id = current[tool]
        if (id && !projects.some((p) => p.id === id)) current = { ...current, [tool]: null }
      }
      writeCurrent()
      emit()
    })
    .catch(() => {})
})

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

/* Counts. */

const refreshing = new Map<string, Promise<void>>()
const again = new Set<string>()

/**
 * Counts a project's runs, images and bytes from what is saved. Calls made
 * while one runs are folded into one more pass.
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
  for (const run of runs) {
    for (const slot of run.slots) {
      if (slot.status !== 'done' || !slot.blob) continue
      images++
      bytes += slot.blob.size
    }
  }
  const latest = projectById(id)
  if (!latest) return
  const next: Project = { ...latest, runs: runs.length, images, bytes, updatedAt: Date.now() }
  replaceProject(next)
  await db.put('projects', next)
  // Covers were made for the Projects page, gone since 1.6: an old one is dropped.
  await db.remove('thumbs', id)
  emit()
  // Files of removed runs and old covers: delete them once nothing points to them.
  void db.sweepProject(id).catch(() => {})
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
