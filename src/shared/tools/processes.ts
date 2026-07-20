/**
 * Shared contract for the Processes & Ports tool. Per-tool types live under
 * `src/shared/tools/<id>.ts` (imported by both the tool's main module and its
 * view) so tools never touch the central `shared/types.ts`.
 */

/** A running process, as reported by `Get-Process`. */
export interface ProcessInfo {
  /** OS process id. */
  pid: number
  /** Executable/process name (without extension). */
  name: string
  /** Total CPU time consumed since the process started, in seconds. */
  cpu: number
  /** Working-set (RAM) usage in bytes. */
  ram: number
  /** Full path to the executable, if resolvable (may be empty for protected processes). */
  path: string
}

/** A listening TCP port, joined to its owning process. */
export interface PortInfo {
  /** Local port number the process is listening on. */
  port: number
  /** Local address bound (e.g. "0.0.0.0", "::"). */
  address: string
  /** Owning process id. */
  pid: number
  /** Owning process name, if resolvable. */
  name: string
}

/** Result of a kill attempt. */
export interface KillResult {
  ok: boolean
  error?: string
}

/** IPC channels for this tool (must be `tool:<id>:*`). */
export const PROCESSES = {
  list: 'tool:processes:list',
  ports: 'tool:processes:ports',
  kill: 'tool:processes:kill'
} as const
