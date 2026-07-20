/**
 * Shared data contracts between the Electron main process (scanners / delete
 * engine) and the renderer (React views). Keeping these in one place lets the
 * preload bridge stay fully typed on both sides.
 */

/** A physical/logical drive as reported by the OS. */
export interface DriveInfo {
  /** Drive letter with colon, e.g. "C:". */
  letter: string
  /** Optional volume label, e.g. "Windows". */
  label: string
  /** Total capacity in bytes. */
  total: number
  /** Free space in bytes. */
  free: number
  /** Used space in bytes (total - free). */
  used: number
  /** Filesystem type, e.g. "NTFS". */
  fileSystem: string
}

/**
 * A cleanup category represents one group of removable items (e.g. "Windows
 * Temp"). A category is made of one or more scanned locations.
 */
export interface CleanupCategory {
  /** Stable identifier, e.g. "windows-temp". */
  id: string
  /** Human label shown in the UI. */
  name: string
  /** Short description of what lives here and why it is safe to clear. */
  description: string
  /** Icon key resolved to a lucide icon in the renderer. */
  icon: string
  /** Total reclaimable size in bytes across all locations. */
  size: number
  /** Number of files discovered. */
  fileCount: number
  /** The concrete locations that make up this category. */
  locations: CleanupLocation[]
  /** True when the category is generally safe to clear without review. */
  safe: boolean
}

/** A single filesystem location contributing to a cleanup category. */
export interface CleanupLocation {
  /** Absolute path scanned. */
  path: string
  /** Total size in bytes of the items under this path. */
  size: number
  /** Number of files under this path. */
  fileCount: number
  /** True if the path existed and was readable. */
  exists: boolean
}

/** A large file surfaced by the large-file finder. */
export interface LargeFile {
  path: string
  name: string
  size: number
  /** Last modified time, epoch ms. */
  modified: number
  /** File extension (lowercase, no dot), e.g. "iso". */
  ext: string
}

/** A smart, ranked recommendation for reclaiming space. */
export interface Suggestion {
  id: string
  title: string
  detail: string
  /** Estimated reclaimable bytes. */
  size: number
  /** Severity/priority driving sort order and color. */
  severity: 'high' | 'medium' | 'low'
  icon: string
  /**
   * Where the suggestion routes the user when actioned. A cleanup category id,
   * a view name, or "large-files".
   */
  action: { type: 'category' | 'view'; target: string }
}

/** Progress event emitted during a long scan (drive walk, large files). */
export interface ScanProgress {
  /** What is being scanned right now (a path or category). */
  current: string
  /** Files seen so far. */
  scanned: number
}

/** Result of a delete operation. */
export interface DeleteResult {
  /** Bytes actually reclaimed. */
  reclaimed: number
  /** Number of items successfully removed. */
  removed: number
  /** Paths that could not be removed (in use / permission), with reason. */
  failed: { path: string; reason: string }[]
}

/** How deletions are performed. */
export type DeleteMode = 'permanent' | 'recycle'

/** UI colour theme. 'system' follows the OS preference. */
export type ThemeMode = 'system' | 'dark' | 'light'

/** Persisted user preferences. */
export interface AppSettings {
  deleteMode: DeleteMode
  /** Require an explicit confirmation dialog before deleting. */
  confirmBeforeDelete: boolean
  /** Minimum size (bytes) for the large-file finder. */
  largeFileThreshold: number
  /** UI colour theme. */
  theme: ThemeMode
}

export const DEFAULT_SETTINGS: AppSettings = {
  deleteMode: 'permanent',
  confirmBeforeDelete: true,
  largeFileThreshold: 100 * 1024 * 1024, // 100 MB
  theme: 'system'
}

/** Update lifecycle states surfaced to the renderer by the auto-updater. */
export type UpdateStatus =
  | { state: 'checking' }
  | { state: 'available'; version: string }
  | { state: 'not-available' }
  | { state: 'downloading'; percent: number }
  | { state: 'downloaded'; version: string }
  | { state: 'error'; message: string }

/** IPC channel names, shared so main and preload never drift. */
export const IPC = {
  getDrives: 'scan:drives',
  scanTemp: 'scan:temp',
  scanCaches: 'scan:caches',
  scanDevCaches: 'scan:devcaches',
  scanLargeFiles: 'scan:largefiles',
  getSuggestions: 'scan:suggestions',
  deletePaths: 'action:delete',
  cleanCategory: 'action:cleanCategory',
  npmCacheClean: 'action:npmCacheClean',
  openPath: 'action:openPath',
  revealPath: 'action:revealPath',
  pickFolder: 'action:pickFolder',
  getSettings: 'settings:get',
  setSettings: 'settings:set',
  getVersion: 'app:getVersion',
  largeFilesProgress: 'progress:largefiles',
  largeFilesFound: 'progress:largefilesFound',
  checkForUpdates: 'update:check',
  quitAndInstall: 'update:quitAndInstall',
  updateStatus: 'update:status'
} as const
