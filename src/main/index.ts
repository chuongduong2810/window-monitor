import { app, shell, BrowserWindow, nativeTheme } from 'electron'
import { existsSync } from 'fs'
import { join } from 'path'
import { registerIpc } from './ipc'
import { registerTools } from './tools'
import { runElevated } from './elevate'
import { initUpdater, checkForUpdatesOnStartup } from './updater'

let mainWindow: BrowserWindow | null = null

/**
 * Resolve the app icon for the runtime window/taskbar. In development the file
 * lives at the project root (`build/icon.png`); when packaged, the executable
 * already carries the icon, so this is a best-effort enhancement only.
 */
function resolveIcon(): string | undefined {
  const candidates = [
    join(__dirname, '../../build/icon.png'),
    join(process.resourcesPath ?? '', 'icon.png')
  ]
  return candidates.find((p) => existsSync(p))
}

/**
 * Create the frameless, dark main window. The window is created hidden and
 * shown on `ready-to-show` to avoid a white flash before the renderer paints.
 */
function createWindow(): void {
  const icon = resolveIcon()
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 940,
    minHeight: 620,
    show: false,
    frame: false,
    backgroundColor: '#0a0b12',
    titleBarStyle: 'hidden',
    autoHideMenuBar: true,
    title: 'Winitor',
    ...(icon ? { icon } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  // electron-vite injects the dev server URL in development; load the built
  // HTML in production.
  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  // Windows taskbar identity/grouping (also drives the taskbar tooltip).
  app.setAppUserModelId('net.emesoft.windowmonitor')
  // Match native dialogs (folder picker etc.) to the user's saved theme.
  const { loadSettings } = await import('./settings')
  nativeTheme.themeSource = (await loadSettings()).theme
  registerIpc(() => mainWindow)
  registerTools({ ipcMain, getWindow: () => mainWindow, elevate: runElevated })
  initUpdater(() => mainWindow)
  createWindow()
  checkForUpdatesOnStartup(app.isPackaged)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

// Window control channels for the custom frameless title bar.
import { ipcMain } from 'electron'
ipcMain.on('window:minimize', () => mainWindow?.minimize())
ipcMain.on('window:maximize', () =>
  mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow?.maximize()
)
ipcMain.on('window:close', () => mainWindow?.close())
