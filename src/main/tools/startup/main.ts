import { spawn } from 'child_process'
import { promises as fs } from 'fs'
import { join } from 'path'
import type { ToolContext } from '../../tools'
import {
  STARTUP,
  STARTUP_DISABLED_KEY,
  STARTUP_DISABLED_FOLDER,
  type StartupEntry
} from '@shared/tools/startup'

/** A registry Run key that is scanned for startup entries. */
interface RegHive {
  /** Full PowerShell provider path, e.g. `HKCU:\Software\...\Run`. */
  path: string
  /** Human-readable source label shown in the UI. */
  location: string
  scope: 'user' | 'machine'
}

/** The three Run keys Windows honors at logon. */
const REG_HIVES: RegHive[] = [
  {
    path: 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Run',
    location: 'Registry (HKCU)',
    scope: 'user'
  },
  {
    path: 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Run',
    location: 'Registry (HKLM)',
    scope: 'machine'
  },
  {
    path: 'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Run',
    location: 'Registry (HKLM 32-bit)',
    scope: 'machine'
  }
]

/** A Startup folder that is scanned for shortcut/executable entries. */
interface FolderLoc {
  path: string
  location: string
  scope: 'user' | 'machine'
}

/** Resolve the user and common Startup folder paths from the environment. */
function folderLocations(): FolderLoc[] {
  const appData = process.env.APPDATA || join(process.env.USERPROFILE || '', 'AppData', 'Roaming')
  const programData = process.env.ProgramData || 'C:\\ProgramData'
  return [
    {
      path: join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
      location: 'Startup Folder (User)',
      scope: 'user'
    },
    {
      path: join(programData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
      location: 'Startup Folder (Common)',
      scope: 'machine'
    }
  ]
}

/** Run a PowerShell snippet unelevated and resolve its trimmed stdout. */
function runPS(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true
    })
    let out = ''
    let err = ''
    ps.stdout.on('data', (d) => (out += d.toString()))
    ps.stderr.on('data', (d) => (err += d.toString()))
    ps.on('close', (code) =>
      code === 0 ? resolve(out.trim()) : reject(new Error(err || `exit ${code}`))
    )
    ps.on('error', reject)
  })
}

/** Run a PowerShell snippet unelevated for its side effect, returning `{ok,error?}`. */
function runPSExec(script: string): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      windowsHide: true
    })
    let err = ''
    ps.stderr.on('data', (d) => (err += d.toString()))
    ps.on('close', (code) =>
      resolve(code === 0 ? { ok: true } : { ok: false, error: err.trim() || `exit ${code}` })
    )
    ps.on('error', (e) => resolve({ ok: false, error: e.message }))
  })
}

/** Quote a value as a literal single-quoted PowerShell string. */
function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** Build a stable id for an entry from its active path + name. */
function makeId(path: string, name: string): string {
  return Buffer.from(`${path}::${name}`).toString('base64')
}

/**
 * List the active and disabled values of a single Run key. Disabled values
 * live in the sibling `WindowMonitorDisabled` subkey so toggling is reversible
 * without losing the original command.
 */
