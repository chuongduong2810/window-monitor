/**
 * Shared contract for the Services-manager tool. Per-tool types live under
 * `src/shared/tools/<id>.ts` (imported by both the tool's main module and its
 * view) so tools never touch the central `shared/types.ts`.
 */

/** A Windows service as reported by `Win32_Service`. */
export interface ServiceInfo {
  /** Short service name, e.g. "wuauserv". */
  name: string
  /** Human-readable display name. */
  displayName: string
  /** Current run state, e.g. "Running", "Stopped", "Paused". */
  state: string
  /** Startup type: "Automatic", "Manual", "Disabled" (or "Boot"/"System" for drivers). */
  startMode: string
  /** Service description, if any. */
  description: string
}

/** Mutating actions available on a service. All require elevation. */
export type ServiceAction = 'start' | 'stop' | 'restart'

/** Startup types settable via `Set-Service -StartupType`. */
export type ServiceStartupType = 'Automatic' | 'Manual' | 'Disabled'

/** Result of an elevated service mutation. */
export interface ServiceActionResult {
  ok: boolean
  error?: string
}

/** IPC channels for this tool (must be `tool:<id>:*`). */
export const SERVICES = {
  list: 'tool:services:list',
  action: 'tool:services:action',
  startup: 'tool:services:startup'
} as const

/**
 * Service (short) names considered critical to Windows operation or security.
 * Acting on these is still permitted — admins sometimes must — but the UI
 * shows a clear warning before doing so.
 */
export const CRITICAL_SERVICES = new Set<string>([
  'wuauserv', // Windows Update
  'WinDefend', // Windows Defender Antivirus Service
  'wscsvc', // Security Center
  'Dhcp', // DHCP Client
  'Dnscache', // DNS Client
  'RpcSs', // Remote Procedure Call (RPC)
  'LanmanServer', // Server (file/print sharing)
  'EventLog' // Windows Event Log
])
