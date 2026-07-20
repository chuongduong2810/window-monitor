import { promises as fs, type Dirent } from 'fs'
import { homedir } from 'os'
import { basename, dirname, join } from 'path'
import type { ToolContext } from '../../tools'
import { measureDir } from '../../scanners/fsutil'
import { DEV_RECLAIM, ARTIFACT_DIRS, type DevArtifact } from '@shared/tools/dev-reclaim'

const ARTIFACTS = new Set(ARTIFACT_DIRS)

/**
 * Walk `root` for reclaimable dev-artifact directories (node_modules, .venv,
 * target, …). A matched directory is measured and recorded but **not** descended
 * into, so nested artifacts aren't double-counted. Matches are streamed to the
 * renderer in small batches as they're found; the full sorted list is returned
 * at the end.
 */
async function scan(
  root: string,
  onBatch: (batch: DevArtifact[]) => void
): Promise<DevArtifact[]> {
  const found: DevArtifact[] = []
  let batch: DevArtifact[] = []
  const flush = (): void => {
    if (batch.length) {
      onBatch(batch)
      batch = []
    }
  }

  async function walk(dir: string): Promise<void> {
    let entries: Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) continue
      const full = join(dir, entry.name)
      if (ARTIFACTS.has(entry.name)) {
        try {
          const { size } = await measureDir(full)
          const stat = await fs.stat(full)
          const artifact: DevArtifact = {
            path: full,
            type: entry.name,
            project: basename(dirname(full)),
            size,
            modified: stat.mtimeMs
          }
          found.push(artifact)
          batch.push(artifact)
          if (batch.length >= 10) flush()
        } catch {
          // ignore unreadable artifact dir
        }
        // Do not recurse into a matched artifact directory.
      } else {
        await walk(full)
      }
    }
  }

  await walk(root)
  flush()
  return found.sort((a, b) => b.size - a.size)
}

/** Register the Dev-artifact-reclaim main-process handlers. */
export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle(DEV_RECLAIM.scan, async (_e, root?: string) => {
    const target = root && root.trim() ? root : homedir()
    return scan(target, (batch) => {
      ctx.getWindow()?.webContents.send(DEV_RECLAIM.found, batch)
    })
  })
}
