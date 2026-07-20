import { spawn } from 'child_process'
import { promises as fsp } from 'fs'
import { tmpdir } from 'os'
import { basename, join } from 'path'
import { app } from 'electron'
import type { ToolContext } from '../../tools'
import {
  CONTEXT_MENU,
  MANAGED_DISABLED_SUBKEY,
  CONTEXT_MENU_TARGET_ORDER,
  type ContextMenuEntry,
  type ContextMenuSetResult,
  type ContextMenuTarget,
  type ContextMenuType
} from '@shared/tools/context-menu'

/** One raw row as emitted by the enumeration PowerShell script (see {@link listScript}). */
interface RawEntry {
  keyPath: string
  name: string
  default: string | string[] | null
  command?: string | string[] | null
  source?: string | string[] | null
  target: ContextMenuTarget
  type: ContextMenuType
  enabled: boolean
}

/**
 * Run a PowerShell snippet unprivileged and resolve its stdout as text.
 * Reads (enumerating the registry, exporting a `.reg` backup) never need
 * elevation — only the mutations in `set()` go through `ctx.elevate`.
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

/**
 * Enumeration script for every context-menu root this tool cares about.
 *
 * Registry keys are addressed via the `Registry::` provider prefix (not a
 * mounted `HKCR:` drive) so it works identically whether or not a previous
 * session mounted one. Every path lookup uses `-LiteralPath` (never `-Path`)
 * because several roots — `*\shell`, `*\shellex\ContextMenuHandlers` — contain
 * a literal key named `*`, which PowerShell's `-Path` wildcard matching would
 * otherwise expand into every sibling ProgID under HKEY_CLASSES_ROOT.
 */
const LIST_SCRIPT = `
$ErrorActionPreference = 'Continue'
$shellRoots = @(
  @{ Path = 'Registry::HKEY_CLASSES_ROOT\\*\\shell'; Target = 'Files' },
  @{ Path = 'Registry::HKEY_CLASSES_ROOT\\Directory\\shell'; Target = 'Folders' },
  @{ Path = 'Registry::HKEY_CLASSES_ROOT\\Directory\\Background\\shell'; Target = 'Desktop background' },
  @{ Path = 'Registry::HKEY_CLASSES_ROOT\\Drive\\shell'; Target = 'Drives' }
)
$shellexRoots = @(
  @{ Path = 'Registry::HKEY_CLASSES_ROOT\\*\\shellex\\ContextMenuHandlers'; Target = 'Files' },
  @{ Path = 'Registry::HKEY_CLASSES_ROOT\\Directory\\shellex\\ContextMenuHandlers'; Target = 'Folders' }
)

function Resolve-Clsid($clsid) {
  if (-not $clsid) { return $null }
  try {
    $p = "Registry::HKEY_CLASSES_ROOT\\CLSID\\$clsid"
    if (-not (Test-Path -LiteralPath $p)) { return $null }
    $n = (Get-ItemProperty -LiteralPath $p -ErrorAction SilentlyContinue).'(default)'
    if ($n) { return [string]$n }
    $ipp = Join-Path $p 'InprocServer32'
    if (Test-Path -LiteralPath $ipp) {
      $ip = (Get-ItemProperty -LiteralPath $ipp -ErrorAction SilentlyContinue).'(default)'
      if ($ip) { return (Split-Path ([string]$ip) -Leaf) }
    }
  } catch {}
  return $null
}

$results = New-Object System.Collections.Generic.List[object]

foreach ($root in $shellRoots) {
  if (-not (Test-Path -LiteralPath $root.Path)) { continue }
  Get-ChildItem -LiteralPath $root.Path -ErrorAction SilentlyContinue | ForEach-Object {
    $key = $_
    $props = Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue
    $legacyDisable = ($null -ne $props) -and ($props.PSObject.Properties.Name -contains 'LegacyDisable')
    $cmdPath = Join-Path $key.PSPath 'command'
    $cmd = $null
    if (Test-Path -LiteralPath $cmdPath) {
      $cmd = (Get-ItemProperty -LiteralPath $cmdPath -ErrorAction SilentlyContinue).'(default)'
    }
    $results.Add([PSCustomObject]@{
      keyPath = ($key.PSPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::','')
      name = $key.PSChildName
      default = $props.'(default)'
      command = $cmd
      target = $root.Target
      type = 'shell'
      enabled = (-not $legacyDisable)
    }) | Out-Null
  }
}

foreach ($root in $shellexRoots) {
  if (-not (Test-Path -LiteralPath $root.Path)) { continue }
  Get-ChildItem -LiteralPath $root.Path -ErrorAction SilentlyContinue | ForEach-Object {
    $key = $_
    if ($key.PSChildName -eq 'WindowMonitorDisabled') { return }
    $default = (Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue).'(default)'
    $results.Add([PSCustomObject]@{
      keyPath = ($key.PSPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::','')
      name = $key.PSChildName
      default = $default
      target = $root.Target
      type = 'shellex'
      enabled = $true
      source = (Resolve-Clsid $default)
    }) | Out-Null
  }
  $managedPath = Join-Path $root.Path 'WindowMonitorDisabled'
  if (Test-Path -LiteralPath $managedPath) {
    Get-ChildItem -LiteralPath $managedPath -ErrorAction SilentlyContinue | ForEach-Object {
      $key = $_
      $default = (Get-ItemProperty -LiteralPath $key.PSPath -ErrorAction SilentlyContinue).'(default)'
      $results.Add([PSCustomObject]@{
        keyPath = ($key.PSPath -replace '^Microsoft\\.PowerShell\\.Core\\\\Registry::','')
        name = $key.PSChildName
        default = $default
        target = $root.Target
        type = 'shellex'
        enabled = $false
        source = (Resolve-Clsid $default)
      }) | Out-Null
    }
  }
}

$results | ConvertTo-Json -Compress -Depth 6
`