async function listRegistryHive(hive: RegHive): Promise<StartupEntry[]> {
  const disabledPath = `${hive.path}\\${STARTUP_DISABLED_KEY}`
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
function Get-RunValues($p) {
  $props = Get-ItemProperty -Path $p -ErrorAction SilentlyContinue
  if (-not $props) { return @() }
  , @($props.PSObject.Properties | Where-Object { $_.Name -notlike 'PS*' } |
    ForEach-Object { [PSCustomObject]@{ Name = $_.Name; Value = [string]$_.Value } })
}
$active = Get-RunValues ${psQuote(hive.path)}
$disabled = Get-RunValues ${psQuote(disabledPath)}
[PSCustomObject]@{ Active = $active; Disabled = $disabled } | ConvertTo-Json -Compress -Depth 4
`
  try {
    const out = await runPS(script)
    if (!out) return []
    const parsed = JSON.parse(out) as { Active?: unknown; Disabled?: unknown }
    const toEntries = (rows: unknown, enabled: boolean): StartupEntry[] => {
      const arr = Array.isArray(rows) ? rows : rows ? [rows] : []
      return (arr as Array<{ Name?: unknown; Value?: unknown }>).map((r) => {
        const name = String(r.Name ?? '')
        return {
          id: makeId(hive.path, name),
          name,
          command: String(r.Value ?? ''),
          location: hive.location,
          scope: hive.scope,
          enabled,
          kind: 'registry',
          path: hive.path
        }
      })
    }
    return [...toEntries(parsed.Active, true), ...toEntries(parsed.Disabled, false)]
  } catch {
    return []
  }
}

/** List file names directly inside `dir` (non-recursive), or `[]` if it doesn't exist. */
async function listFiles(dir: string): Promise<string[]> {
  try {
    const entries = await fs.readdir(dir, { withFileTypes: true })
    return entries.filter((e) => e.isFile()).map((e) => e.name)
  } catch {
    return []
  }
}

/**
 * List the active and disabled entries of a single Startup folder. Disabled
 * entries live in a sibling `disabled` subfolder so toggling is a plain file
 * move, reversible in either direction.
 */
async function listFolder(loc: FolderLoc): Promise<StartupEntry[]> {
  const disabledDir = join(loc.path, STARTUP_DISABLED_FOLDER)
  const [activeFiles, disabledFiles] = await Promise.all([
    listFiles(loc.path),
    listFiles(disabledDir)
  ])
  const toEntry = (fileName: string, enabled: boolean): StartupEntry => ({
    id: makeId(loc.path, fileName),
    name: fileName,
    command: join(enabled ? loc.path : disabledDir, fileName),
    location: loc.location,
    scope: loc.scope,
    enabled,
    kind: 'folder',
    path: loc.path
  })
  return [
    ...activeFiles.map((f) => toEntry(f, true)),
    ...disabledFiles.map((f) => toEntry(f, false))
  ]
}

/**
 * Toggle a registry Run-key entry by moving its value between the active Run
 * key and the sibling `WindowMonitorDisabled` key. Machine-wide (HKLM)
 * entries run elevated, prompting for UAC once.
 */
function setRegistryEntry(
  ctx: ToolContext,
  entry: StartupEntry,
  enabled: boolean
): Promise<{ ok: boolean; error?: string }> {
  const disabledPath = `${entry.path}\\${STARTUP_DISABLED_KEY}`
  const script = enabled
    ? `
$ErrorActionPreference = 'Stop'
New-ItemProperty -Path ${psQuote(entry.path)} -Name ${psQuote(entry.name)} -Value ${psQuote(entry.command)} -PropertyType String -Force | Out-Null
Remove-ItemProperty -Path ${psQuote(disabledPath)} -Name ${psQuote(entry.name)} -Force -ErrorAction SilentlyContinue
`
    : `
$ErrorActionPreference = 'Stop'
if (-not (Test-Path ${psQuote(disabledPath)})) { New-Item -Path ${psQuote(disabledPath)} -Force | Out-Null }
New-ItemProperty -Path ${psQuote(disabledPath)} -Name ${psQuote(entry.name)} -Value ${psQuote(entry.command)} -PropertyType String -Force | Out-Null
Remove-ItemProperty -Path ${psQuote(entry.path)} -Name ${psQuote(entry.name)} -Force -ErrorAction SilentlyContinue
`
  return entry.scope === 'machine' ? ctx.elevate(script) : runPSExec(script)
}

/**
 * Toggle a Startup-folder entry by moving the file between the active folder
 * and its sibling `disabled` subfolder. The user Startup folder is writable
 * without elevation; the common (ProgramData) folder elevates.
 */
async function setFolderEntry(
  ctx: ToolContext,
  entry: StartupEntry,
  enabled: boolean
): Promise<{ ok: boolean; error?: string }> {
  const disabledDir = join(entry.path, STARTUP_DISABLED_FOLDER)
  const from = enabled ? join(disabledDir, entry.name) : join(entry.path, entry.name)
  const to = enabled ? join(entry.path, entry.name) : join(disabledDir, entry.name)

  if (entry.scope === 'user') {
    try {
      if (!enabled) await fs.mkdir(disabledDir, { recursive: true })
      await fs.rename(from, to)
      return { ok: true }
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) }
    }
  }

  const script = enabled
    ? `
$ErrorActionPreference = 'Stop'
Move-Item -Path ${psQuote(from)} -Destination ${psQuote(to)} -Force
`
    : `
$ErrorActionPreference = 'Stop'
if (-not (Test-Path ${psQuote(disabledDir)})) { New-Item -Path ${psQuote(disabledDir)} -ItemType Directory -Force | Out-Null }
Move-Item -Path ${psQuote(from)} -Destination ${psQuote(to)} -Force
`
  return ctx.elevate(script)
}

/** Register the Startup-manager main-process handlers. */
export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle(STARTUP.list, async () => {
    const [regResults, folderResults] = await Promise.all([
      Promise.all(REG_HIVES.map(listRegistryHive)),
      Promise.all(folderLocations().map(listFolder))
    ])
    return [...regResults.flat(), ...folderResults.flat()]
  })

  ctx.ipcMain.handle(
    STARTUP.set,
    async (_e, entry: StartupEntry, enabled: boolean): Promise<{ ok: boolean; error?: string }> => {
      return entry.kind === 'registry'
        ? setRegistryEntry(ctx, entry, enabled)
        : setFolderEntry(ctx, entry, enabled)
    }
  )
}
