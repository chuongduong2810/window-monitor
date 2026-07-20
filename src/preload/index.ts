import { contextBridge, ipcRenderer } from 'electron'
import {
  IPC,
  type AppSettings,
  type CleanupCategory,
  type DeleteMode,
  type DeleteResult,
  type DriveInfo,
  type LargeFile,
  type ScanProgress,
  type Suggestion,
  type UpdateStatus
} from '@shared/types'

/**
 * The typed API exposed to the renderer via `window.api`. Every method is a
 * thin, promise-returning wrapper over an IPC channel, keeping the renderer
 * free of any direct Electron/Node access.
 */
const api = {
  getDrives: (): Promise<DriveInfo[]> => ipcRenderer.invoke(IPC.getDrives),
  scanTemp: (): Promise<CleanupCategory> => ipcRenderer.invoke(IPC.scanTemp),
  scanCaches: (): Promise<CleanupCategory[]> => ipcRenderer.invoke(IPC.scanCaches),
  scanDevCaches: (): Promise<CleanupCategory[]> => ipcRenderer.invoke(IPC.scanDevCaches),
  getSuggestions: (): Promise<Suggestion[]> => ipcRenderer.invoke(IPC.getSuggestions),

  scanLargeFiles: (root: string, minBytes: number): Promise<LargeFile[]> =>
    ipcRenderer.invoke(IPC.scanLargeFiles, root, minBytes),

  deletePaths: (paths: string[], mode: DeleteMode): Promise<DeleteResult> =>
    ipcRenderer.invoke(IPC.deletePaths, paths, mode),
  cleanCategory: (categoryId: string, mode: DeleteMode): Promise<DeleteResult> =>
    ipcRenderer.invoke(IPC.cleanCategory, categoryId, mode),
  npmCacheClean: (): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke(IPC.npmCacheClean),

  openPath: (p: string): Promise<string> => ipcRenderer.invoke(IPC.openPath, p),
  revealPath: (p: string): Promise<void> => ipcRenderer.invoke(IPC.revealPath, p),
  /** Open a native folder picker; resolves to the chosen path or null. */
  pickFolder: (): Promise<string | null> => ipcRenderer.invoke(IPC.pickFolder),

  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke(IPC.getSettings),
  setSettings: (patch: Partial<AppSettings>): Promise<AppSettings> =>
    ipcRenderer.invoke(IPC.setSettings, patch),

  /** The running application version (from package.json). */
  getVersion: (): Promise<string> => ipcRenderer.invoke(IPC.getVersion),

  checkForUpdates: (): Promise<void> => ipcRenderer.invoke(IPC.checkForUpdates),
  quitAndInstall: (): Promise<void> => ipcRenderer.invoke(IPC.quitAndInstall),

  /** Subscribe to large-file scan progress. Returns an unsubscribe function. */
  onLargeFilesProgress: (cb: (p: ScanProgress) => void): (() => void) => {
    const listener = (_e: unknown, p: ScanProgress): void => cb(p)
    ipcRenderer.on(IPC.largeFilesProgress, listener)
    return () => ipcRenderer.removeListener(IPC.largeFilesProgress, listener)
  },

  /** Subscribe to batches of large files as they are found during a scan. */
  onLargeFilesFound: (cb: (files: LargeFile[]) => void): (() => void) => {
    const listener = (_e: unknown, files: LargeFile[]): void => cb(files)
    ipcRenderer.on(IPC.largeFilesFound, listener)
    return () => ipcRenderer.removeListener(IPC.largeFilesFound, listener)
  },

  /** Subscribe to auto-update lifecycle events. */
  onUpdateStatus: (cb: (status: UpdateStatus) => void): (() => void) => {
    const listener = (_e: unknown, status: UpdateStatus): void => cb(status)
    ipcRenderer.on(IPC.updateStatus, listener)
    return () => ipcRenderer.removeListener(IPC.updateStatus, listener)
  }
}

/** Window control API for the custom frameless title bar. */
const windowControls = {
  minimize: (): void => ipcRenderer.send('window:minimize'),
  maximize: (): void => ipcRenderer.send('window:maximize'),
  close: (): void => ipcRenderer.send('window:close')
}

/**
 * Generic, namespaced bridge for plugin tools. Tools invoke their own main-
 * process handlers and subscribe to their own events without editing this file
 * — keeping every tool a drop-in, parallel-safe folder. Only the `tool:` channel
 * prefix is permitted, so tools can't reach arbitrary IPC channels.
 */
const toolApi = {
  invoke: <T = unknown>(channel: string, ...args: unknown[]): Promise<T> => {
    if (!channel.startsWith('tool:')) {
      return Promise.reject(new Error(`Blocked non-tool channel: ${channel}`))
    }
    return ipcRenderer.invoke(channel, ...args)
  },
  on: (channel: string, cb: (data: unknown) => void): (() => void) => {
    if (!channel.startsWith('tool:')) return () => {}
    const listener = (_e: unknown, data: unknown): void => cb(data)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
contextBridge.exposeInMainWorld('windowControls', windowControls)
contextBridge.exposeInMainWorld('toolApi', toolApi)

export type StorageApi = typeof api
export type WindowControls = typeof windowControls
export type ToolApi = typeof toolApi
