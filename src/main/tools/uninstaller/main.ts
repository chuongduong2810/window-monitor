import { exec, spawn } from 'child_process'
import type { ToolContext } from '../../tools'
import { measureDir } from '../../scanners/fsutil'
import {
  UNINSTALLER,
  type InstalledApp,
  type LeftoverFile,
  type LeftoverScanResult,
  type UninstallRunResult
} from '@shared/tools/uninstaller'

/** Run a PowerShell script and resolve its stdout as text. */
function runPS(script: string): Promise<string> {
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

/** Quote a value as a single-quoted PowerShell string literal. */
function psQuote(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

/** Normalize a possibly-single-object-or-array JSON result into an array. */
function toArray<T>(value: T | T[] | null | undefined): T[] {
  if (value == null) return []
  return Array.isArray(value) ? value : [value]
}

/** Lowercase and strip non-alphanumeric characters for fuzzy name matching. */
function normalize(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/**
 * Enumerate installed Win32 applications from the registry Uninstall keys
 * (both hives, plus WOW6432Node for 32-bit apps on 64-bit Windows) and Store
 * apps via `Get-AppxPackage`. Entries without a `DisplayName`, or marked as
 * `SystemComponent`, are excluded so only user-facing programs are listed.
 */
async function listApps(): Promise<InstalledApp[]> {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$uninstallPaths = @(
  'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',
  'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
)
$win32 = foreach ($p in $uninstallPaths) {
  Get-ItemProperty -Path $p -ErrorAction SilentlyContinue |
    Where-Object { $_.DisplayName -and $_.SystemComponent -ne 1 } |
    ForEach-Object {
      [PSCustomObject]@{
        id = $_.PSPath
        name = $_.DisplayName
        publisher = $_.Publisher
        version = $_.DisplayVersion
        size = if ($_.EstimatedSize) { [int64]$_.EstimatedSize * 1024 } else { 0 }
        location = $_.InstallLocation
        uninstallString = $_.UninstallString
        uwp = $false
      }
    }
}
$uwp = Get-AppxPackage -ErrorAction SilentlyContinue | ForEach-Object {
  [PSCustomObject]@{
    id = $_.PackageFullName
    name = $_.Name
    publisher = $_.Publisher
    version = $_.Version
    size = 0
    location = $_.InstallLocation
    uninstallString = $null
    uwp = $true
    packageFullName = $_.PackageFullName
  }
}
$all = @()
$all += $win32
$all += $uwp
ConvertTo-Json -InputObject $all -Compress -Depth 4
`
  const json = await runPS(script)
  const trimmed = json.trim()
  if (!trimmed) return []
  const apps = toArray<InstalledApp>(JSON.parse(trimmed))
  return apps.sort((a, b) => b.size - a.size)
}

/**
 * Launch an app's removal. Win32 entries run their vendor `uninstallString`
 * via `cmd /c start ""` (handles both a bare exe path and a quoted path with
 * trailing arguments, e.g. `"C:\...\uninstall.exe" /S` or `MsiExec.exe /X{GUID}`).
 * UWP packages are removed elevated with `Remove-AppxPackage`.
 */
function runUninstall(ctx: ToolContext, app: InstalledApp): Promise<UninstallRunResult> {
  if (app.uwp) {
    if (!app.packageFullName) return Promise.resolve({ ok: false, error: 'Missing package identity.' })
    return ctx.elevate(`Remove-AppxPackage -Package ${psQuote(app.packageFullName)}`)
  }
  if (!app.uninstallString) {
    return Promise.resolve({ ok: false, error: 'No uninstall command found for this app.' })
  }
  return new Promise((resolve) => {
    exec(`cmd.exe /c start "" ${app.uninstallString}`, { windowsHide: true }, (err) => {
      resolve(err ? { ok: false, error: err.message } : { ok: true })
    })
  })
}

/**
 * Search for residual files and registry keys left behind by an app, by
 * fuzzy-matching its name/publisher against top-level folder names under the
 * common install/data roots and top-level registry subkeys under
 * `HKLM/HKCU\Software` (and `WOW6432Node`).
 */
async function findLeftovers(app: InstalledApp): Promise<LeftoverScanResult> {
  const script = `
$ErrorActionPreference = 'SilentlyContinue'
$roots = @($env:ProgramFiles, \${env:ProgramFiles(x86)}, $env:ProgramData, $env:LOCALAPPDATA, $env:APPDATA) |
  Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -Unique
$dirs = foreach ($r in $roots) {
  Get-ChildItem -LiteralPath $r -Directory -ErrorAction SilentlyContinue |
    ForEach-Object { [PSCustomObject]@{ name = $_.Name; path = $_.FullName } }
}
$regRoots = @('HKLM:\\Software', 'HKLM:\\Software\\WOW6432Node', 'HKCU:\\Software')
$keys = foreach ($r in $regRoots) {
  Get-ChildItem -Path $r -ErrorAction SilentlyContinue |
    ForEach-Object { [PSCustomObject]@{ name = $_.PSChildName; path = $_.PSPath } }
}
[PSCustomObject]@{ dirs = @($dirs); keys = @($keys) } | ConvertTo-Json -Compress -Depth 4
`
  const json = await runPS(script)
  const trimmed = json.trim()
  const parsed = trimmed ? JSON.parse(trimmed) : { dirs: [], keys: [] }
  const dirs = toArray<{ name: string; path: string }>(parsed.dirs)
  const keys = toArray<{ name: string; path: string }>(parsed.keys)

  const nameNorm = normalize(app.name)
  const pubNorm = normalize(app.publisher ?? '')
  const matches = (candidate: string): boolean => {
    const n = normalize(candidate)
    if (n.length < 3) return false
    if (nameNorm.length >= 3 && (n.includes(nameNorm) || nameNorm.includes(n))) return true
    if (pubNorm.length >= 3 && n.includes(pubNorm)) return true
    return false
  }

  const matchedDirs = dirs.filter((d) => matches(d.name))
  const matchedKeys = keys.filter((k) => matches(k.name))

  const files: LeftoverFile[] = []
  for (const d of matchedDirs) {
    try {
      const { size } = await measureDir(d.path)
      files.push({ path: d.path, size })
    } catch {
      // ignore unreadable/removed directory
    }
  }

  return { files, registryKeys: matchedKeys.map((k) => k.path) }
}

/**
 * Remove a confirmed set of registry keys elevated, in a single UAC prompt.
 * Each key is exported to a `.reg` backup under the user's temp folder before
 * removal, so it can be manually restored if something was removed by mistake.
 */
function removeRegistryKeys(ctx: ToolContext, keyPaths: string[]): Promise<UninstallRunResult> {
  if (!keyPaths.length) return Promise.resolve({ ok: true })
  const pathList = keyPaths.map((p) => psQuote(p)).join(', ')
  const script = `
$paths = @(${pathList})
$backupDir = Join-Path $env:TEMP 'window-monitor-uninstaller-backups'
New-Item -ItemType Directory -Path $backupDir -Force -ErrorAction SilentlyContinue | Out-Null
$errors = @()
foreach ($p in $paths) {
  try {
    $regPath = $p -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::', '' -replace '^HKEY_LOCAL_MACHINE', 'HKLM' -replace '^HKEY_CURRENT_USER', 'HKCU'
    $safeName = ($regPath -replace '[\\\\:]', '_')
    $backupFile = Join-Path $backupDir ($safeName + '.reg')
    & reg.exe export $regPath $backupFile /y *> $null
    Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction Stop
  } catch {
    $errors += ('{0}: {1}' -f $p, $_.Exception.Message)
  }
}
if ($errors.Count -gt 0) { Write-Error ($errors -join '; '); exit 1 }
`
  return ctx.elevate(script)
}

/** Register the Uninstaller main-process handlers. */
export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle(UNINSTALLER.list, async () => listApps())

  ctx.ipcMain.handle(UNINSTALLER.run, async (_e, app: InstalledApp) => runUninstall(ctx, app))

  ctx.ipcMain.handle(UNINSTALLER.leftovers, async (_e, app: InstalledApp) => findLeftovers(app))

  ctx.ipcMain.handle(UNINSTALLER.removeRegistryKeys, async (_e, keyPaths: string[]) =>
    removeRegistryKeys(ctx, keyPaths)
  )
}
