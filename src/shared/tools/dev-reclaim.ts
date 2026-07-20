/**
 * Shared contract for the Dev-artifact-reclaim tool. Per-tool types live under
 * `src/shared/tools/<id>.ts` (imported by both the tool's main module and its
 * view) so tools never touch the central `shared/types.ts`.
 */

/** A discovered build/dependency artifact directory. */
export interface DevArtifact {
  /** Absolute path to the artifact directory. */
  path: string
  /** Artifact kind, e.g. "node_modules", ".venv", "target". */
  type: string
  /** Owning project (the parent directory's name). */
  project: string
  /** Total size in bytes. */
  size: number
  /** Last-modified time (epoch ms). */
  modified: number
}

/** IPC channels for this tool (must be `tool:<id>:*`). */
export const DEV_RECLAIM = {
  scan: 'tool:dev-reclaim:scan',
  found: 'tool:dev-reclaim:found'
} as const

/** Directory names treated as reclaimable dev artifacts. */
export const ARTIFACT_DIRS = [
  'node_modules',
  '.venv',
  'venv',
  'target',
  'dist',
  'build',
  '__pycache__',
  '.gradle',
  '.next',
  '.turbo'
]
