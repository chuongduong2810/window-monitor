/**
 * Shared contract for the Context-menu editor tool. Per-tool types live under
 * `src/shared/tools/<id>.ts` (imported by both the tool's main module and its
 * view) so tools never touch the central `shared/types.ts`.
 */

/** Where a context-menu entry applies. */
export type ContextMenuTarget = 'Files' | 'Folders' | 'Desktop background' | 'Drives'

/** Registry mechanism backing the entry. */
export type ContextMenuType = 'shell' | 'shellex'

/** A single right-click context-menu entry discovered in the registry. */
export interface ContextMenuEntry {
  /** Stable id — the entry's full registry key path (also used to mutate it). */
  id: string
  /** Human label: the key's default value, falling back to the key name. */
  label: string
  /** Owning app/handler name if resolvable, else an empty string. */
  source: string
  /** Full registry key path, e.g. "HKEY_CLASSES_ROOT\\*\\shell\\open". */
  keyPath: string
  target: ContextMenuTarget
  type: ContextMenuType
  /** False when disabled (LegacyDisable set, or moved into the managed backup subkey). */
  enabled: boolean
}

/** Result of toggling one entry on/off. */
export interface ContextMenuSetResult {
  ok: boolean
  error?: string
  /** Path to the `.reg` backup, present only on the call that created it. */
  backupPath?: string
}

/** IPC channels for this tool (must be `tool:<id>:*`). */
export const CONTEXT_MENU = {
  list: 'tool:context-menu:list',
  set: 'tool:context-menu:set'
} as const

/** Order the target groups should render in the UI. */
export const CONTEXT_MENU_TARGET_ORDER: ContextMenuTarget[] = [
  'Files',
  'Folders',
  'Desktop background',
  'Drives'
]

/** Name of the managed sibling subkey shellex handlers are moved into when disabled. */
export const MANAGED_DISABLED_SUBKEY = 'WindowMonitorDisabled'
