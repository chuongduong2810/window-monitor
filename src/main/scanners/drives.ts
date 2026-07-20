import { spawn } from 'child_process'
import type { DriveInfo } from '@shared/types'

/**
 * Run a PowerShell snippet and resolve its stdout as text.
 * Used for the handful of things Node's `fs` can't answer (drive capacity).
 */
function powershell(script: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const ps = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true }
    )
    let out = ''
    let err = ''
    ps.stdout.on('data', (d) => (out += d.toString()))
    ps.stderr.on('data', (d) => (err += d.toString()))
    ps.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(err || `exit ${code}`))))
    ps.on('error', reject)
  })
}

/**
 * Enumerate fixed and removable logical drives with capacity/free space.
 *
 * Uses `Win32_LogicalDisk` (DriveType 2 = removable, 3 = local fixed) so both
 * the system drive and attached USB drives appear. Network drives are excluded
 * because cleanup actions don't apply to them.
 *
 * @returns One {@link DriveInfo} per drive, sorted by drive letter. Returns an
 *          empty array if WMI/PowerShell is unavailable.
 */
export async function getDrives(): Promise<DriveInfo[]> {
  try {
    const json = await powershell(
      "Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=2 OR DriveType=3' | " +
        'Select-Object DeviceID, VolumeName, Size, FreeSpace, FileSystem | ConvertTo-Json -Compress'
    )
    const trimmed = json.trim()
    if (!trimmed) return []
    const parsed = JSON.parse(trimmed)
    const rows = Array.isArray(parsed) ? parsed : [parsed]
    return rows
      .map((r): DriveInfo => {
        const total = Number(r.Size) || 0
        const free = Number(r.FreeSpace) || 0
        return {
          letter: r.DeviceID ?? '',
          label: r.VolumeName || 'Local Disk',
          total,
          free,
          used: Math.max(0, total - free),
          fileSystem: r.FileSystem || ''
        }
      })
      .filter((d) => d.total > 0)
      .sort((a, b) => a.letter.localeCompare(b.letter))
  } catch {
    return []
  }
}
