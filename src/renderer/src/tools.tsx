import type { ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Sidebar group a tool belongs to. */
export type ToolGroup = 'Cleanup' | 'Dev' | 'System'

/**
 * Metadata each tool exposes from `src/renderer/src/tools/<id>/meta.ts`
 * (default export). The icon is a lucide component imported by the tool itself,
 * so adding a tool never touches a central icon map.
 */
export interface ToolMeta {
  /** Stable id; also the IPC channel namespace (`tool:<id>:*`) and route key. */
  id: string
  label: string
  icon: LucideIcon
  group: ToolGroup
  /** Sort order within the group (lower first). Defaults to 100. */
  order?: number
}

/** A discovered tool: its metadata paired with its view component. */
export interface RegisteredTool {
  meta: ToolMeta
  Component: ComponentType
}

/** Extract the tool folder id from a glob key like `./tools/<id>/meta.ts`. */
function folderOf(key: string): string {
  return key.split('/')[2]
}

/**
 * Auto-discover tools by pairing each `tools/<id>/meta.ts` with its
 * `tools/<id>/view.tsx`. Purely additive: dropping in a new tool folder makes
 * it appear in the sidebar and routing with no central edits.
 */
function discover(): RegisteredTool[] {
  const metas = import.meta.glob('./tools/*/meta.ts', { eager: true }) as Record<
    string,
    { default: ToolMeta }
  >
  const views = import.meta.glob('./tools/*/view.tsx', { eager: true }) as Record<
    string,
    { default: ComponentType }
  >

  const viewByFolder = new Map<string, ComponentType>()
  for (const [key, mod] of Object.entries(views)) viewByFolder.set(folderOf(key), mod.default)

  const tools: RegisteredTool[] = []
  for (const [key, mod] of Object.entries(metas)) {
    const Component = viewByFolder.get(folderOf(key))
    if (mod.default && Component) tools.push({ meta: mod.default, Component })
  }
  return tools.sort(
    (a, b) => (a.meta.order ?? 100) - (b.meta.order ?? 100) || a.meta.label.localeCompare(b.meta.label)
  )
}

/** All registered tools, discovered once at module load. */
export const TOOLS: RegisteredTool[] = discover()

/** Tools filtered to a sidebar group. */
export function toolsInGroup(group: ToolGroup): RegisteredTool[] {
  return TOOLS.filter((t) => t.meta.group === group)
}
