import { promises as fs, Dirent } from 'fs'
import { join } from 'path'

/**
 * Recursively measure the total size and file count under a directory.
 *
 * Errors on individual entries (locked files, permission denied, symlink loops)
 * are swallowed so a single unreadable file never aborts a whole scan — this is
 * the expected reality when scanning system temp/cache folders on Windows.
 *
 * @param dir Absolute directory path to measure.
 * @returns Aggregate `{ size, fileCount }`. Returns zeros if `dir` is missing.
 */
export async function measureDir(dir: string): Promise<{ size: number; fileCount: number }> {
  let size = 0
  let fileCount = 0

  async function walk(current: string): Promise<void> {
    let entries: Dirent[]
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      try {
        if (entry.isSymbolicLink()) continue
        if (entry.isDirectory()) {
          await walk(full)
        } else if (entry.isFile()) {
          const stat = await fs.stat(full)
          size += stat.size
          fileCount += 1
        }
      } catch {
        // ignore individual unreadable entries
      }
    }
  }

  await walk(dir)
  return { size, fileCount }
}

/** True if a path exists and is accessible. */
export async function pathExists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/**
 * Walk a directory tree yielding every file larger than `minBytes`.
 *
 * @param root Absolute root to search.
 * @param minBytes Size floor; smaller files are skipped.
 * @param onProgress Optional callback invoked periodically with count + path.
 * @param signal Abort signal to cancel a long walk.
 */
export async function* findLargeFiles(
  root: string,
  minBytes: number,
  onProgress?: (scanned: number, current: string) => void,
  signal?: { aborted: boolean }
): AsyncGenerator<{ path: string; name: string; size: number; modified: number; ext: string }> {
  let scanned = 0
  const stack: string[] = [root]
  while (stack.length) {
    if (signal?.aborted) return
    const dir = stack.pop()!
    let entries: Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (signal?.aborted) return
      const full = join(dir, entry.name)
      if (entry.isSymbolicLink()) continue
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (entry.isFile()) {
        scanned += 1
        if (onProgress && scanned % 500 === 0) onProgress(scanned, dir)
        try {
          const stat = await fs.stat(full)
          if (stat.size >= minBytes) {
            const dot = entry.name.lastIndexOf('.')
            yield {
              path: full,
              name: entry.name,
              size: stat.size,
              modified: stat.mtimeMs,
              ext: dot > 0 ? entry.name.slice(dot + 1).toLowerCase() : ''
            }
          }
        } catch {
          // ignore
        }
      }
    }
  }
}
