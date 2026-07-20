/**
 * Shared contract for the Env Editor tool. Per-tool types live under
 * `src/shared/tools/<id>.ts` (imported by both the tool's main module and its
 * view) so tools never touch the central `shared/types.ts`.
 */

/** Environment variable scope: per-user (`HKCU`) or machine-wide (`HKLM`). */
export type EnvScope = 'user' | 'machine'

/** One `PATH` entry with its liveness/duplicate status. */
export interface EnvPathEntry {
  /** The raw path segment as stored in the registry. */
  value: string
  /** True if the directory currently exists on disk. */
  exists: boolean
  /** True if this value (case-insensitively, trailing slash ignored) appears more than once. */
  dup: boolean
}

/** Full snapshot returned by `tool:env-editor:get`. */
export interface EnvEditorData {
  /** User-scope environment variables, name -> value. */
  user: Record<string, string>
  /** Machine-scope environment variables, name -> value. */
  machine: Record<string, string>
  /** `PATH` for each scope, pre-split into ordered, annotated entries. */
  path: {
    user: EnvPathEntry[]
    machine: EnvPathEntry[]
  }
}

/** Result of a `set`/`delete` mutation. */
export interface EnvEditorResult {
  ok: boolean
  error?: string
}

/** IPC channels for this tool (must be `tool:<id>:*`). */
export const ENV_EDITOR = {
  get: 'tool:env-editor:get',
  set: 'tool:env-editor:set',
  delete: 'tool:env-editor:delete'
} as const
