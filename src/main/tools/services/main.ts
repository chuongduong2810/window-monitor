import { spawn } from 'child_process'
import type { ToolContext } from '../../tools'
import {
  SERVICES,
  type ServiceInfo,
  type ServiceAction,
  type ServiceStartupType
} from '@shared/tools/services'

/**
 * Run a PowerShell snippet **unprivileged** and resolve its stdout as text.
 * Used only for the read-only service listing; every mutation goes through
 * `ctx.elevate`.
 */
function powershell(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true
    })
    let out = ''
    let err = ''
    ps.stdout.on('data', (d) => (out += d.toString()))
    ps.stderr.on('data', (d) => (err += d.toString()))
    ps.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(err || `exit ${code}`))))
    ps.on('error', reject)
  })
}

/** Normalize `Win32_Service.StartMode` ("Auto") to the `Set-Service` vocabulary ("Automatic"). */
function normalizeStartMode(mode: string): string {
  return mode === 'Auto' ? 'Automatic' : mode || 'Unknown'
}

/**
 * Enumerate all Windows services via WMI/CIM (name, display name, run state,
 * startup type, description). Read-only — no elevation required.
 */
async function listServices(): Promise<ServiceInfo[]> {
  try {
    const json = await powershell(
      'Get-CimInstance Win32_Service | ' +
        'Select-Object Name, DisplayName, State, StartMode, Description | ' +
        'ConvertTo-Json -Compress'
    )
    const trimmed = json.trim()
    if (!trimmed) return []
    const parsed = JSON.parse(trimmed)
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    return rows
      .map(
        (r): ServiceInfo => ({
          name: r.Name ?? '',
          displayName: r.DisplayName || r.Name || '',
          state: r.State || 'Unknown',
          startMode: normalizeStartMode(r.StartMode),
          description: r.Description || ''
        })
      )
      .filter((s) => s.name)
      .sort((a, b) => a.displayName.localeCompare(b.displayName))
  } catch {
    return []
  }
}

/** Escape a value for safe interpolation into a single-quoted PowerShell string literal. */
function psQuote(value: string): string {
  return value.replace(/'/g, "''")
}

const ACTION_COMMANDS: Record<ServiceAction, (name: string) => string> = {
  start: (name) => `Start-Service -Name '${psQuote(name)}'`,
  stop: (name) => `Stop-Service -Name '${psQuote(name)}' -Force`,
  restart: (name) => `Restart-Service -Name '${psQuote(name)}' -Force`
}

const STARTUP_TYPES = new Set<ServiceStartupType>(['Automatic', 'Manual', 'Disabled'])

/** Register the Services-manager main-process handlers. */
export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle(SERVICES.list, async () => listServices())

  ctx.ipcMain.handle(SERVICES.action, async (_e, name: string, action: ServiceAction) => {
    const build = ACTION_COMMANDS[action]
    if (!name || !build) return { ok: false, error: 'Invalid service action.' }
    return ctx.elevate(build(name))
  })

  ctx.ipcMain.handle(SERVICES.startup, async (_e, name: string, type: ServiceStartupType) => {
    if (!name || !STARTUP_TYPES.has(type)) return { ok: false, error: 'Invalid startup type.' }
    return ctx.elevate(`Set-Service -Name '${psQuote(name)}' -StartupType ${type}`)
  })
}
