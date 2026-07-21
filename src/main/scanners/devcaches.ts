import { homedir } from 'os'
import { join } from 'path'
import { spawn } from 'child_process'
import type { CleanupCategory, CleanupLocation } from '@shared/types'
import { measureDir, pathExists } from './fsutil'

const HOME = homedir()
const LOCAL = join(HOME, 'AppData', 'Local')
const ROAMING = join(HOME, 'AppData', 'Roaming')

/** A developer-tool cache group and the paths that back it. */
interface DevCacheGroup {
  id: string
  name: string
  description: string
  icon: string
  paths: string[]
}

/**
 * Package-manager and build-tool caches. These are safe to clear: every tool
 * re-downloads or rebuilds on next use. `npm` is handled specially via
 * `npm cache clean` (see {@link npmCacheClean}) but its folder is still
 * measured here so the user sees the reclaimable size up front.
 */
const GROUPS: DevCacheGroup[] = [
  {
    id: 'npm-cache',
    name: 'npm Cache',
    description: 'Downloaded npm packages and metadata (~/.npm and _cacache).',
    icon: 'package',
    paths: [join(HOME, '.npm'), join(LOCAL, 'npm-cache')]
  },
  {
    id: 'yarn-cache',
    name: 'Yarn Cache',
    description: 'Yarn global package cache.',
    icon: 'package',
    paths: [join(LOCAL, 'Yarn', 'Cache'), join(HOME, '.yarn', 'cache')]
  },
  {
    id: 'pnpm-cache',
    name: 'pnpm Store',
    description: 'pnpm content-addressable package store.',
    icon: 'package',
    paths: [join(LOCAL, 'pnpm', 'store'), join(LOCAL, 'pnpm-cache')]
  },
  {
    id: 'pip-cache',
    name: 'pip Cache',
    description: 'Python pip download cache.',
    icon: 'package',
    paths: [join(LOCAL, 'pip', 'Cache')]
  },
  {
    id: 'nuget-cache',
    name: 'NuGet Cache',
    description: '.NET NuGet global package cache.',
    icon: 'package',
    paths: [join(HOME, '.nuget', 'packages')]
  },
  {
    id: 'gradle-cache',
    name: 'Gradle Cache',
    description: 'Gradle build and dependency caches.',
    icon: 'package',
    paths: [join(HOME, '.gradle', 'caches')]
  },
  {
    id: 'electron-cache',
    name: 'Electron / Puppeteer',
    description: 'Cached Electron and Puppeteer/Playwright browser downloads.',
    icon: 'package',
    paths: [
      join(LOCAL, 'electron', 'Cache'),
      join(LOCAL, 'electron-builder', 'Cache'),
      join(LOCAL, 'ms-playwright'),
      join(HOME, '.cache', 'puppeteer')
    ]
  },
  {
    id: 'claude-code-cache',
    name: 'Claude Code',
    description:
      'Claude Code caches: screenshots (image-cache), shell snapshots, paste & debug caches. Excludes chat history and settings.',
    icon: 'bot',
    paths: [
      join(HOME, '.claude', 'image-cache'),
      join(HOME, '.claude', 'shell-snapshots'),
      join(HOME, '.claude', 'cache'),
      join(HOME, '.claude', 'paste-cache'),
      join(HOME, '.claude', 'debug')
    ]
  }
]

/** Measure a single path into a {@link CleanupLocation}. */
async function locationFor(path: string): Promise<CleanupLocation> {
  if (!(await pathExists(path))) return { path, size: 0, fileCount: 0, exists: false }
  const { size, fileCount } = await measureDir(path)
  return { path, size, fileCount, exists: true }
}

/**
 * Scan developer package-manager caches (npm, yarn, pnpm, pip, NuGet, Gradle,
 * Electron/Playwright) and return one {@link CleanupCategory} per tool.
 *
 * @returns Dev-cache categories, all marked safe to clear.
 */
export async function scanDevCaches(): Promise<CleanupCategory[]> {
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

/**
 * Clear the npm cache the correct way, via `npm cache clean --force`, rather
 * than deleting the folder by hand (which can corrupt npm's index).
 *
 * @returns `{ ok: true }` on success, or `{ ok: false, error }` if npm is not
 *          installed or the command failed.
 */
export function npmCacheClean(): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    const proc = spawn('npm', ['cache', 'clean', '--force'], {
      shell: true,
      windowsHide: true
    })
    let err = ''
    proc.stderr.on('data', (d) => (err += d.toString()))
    proc.on('close', (code) =>
      resolve(code === 0 ? { ok: true } : { ok: false, error: err.trim() || `exit ${code}` })
    )
    proc.on('error', (e) => resolve({ ok: false, error: e.message }))
  })
}

// Referenced for documentation completeness; ROAMING kept for future groups.
void ROAMING
