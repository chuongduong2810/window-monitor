/**
 * Shared contract for the Startup manager tool. Per-tool types live under
 * `src/shared/tools/<id>.ts` (imported by both the tool's main module and its
 * view) so tools never touch the central `shared/types.ts`.
 */

/** A single startup entry, sourced from a registry Run key or a Startup folder. */
export interface StartupEntry {
  /** Stable identifier for this entry, used to target a `set` toggle. */
  id: string
  /** Registry value name, or Startup-folder file name. */
  name: string
  /** The command/path the entry launches (registry value, or file path). */
  command: string
  /** Human-readable source, e.g. "Registry (HKCU)" or "Startup Folder (User)". */
  location: string
  /** Whether the backing store is per-user or machine-wide. */
  scope: 'user' | 'machine'
  /** Whether the entry currently runs at startup. */
  enabled: boolean
  /** Backing store kind — determines how `set` toggles this entry. */
  kind: 'registry' | 'folder'
  /**
   * Registry Run-key path (kind `registry`) or Startup-folder path (kind
   * `folder`), always the *active* location (never the disabled sibling).
   */
  path: string
}

/** IPC channels for this tool (must be `tool:<id>:*`). */
export const STARTUP = {
  list: 'tool:startup:list',
  set: 'tool:startup:set'
} as const

/** Sibling registry subkey under each Run key used to park disabled values. */
export const STARTUP_DISABLED_KEY = 'WindowMonitorDisabled'

/** Sibling folder under each Startup folder used to park disabled shortcuts. */
export const STARTUP_DISABLED_FOLDER = 'disabled'
