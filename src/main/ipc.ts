import { app, dialog, ipcMain, nativeTheme, shell, type BrowserWindow } from 'electron'
import type { LargeFile } from '@shared/types'
import { IPC, type DeleteMode } from '@shared/types'
import { getDrives } from './scanners/drives'
import { scanTemp } from './scanners/temp'
import { scanCaches } from './scanners/caches'
import { scanDevCaches, npmCacheClean } from './scanners/devcaches'
import { scanLargeFiles } from './scanners/largefiles'
import { buildSuggestions } from './scanners/suggestions'
import { deletePaths, clearDirectories } from './delete'
import { loadSettings, saveSettings } from './settings'

/** Tracks the in-flight large-file scan so a new scan cancels the previous. */
let largeFileScan: { aborted: boolean } | null = null

/**
 * Gather every cleanup category (temp + caches + dev caches) in one pass.
 * Shared by the cleanup views and the suggestions engine.
 */
async function allCategories() {
  const [temp, caches, dev] = await Promise.all([scanTemp(), scanCaches(), scanDevCaches()])
  return [temp, ...caches, ...dev]
}

/**
 * Register every IPC handler the renderer can call. Invoked once, after the app
 * is ready, from the main entrypoint.
 *
 * @param getWindow Accessor for the current main window, used to stream scan
 *                  progress events back to the renderer.
 */
export function registerIpc(getWindow: () => BrowserWindow | null): void {
  ipcMain.handle(IPC.getDrives, () => getDrives())
  ipcMain.handle(IPC.scanTemp, () => scanTemp())
  ipcMain.handle(IPC.scanCaches, () => scanCaches())
  ipcMain.handle(IPC.scanDevCaches, () => scanDevCaches())

  ipcMain.handle(IPC.getSuggestions, async () => {
    const [drives, categories] = await Promise.all([getDrives(), allCategories()])
    return buildSuggestions(drives, categories)
  })

  ipcMain.handle(
    IPC.scanLargeFiles,
    async (_e, root: string, minBytes: number) => {
      if (largeFileScan) largeFileScan.aborted = true
      const signal = { aborted: false }
      largeFileScan = signal
      const win = getWindow()

      // Stream matches to the renderer in small batches so results appear live.
      let batch: LargeFile[] = []
      const flush = (): void => {
        if (batch.length && !signal.aborted) {
          win?.webContents.send(IPC.largeFilesFound, batch)
          batch = []
        }
      }

      const result = await scanLargeFiles(
        root,
        minBytes,
        undefined,
        (scanned, current) => {
          if (!signal.aborted) win?.webContents.send(IPC.largeFilesProgress, { scanned, current })
        },
        signal,
        (file) => {
          batch.push(file)
          if (batch.length >= 15) flush()
        }
      )
      flush()
      if (largeFileScan === signal) largeFileScan = null
      return result
    }
  )

  ipcMain.handle(IPC.deletePaths, (_e, paths: string[], mode: DeleteMode) =>
    deletePaths(paths, mode)
  )

  ipcMain.handle(IPC.cleanCategory, async (_e, categoryId: string, mode: DeleteMode) => {
    const categories = await allCategories()
    const cat = categories.find((c) => c.id === categoryId)
    if (!cat) return { reclaimed: 0, removed: 0, failed: [] }
    // npm has a dedicated safe cleaner; still clear the on-disk cache folder(s).
    if (categoryId === 'npm-cache') await npmCacheClean()
    const dirs = cat.locations.filter((l) => l.exists).map((l) => l.path)
    return clearDirectories(dirs, mode)
  })

  ipcMain.handle(IPC.npmCacheClean, () => npmCacheClean())

  ipcMain.handle(IPC.openPath, (_e, p: string) => shell.openPath(p))
  ipcMain.handle(IPC.revealPath, (_e, p: string) => shell.showItemInFolder(p))

  ipcMain.handle(IPC.pickFolder, async () => {
    const win = getWindow()
    const opts = { properties: ['openDirectory' as const] }
    const res = win
      ? await dialog.showOpenDialog(win, opts)
      : await dialog.showOpenDialog(opts)
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0]
  })

  ipcMain.handle(IPC.getVersion, () => app.getVersion())

  ipcMain.handle(IPC.getSettings, () => loadSettings())
  ipcMain.handle(IPC.setSettings, async (_e, patch) => {
    const next = await saveSettings(patch)
    if (patch?.theme) nativeTheme.themeSource = next.theme
    return next
  })
}
