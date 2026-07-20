import { spawn } from 'child_process'
import type { ToolContext } from '../../tools'
import { PROCESSES, type ProcessInfo, type PortInfo, type KillResult } from '@shared/tools/processes'

/**
 * Run a PowerShell script unprivileged and resolve with its trimmed stdout.
 * Rejects if the process exits non-zero or fails to spawn.
 *
 * @param script The PowerShell command/script to execute.
 */
function runPowerShell(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true
    })
    let out = ''
    let err = ''
    ps.stdout.on('data', (d) => (out += d.toString()))
    ps.stderr.on('data', (d) => (err += d.toString()))
    ps.on('close', (code) => {
      if (code === 0) resolve(out.trim())
      else reject(new Error(err.trim() || `powershell exited with code ${code}`))
    })
    ps.on('error', (e) => reject(e))
  })
}

/**
 * Run a PowerShell script that emits `ConvertTo-Json` output and parse it.
 * PowerShell collapses a single-item result to a bare object (not a 1-element
 * array), so this always normalizes the result to an array.
 */
async function runPowerShellJson<T>(script: string): Promise<T[]> {
  const out = await runPowerShell(script)
  if (!out) return []
  const parsed = JSON.parse(out)
  return Array.isArray(parsed) ? parsed : [parsed]
}

/** Attempt to stop a process unprivileged; resolves `{ok:false}` on failure (never rejects). */
async function tryStop(pid: number): Promise<KillResult> {
  try {
    await runPowerShell(`Stop-Process -Id ${pid} -Force -ErrorAction Stop`)
    return { ok: true }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** Register the Processes & Ports main-process handlers. */
export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle(PROCESSES.list, async () => {
    interface RawProcess {
      Id: number
      ProcessName: string
      CPU: number | null
      ram: number | null
      path: string | null
    }
    const raw = await runPowerShellJson<RawProcess>(
      "Get-Process | Select-Object Id,ProcessName,CPU,@{n='ram';e={$_.WorkingSet64}}," +
        "@{n='path';e={try { $_.Path } catch { $null }}} | ConvertTo-Json -Depth 3"
    )
    const list: ProcessInfo[] = raw.map((p) => ({
      pid: p.Id,
      name: p.ProcessName,
      cpu: p.CPU ?? 0,
      ram: p.ram ?? 0,
      path: p.path ?? ''
    }))
    return list
  })

  ctx.ipcMain.handle(PROCESSES.ports, async () => {
    interface RawPort {
      port: number
      address: string
      pid: number
      name: string
    }
    const raw = await runPowerShellJson<RawPort>(
      "$conns = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | " +
        'Select-Object LocalAddress,LocalPort,OwningProcess; ' +
        '$result = foreach ($c in $conns) { ' +
        "$procName = try { (Get-Process -Id $c.OwningProcess -ErrorAction Stop).ProcessName } catch { 'Unknown' }; " +
        "[PSCustomObject]@{ port = $c.LocalPort; address = $c.LocalAddress; pid = $c.OwningProcess; name = $procName } " +
        '}; $result | Sort-Object port | ConvertTo-Json -Depth 3'
    )
    const list: PortInfo[] = raw.map((p) => ({
      port: p.port,
      address: p.address,
      pid: p.pid,
      name: p.name
    }))
    return list
  })

  ctx.ipcMain.handle(PROCESSES.kill, async (_e, pid: number) => {
    const first = await tryStop(pid)
    if (first.ok) return first
    return ctx.elevate(`Stop-Process -Id ${pid} -Force`)
  })
}
