import { homedir } from 'os'
import type { LargeFile } from '@shared/types'
import { findLargeFiles, pathExists } from './fsutil'

/**
 * Find the largest files at or under a root path.
 *
 * Walks the tree collecting files >= `minBytes`, then returns the top `limit`
 * by size. A progress callback fires periodically so the UI can show a live
 * count, and an abort signal lets the renderer cancel a long scan.
 *
 * @param root Absolute path to scan. Defaults to the user profile folder.
 * @param minBytes Size floor in bytes. Defaults to 100 MB.
 * @param limit Maximum results to return. Defaults to 200.
 * @param onProgress Called with `(scanned, currentPath)` during the walk.
 * @param signal `{ aborted }` object checked to cancel mid-walk.
 * @param onFound Called for every matching file as it is discovered, so the UI
 *               can show results live while the scan is still running.
 * @returns Up to `limit` {@link LargeFile}s, largest first.
 */
export async function scanLargeFiles(
  root: string = homedir(),
  minBytes: number = 100 * 1024 * 1024,
  limit: number = 200,
  onProgress?: (scanned: number, current: string) => void,
  signal?: { aborted: boolean },
  onFound?: (file: LargeFile) => void
): Promise<LargeFile[]> {
  if (!(await pathExists(root))) return []
  const found: LargeFile[] = []
  for await (const file of findLargeFiles(root, minBytes, onProgress, signal)) {
    found.push(file)
    onFound?.(file)
  }
  return found.sort((a, b) => b.size - a.size).slice(0, limit)
}
