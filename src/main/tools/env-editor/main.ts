import { spawn } from 'child_process'
import type { ToolContext } from '../../tools'
import {
  ENV_EDITOR,
  type EnvEditorData,
  type EnvEditorResult,
  type EnvScope
} from '@shared/tools/env-editor'

/**
 * Run a PowerShell snippet unprivileged and resolve its stdout as text.
 * Mirrors the pattern used by the other scanners (see `scanners/drives.ts`);
 * reads never need elevation, only the `machine`-scope writes do.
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

/** Escape a value for embedding inside a single-quoted PowerShell string literal. */
function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** Reads both environment scopes and pre-splits/annotates each scope's `PATH`. */
const GET_SCRIPT = `
$ErrorActionPreference = 'Stop'

function ConvertTo-PathEntries {
  param([string]$raw)
  $entries = New-Object System.Collections.ArrayList
  if ($raw) {
    $parts = @($raw -split ';' | Where-Object { $_ -ne '' })
    $counts = @{}
    foreach ($p in $parts) {
      $key = $p.TrimEnd('\\').ToLowerInvariant()
      if ($counts.ContainsKey($key)) { $counts[$key] = $counts[$key] + 1 } else { $counts[$key] = 1 }
    }
    foreach ($p in $parts) {
      $key = $p.TrimEnd('\\').ToLowerInvariant()
      $exists = Test-Path -LiteralPath $p -PathType Container
      [void]$entries.Add([PSCustomObject]@{ value = $p; exists = [bool]$exists; dup = [bool]($counts[$key] -gt 1) })
    }
  }
  return ,$entries.ToArray()
}

$userVars = [Environment]::GetEnvironmentVariables('User')
$machineVars = [Environment]::GetEnvironmentVariables('Machine')
$userPathArr = ConvertTo-PathEntries $userVars['Path']
$machinePathArr = ConvertTo-PathEntries $machineVars['Path']

$result = [PSCustomObject]@{
  user = $userVars
  machine = $machineVars
  path = [PSCustomObject]@{
    user = @($userPathArr)
    machine = @($machinePathArr)
  }
}
$result | ConvertTo-Json -Depth 6 -Compress
`

/** Broadcasts `WM_SETTINGCHANGE` so other apps/Explorer pick up the edit without a reboot. */
const BROADCAST_SNIPPET = `
Add-Type -Namespace Win32EnvEditor -Name NativeMethods -MemberDefinition @"
[System.Runtime.InteropServices.DllImport("user32.dll", SetLastError = true, CharSet = System.Runtime.InteropServices.CharSet.Auto)]
public static extern IntPtr SendMessageTimeout(IntPtr hWnd, uint Msg, UIntPtr wParam, string lParam, uint fuFlags, uint uTimeout, out UIntPtr lpdwResult);
"@
$__envEditorResult = [UIntPtr]::Zero
[Win32EnvEditor.NativeMethods]::SendMessageTimeout([IntPtr]0xffff, 0x1a, [UIntPtr]::Zero, 'Environment', 2, 5000, [ref]$__envEditorResult) | Out-Null
`

/** Builds the `[Environment]::SetEnvironmentVariable(...)` + broadcast script for one write. */
function writeScript(name: string, value: string | null, scope: 'User' | 'Machine'): string {
  const valueLiteral = value === null ? '$null' : psQuote(value)
  return `
$ErrorActionPreference = 'Stop'
[Environment]::SetEnvironmentVariable(${psQuote(name)}, ${valueLiteral}, '${scope}')
${BROADCAST_SNIPPET}
`
}

/** Register the Env Editor main-process handlers. */
export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle(ENV_EDITOR.get, async (): Promise<EnvEditorData> => {
    const raw = (await powershell(GET_SCRIPT)).trim()
    const parsed = raw ? JSON.parse(raw) : {}
    return {
      user: parsed.user ?? {},
      machine: parsed.machine ?? {},
      path: {
        user: parsed.path?.user ?? [],
        machine: parsed.path?.machine ?? []
      }
    }
  })

  ctx.ipcMain.handle(
    ENV_EDITOR.set,
    async (_e, scope: EnvScope, name: string, value: string): Promise<EnvEditorResult> => {
      if (!name || !name.trim()) return { ok: false, error: 'Variable name is required.' }
      const psScope = scope === 'machine' ? 'Machine' : 'User'
      const script = writeScript(name, value, psScope)
      if (scope === 'machine') return ctx.elevate(script)
      try {
        await powershell(script)
        return { ok: true }
      } catch (e) {
        return { ok: false, error: (e as Error).message }
      }
    }
  )

  ctx.ipcMain.handle(
    ENV_EDITOR.delete,
    async (_e, scope: EnvScope, name: string): Promise<EnvEditorResult> => {
      if (!name || !name.trim()) return { ok: false, error: 'Variable name is required.' }
      const psScope = scope === 'machine' ? 'Machine' : 'User'
      const script = writeScript(name, null, psScope)
      if (scope === 'machine') return ctx.elevate(script)
      try {
        await powershell(script)
        return { ok: true }
      } catch (e) {
        return { ok: false, error: (e as Error).message }
      }
    }
  )
}