/** Normalize a PowerShell property that may come back as a scalar, array, or null. */
function scalar(v: string | string[] | null | undefined): string {
  if (v == null) return ''
  if (Array.isArray(v)) return v.length ? String(v[0]) : ''
  return String(v)
}

/** Best-effort app name from a verb's `command` default value (quoted or bare exe path). */
function sourceFromCommand(command: string): string {
  const match = command.match(/^"([^"]+)"|^(\S+)/)
  const exePath = match ? match[1] ?? match[2] ?? '' : ''
  if (!exePath) return ''
  return basename(exePath).replace(/\.exe$/i, '')
}

/** Human label: the key's default value, unless it's empty or an unresolved MUI reference (`@...`). */
function labelFor(raw: RawEntry): string {
  const def = scalar(raw.default).trim()
  if (def && !def.startsWith('@')) return def
  return raw.name
}

function toEntry(raw: RawEntry): ContextMenuEntry {
  const source =
    raw.type === 'shell' ? sourceFromCommand(scalar(raw.command)) : scalar(raw.source) || scalar(raw.default)
  return {
    id: raw.keyPath,
    label: labelFor(raw),
    source,
    keyPath: raw.keyPath,
    target: raw.target,
    type: raw.type,
    enabled: raw.enabled
  }
}

async function listEntries(): Promise<ContextMenuEntry[]> {
  const json = (await powershell(LIST_SCRIPT)).trim()
  if (!json) return []
  const parsed = JSON.parse(json) as RawEntry | RawEntry[]
  const rows = Array.isArray(parsed) ? parsed : [parsed]
  const order = CONTEXT_MENU_TARGET_ORDER
  return rows
    .map(toEntry)
    .sort(
      (a, b) => order.indexOf(a.target) - order.indexOf(b.target) || a.label.localeCompare(b.label)
    )
}

/* ------------------------------------------------------------------ backup */

/** Canonical registry roots this tool can mutate — backed up before the first edit. */
const BACKUP_ROOTS = [
  'HKEY_CLASSES_ROOT\\*\\shell',
  'HKEY_CLASSES_ROOT\\*\\shellex\\ContextMenuHandlers',
  'HKEY_CLASSES_ROOT\\Directory\\shell',
  'HKEY_CLASSES_ROOT\\Directory\\shellex\\ContextMenuHandlers',
  'HKEY_CLASSES_ROOT\\Directory\\Background\\shell',
  'HKEY_CLASSES_ROOT\\Drive\\shell'
]

/** Run `reg.exe` with plain argv (no shell involved, so no quoting concerns). */
function runReg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('reg', args, { windowsHide: true })
    let err = ''
    child.stderr.on('data', (d) => (err += d.toString()))
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim() || `reg exited ${code}`))))
    child.on('error', reject)
  })
}

/**
 * Export every context-menu root this tool can touch into one combined
 * `.reg` file under the app's userData directory, so the original state can
 * always be restored by double-clicking it. Roots absent on this machine are
 * skipped rather than failing the whole backup.
 *
 * @param userDataDir Electron's `app.getPath('userData')`.
 * @returns Absolute path to the written `.reg` backup.
 */
