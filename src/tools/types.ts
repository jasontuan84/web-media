import type { LucideIcon } from 'lucide-react'
import type { ComponentType } from 'react'

export type CategoryId = 'audio' | 'video' | 'image' | 'workflow' | 'personal'

export interface ToolCategory {
  id: CategoryId
  name: string
  tagline: string
  icon: LucideIcon
  /** MIME patterns a file must match to be suggested this category. */
  accepts: string[]
  /**
   * Shown only once this cloud AI service is connected in Settings, like the
   * tools that need it.
   */
  requires?: 'fal'
  /**
   * Not a menu of its own in the header: its tools are reached
   * from elsewhere, and the breadcrumb leads here instead of to the section.
   */
  elsewhere?: string
  /**
   * One tool, not a list: the word in the header opens this tool
   * (its slug) instead of dropping a menu.
   */
  opens?: string
}

export interface ToolDefinition {
  /** URL segment: /tools/:slug */
  slug: string
  name: string
  /** One line, shown on the card. */
  description: string
  category: CategoryId
  icon: LucideIcon
  /** MIME patterns the tool takes, e.g. ['audio/*'] or ['video/mp4']. */
  accepts: string[]
  /** Takes several files at once (converters, editors); others use the first. */
  multiple?: boolean
  /** Extra words that should match in search. */
  keywords?: string[]
  badge?: 'new' | 'beta' | 'ai'
  /**
   * Runs on a cloud AI service and stays hidden until it is connected in
   * Settings. The only one so far is fal.ai.
   */
  requires?: 'fal'
  /** Uses the full page width (editors with side panels). */
  wide?: boolean
  /**
   * Works like a desktop app: fills the screen below the header, edge to
   * edge, with no page title. The tool sizes itself to the
   * `--workspace-h` height it is given.
   */
  workspace?: boolean
  /** Lazy-loaded so each tool (and its WASM) ships in its own chunk. */
  load: () => Promise<{ default: ComponentType }>
}
