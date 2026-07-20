import { promises as fs } from 'fs'
import { spawn } from 'child_process'
import type { DeleteMode, DeleteResult } from '@shared/types'
import { measureDir } from './scanners/fsutil'

/**
 * Send a batch of paths to the Windows Recycle Bin using PowerShell's
 * Microsoft.VisualBasic file APIs (recoverable delete). Paths are passed via
 * stdin as a here-string to avoid command-length and quoting limits.
 *
 * @returns The set of paths that failed, keyed by reason. An empty array means
 *          every path was recycled.
 */
function recycle(paths: string[]): Promise<{ path: string; reason: string }[]> {
  return new Promise((resolve) => {
    const script = `
Add-Type -AssemblyName Microsoft.VisualBasic
$failed = @()
$input | ForEach-Object {
  $p = $_.Trim()
  if ([string]::IsNullOrWhiteSpace($p)) { return }
  try {
    if (Test-Path -LiteralPath $p -PathType Container) {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
    } elseif (Test-Path -LiteralPath $p) {
      [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin')
    }
  } catch {
    $failed += ("{0}|{1}" -f $p, $_.Exception.Message)
  }
}
$failed -join "\`n"
`
    const ps = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true }
    )
    let out = ''
    ps.stdout.on('data', (d) => (out += d.toString()))
    ps.on('close', () => {
      const failed = out
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const [path, ...rest] = l.split('|')
          return { path, reason: rest.join('|') || 'Unknown error' }
        })
      resolve(failed)
    })
    ps.on('error', () => resolve(paths.map((p) => ({ path: p, reason: 'PowerShell unavailable' }))))
    ps.stdin.write(paths.join('\n'))
    ps.stdin.end()
  })
}

/**
 * Delete a list of paths and report exactly how much was reclaimed.
 *
 * Sizes are measured *before* removal so the reclaimed total is accurate. In
 * "permanent" mode files are removed with `fs.rm`; in "recycle" mode they are
 * sent to the Recycle Bin via PowerShell so the user can recover them.
 *
 * @param paths Absolute paths (files or directories) to remove.
 * @param mode Whether to permanently delete or recycle.
 * @param sizeHint Optional pre-computed size per path to skip re-measuring.
 * @returns A {@link DeleteResult} summarising reclaimed bytes and failures.
 */
export async function deletePaths(
  paths: string[],
  mode: DeleteMode,
  sizeHint?: Record<string, number>
): Promise<DeleteResult> {
  let reclaimed = 0
  let removed = 0
  const failed: { path: string; reason: string }[] = []

  // Pre-measure so reclaimed bytes are accurate even after removal.
  const sizes = new Map<string, number>()
  for (const p of paths) {
    if (sizeHint && sizeHint[p] != null) {
      sizes.set(p, sizeHint[p])
      continue
    }
    try {
      const stat = await fs.stat(p)
      sizes.set(p, stat.isDirectory() ? (await measureDir(p)).size : stat.size)
    } catch {
      sizes.set(p, 0)
    }
  }

  if (mode === 'recycle') {
    const failures = await recycle(paths)
    const failedSet = new Set(failures.map((f) => f.path))
    for (const p of paths) {
      if (failedSet.has(p)) continue
      reclaimed += sizes.get(p) ?? 0
      removed += 1
    }
    return { reclaimed, removed, failed: failures }
  }

  for (const p of paths) {
    try {
      await fs.rm(p, { recursive: true, force: true })
      reclaimed += sizes.get(p) ?? 0
      removed += 1
    } catch (err) {
      failed.push({ path: p, reason: err instanceof Error ? err.message : String(err) })
    }
  }
  return { reclaimed, removed, failed }
}

/**
 * Clear the contents of one or more directories without removing the
 * directories themselves (correct for temp/cache roots that must persist).
 * Delegates each child entry to {@link deletePaths}.
 */
export async function clearDirectories(
  dirs: string[],
  mode: DeleteMode
): Promise<DeleteResult> {
  const children: string[] = []
  for (const dir of dirs) {
    try {
      const entries = await fs.readdir(dir)
      for (const name of entries) children.push(`${dir}\\${name}`)
    } catch {
      // missing/unreadable dir — nothing to clear
    }
  }
  return deletePaths(children, mode)
}