async function exportBackup(userDataDir: string): Promise<string> {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupPath = join(userDataDir, `context-menu-backup-${stamp}.reg`)
  const bodies: string[] = []

  for (let i = 0; i < BACKUP_ROOTS.length; i++) {
    const root = BACKUP_ROOTS[i]
    const tmpFile = join(tmpdir(), `wm-context-menu-backup-${i}-${Date.now()}.reg`)
    try {
      await runReg(['export', root, tmpFile, '/y'])
      const buf = await fsp.readFile(tmpFile)
      const text = buf
        .toString('utf16le')
        .replace(/^﻿/, '')
        .replace(/^Windows Registry Editor Version 5\.00\r?\n\r?\n/, '')
        .trim()
      if (text) bodies.push(`; --- ${root} ---\r\n${text}`)
    } catch {
      // Root doesn't exist on this machine (or export failed) — skip it.
    } finally {
      await fsp.unlink(tmpFile).catch(() => {})
    }
  }

  const content = `﻿Windows Registry Editor Version 5.00\r\n\r\n${bodies.join('\r\n\r\n')}\r\n`
  await fsp.writeFile(backupPath, content, 'utf16le')
  return backupPath
}

/** True once a backup has been exported this app session (only the first edit needs one). */
let backupDone = false

/* ------------------------------------------------------------------ toggle */

/** Escape a value for embedding in a single-quoted PowerShell string literal. */
function psEscape(s: string): string {
  return s.replace(/'/g, "''")
}

/**
 * Build the elevated PowerShell snippet that flips one entry on/off.
 *
 * `shell` verbs toggle the Explorer-honored `LegacyDisable` value in place
 * (reversible: it's just a value add/remove). `shellex` handlers are moved —
 * never deleted — between the live `ContextMenuHandlers` key and a managed
 * `WindowMonitorDisabled` sibling subkey that preserves the original CLSID
 * value, so re-enabling restores the exact original entry.
 */
function buildToggleScript(entry: ContextMenuEntry, enabled: boolean): string {
  if (entry.type === 'shell') {
    const key = psEscape(`Registry::${entry.keyPath}`)
    return enabled
      ? `Remove-ItemProperty -LiteralPath '${key}' -Name 'LegacyDisable' -ErrorAction SilentlyContinue`
      : `New-ItemProperty -Path '${key}' -Name 'LegacyDisable' -PropertyType String -Value '' -Force | Out-Null`
  }

  // shellex: recover the handler's live parent + name from wherever it lives now
  // (directly under the root when enabled, or under the managed subkey when not).
  const segments = entry.keyPath.split('\\')
  const name = segments[segments.length - 1]
  const parentSegments =
    segments[segments.length - 2] === MANAGED_DISABLED_SUBKEY ? segments.slice(0, -2) : segments.slice(0, -1)
  const parent = parentSegments.join('\\')
  const managed = `${parent}\\${MANAGED_DISABLED_SUBKEY}`

  const liveKey = psEscape(`Registry::${parent}\\${name}`)
  const managedRoot = psEscape(`Registry::${managed}`)
  const managedKey = psEscape(`Registry::${managed}\\${name}`)

  if (enabled) {
    // Move the value back from the managed subkey to a live handler key.
    return [
      `if (Test-Path -LiteralPath '${managedKey}') {`,
      `  $val = (Get-ItemProperty -LiteralPath '${managedKey}' -ErrorAction SilentlyContinue).'(default)'`,
      `  New-Item -Path '${liveKey}' -Force | Out-Null`,
      `  if ($val) { Set-Item -LiteralPath '${liveKey}' -Value $val }`,
      `  Remove-Item -LiteralPath '${managedKey}' -Recurse -Force`,
      `}`
    ].join('\n')
  }

  // Move the live handler's value into the managed sibling subkey.
  return [
    `if (Test-Path -LiteralPath '${liveKey}') {`,
    `  New-Item -Path '${managedRoot}' -Force | Out-Null`,
    `  $val = (Get-ItemProperty -LiteralPath '${liveKey}' -ErrorAction SilentlyContinue).'(default)'`,
    `  New-Item -Path '${managedKey}' -Force | Out-Null`,
    `  if ($val) { Set-Item -LiteralPath '${managedKey}' -Value $val }`,
    `  Remove-Item -LiteralPath '${liveKey}' -Recurse -Force`,
    `}`
  ].join('\n')
}

/** Register the Context-menu editor's main-process handlers. */
export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle(CONTEXT_MENU.list, async () => listEntries())

  ctx.ipcMain.handle(
    CONTEXT_MENU.set,
    async (_e, entry: ContextMenuEntry, enabled: boolean): Promise<ContextMenuSetResult> => {
      let backupPath: string | undefined
      if (!backupDone) {
        try {
          backupPath = await exportBackup(app.getPath('userData'))
          backupDone = true
        } catch (err) {
          return { ok: false, error: `Could not create the .reg backup: ${(err as Error).message}` }
        }
      }

      const script = buildToggleScript(entry, enabled)
      const result = await ctx.elevate(script)
      return result.ok ? { ok: true, backupPath } : { ok: false, error: result.error, backupPath }
    }
  )
}
