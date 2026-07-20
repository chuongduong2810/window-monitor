import { ipcMain, type BrowserWindow } from 'electron'
import { autoUpdater } from 'electron-updater'
import { IPC, type UpdateStatus } from '@shared/types'

/**
 * Wire up auto-updates via electron-updater.
 *
 * Forwards the update lifecycle to the renderer as {@link UpdateStatus} events,
 * registers manual "check" and "quit & install" IPC handlers, and — when the app
 * is packaged — performs one silent check shortly after launch.
 *
 * Note: updates only actually download when a publish feed is configured (see
 * `publish:` in electron-builder.yml) and the release is code-signed. In dev or
 * without a feed the check simply reports an error/no-update and is harmless.
 *
 * @param getWindow Accessor for the main window used to emit status events.
 */
export function initUpdater(getWindow: () => BrowserWindow | null): void {
  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = true

  const send = (status: UpdateStatus): void =>
    getWindow()?.webContents.send(IPC.updateStatus, status)

  autoUpdater.on('checking-for-update', () => send({ state: 'checking' }))
  autoUpdater.on('update-available', (info) =>
    send({ state: 'available', version: info.version })
  )
  autoUpdater.on('update-not-available', () => send({ state: 'not-available' }))
  autoUpdater.on('download-progress', (p) =>
    send({ state: 'downloading', percent: Math.round(p.percent) })
  )
  autoUpdater.on('update-downloaded', (info) =>
    send({ state: 'downloaded', version: info.version })
  )
  autoUpdater.on('error', (err) =>
    send({ state: 'error', message: err instanceof Error ? err.message : String(err) })
  )

  ipcMain.handle(IPC.checkForUpdates, async () => {
    try {
      await autoUpdater.checkForUpdates()
    } catch (err) {
      send({ state: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ipcMain.handle(IPC.quitAndInstall, () => autoUpdater.quitAndInstall())
}

/**
 * Run one silent update check a few seconds after launch (packaged builds only).
 * Called by the main entrypoint once the window exists.
 */
export function checkForUpdatesOnStartup(isPackaged: boolean): void {
  if (!isPackaged) return
  setTimeout(() => {
    autoUpdater.checkForUpdates().catch(() => {
      /* no feed / offline — ignore, surfaced via the error event if needed */
    })
  }, 4000)
}
