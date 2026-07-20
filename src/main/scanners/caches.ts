import { homedir } from 'os'
import { join } from 'path'
import type { CleanupCategory, CleanupLocation } from '@shared/types'
import { measureDir, pathExists } from './fsutil'

const LOCAL = join(homedir(), 'AppData', 'Local')

/** A browser/app cache group and the paths that back it. */
interface CacheGroup {
  id: string
  name: string
  description: string
  icon: string
  paths: string[]
}

/**
 * Well-known browser and shell cache locations under the current user profile.
 * Each is content that the app regenerates on demand, so clearing it is safe
 * (it only costs the next page load / thumbnail render).
 */
const GROUPS: CacheGroup[] = [
  {
    id: 'edge-cache',
    name: 'Microsoft Edge Cache',
    description: 'Cached web content and code caches for Microsoft Edge.',
    icon: 'globe',
    paths: [
      join(LOCAL, 'Microsoft', 'Edge', 'User Data', 'Default', 'Cache'),
      join(LOCAL, 'Microsoft', 'Edge', 'User Data', 'Default', 'Code Cache'),
      join(LOCAL, 'Microsoft', 'Edge', 'User Data', 'Default', 'GPUCache')
    ]
  },
  {
    id: 'chrome-cache',
    name: 'Google Chrome Cache',
    description: 'Cached web content and code caches for Google Chrome.',
    icon: 'globe',
    paths: [
      join(LOCAL, 'Google', 'Chrome', 'User Data', 'Default', 'Cache'),
      join(LOCAL, 'Google', 'Chrome', 'User Data', 'Default', 'Code Cache'),
      join(LOCAL, 'Google', 'Chrome', 'User Data', 'Default', 'GPUCache')
    ]
  },
  {
    id: 'thumbnail-cache',
    name: 'Explorer Thumbnails',
    description: 'Windows Explorer thumbnail and icon cache database.',
    icon: 'image',
    paths: [join(LOCAL, 'Microsoft', 'Windows', 'Explorer')]
  },
  {
    id: 'crash-dumps',
    name: 'Crash Dumps',
    description: 'Application crash dump files kept for diagnostics.',
    icon: 'file-warning',
    paths: [join(LOCAL, 'CrashDumps'), join(LOCAL, 'Microsoft', 'Windows', 'WER')]
  }
]

/** Measure a single path into a {@link CleanupLocation}. */
async function locationFor(path: string): Promise<CleanupLocation> {
  if (!(await pathExists(path))) return { path, size: 0, fileCount: 0, exists: false }
  const { size, fileCount } = await measureDir(path)
  return { path, size, fileCount, exists: true }
}

/**
 * Scan browser and shell caches, returning one {@link CleanupCategory} per
 * group (Edge, Chrome, thumbnails, crash dumps). Groups whose paths are all
 * missing are still returned (size 0) so the UI can show them as "clean".
 *
 * @returns Cache categories, all marked safe to clear.
 */
export async function scanCaches(): Promise<CleanupCategory[]> {
  return Promise.all(
    GROUPS.map(async (g) => {
      const locations = await Promise.all(g.paths.map(locationFor))
      return {
        id: g.id,
        name: g.name,
        description: g.description,
        icon: g.icon,
        size: locations.reduce((s, l) => s + l.size, 0),
        fileCount: locations.reduce((s, l) => s + l.fileCount, 0),
        locations,
        safe: true
      }
    })
  )
}
