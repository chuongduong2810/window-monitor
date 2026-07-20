import { homedir, tmpdir } from 'os'
import { join } from 'path'
import type { CleanupCategory, CleanupLocation } from '@shared/types'
import { measureDir, pathExists } from './fsutil'

/**
 * Build a {@link CleanupLocation} for a path by measuring its contents.
 * Non-existent paths are returned with `exists: false` and zero size so the UI
 * can still show what was checked.
 */
async function locationFor(path: string): Promise<CleanupLocation> {
  if (!(await pathExists(path))) {
    return { path, size: 0, fileCount: 0, exists: false }
  }
  const { size, fileCount } = await measureDir(path)
  return { path, size, fileCount, exists: true }
}

/**
 * Scan Windows temporary-file locations: the per-user `%TEMP%` folder, the
 * system-wide `C:\Windows\Temp`, and the Windows Update download cache.
 *
 * These hold transient files that applications and the OS create and forget;
 * clearing them is safe (any file still in use simply won't delete).
 *
 * @returns A single "Windows Temp" {@link CleanupCategory} aggregating all
 *          temp locations, marked safe to clear.
 */
export async function scanTemp(): Promise<CleanupCategory> {
  const winDir = process.env.SystemRoot || 'C:\\Windows'
  const candidates = [
    tmpdir(),
    join(homedir(), 'AppData', 'Local', 'Temp'),
    join(winDir, 'Temp'),
    join(winDir, 'Prefetch'),
    join(winDir, 'SoftwareDistribution', 'Download')
  ]
  // De-duplicate (tmpdir often equals the AppData Temp path).
  const unique = Array.from(new Set(candidates.map((p) => p.toLowerCase())))
    .map((low) => candidates.find((p) => p.toLowerCase() === low)!)

  const locations = await Promise.all(unique.map(locationFor))
  const size = locations.reduce((s, l) => s + l.size, 0)
  const fileCount = locations.reduce((s, l) => s + l.fileCount, 0)

  return {
    id: 'windows-temp',
    name: 'Windows Temp',
    description: 'Temporary files left behind by Windows and installed apps.',
    icon: 'trash-2',
    size,
    fileCount,
    locations,
    safe: true
  }
}
