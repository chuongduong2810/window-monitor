/**
 * Shared contract for the Uninstaller tool. Per-tool types live under
 * `src/shared/tools/<id>.ts` (imported by both the tool's main module and its
 * view) so tools never touch the central `shared/types.ts`.
 */

/** An installed application discovered from the registry Uninstall keys or as a Store/UWP package. */
export interface InstalledApp {
  /** Unique id: the registry key's PSPath for Win32 entries, PackageFullName for UWP. */
  id: string
  /** Display name of the application. */
  name: string
  publisher?: string
  version?: string
  /** Estimated install size in bytes. 0 when unknown (common for UWP apps). */
  size: number
  location?: string
  /** Vendor uninstall command (Win32 entries only). */
  uninstallString?: string
  /** True for Store/UWP apps, uninstalled via `Remove-AppxPackage` instead of `uninstallString`. */
  uwp?: boolean
  /** UWP package identity, required to remove a Store app. */
  packageFullName?: string
}

/** A residual file/directory left behind after uninstalling an app. */
export interface LeftoverFile {
  path: string
  size: number
}

/** Residual files and registry keys found for a given app. */
export interface LeftoverScanResult {
  files: LeftoverFile[]
  registryKeys: string[]
}

/** Result of launching a vendor uninstaller or removing a UWP package. */
export interface UninstallRunResult {
  ok: boolean
  error?: string
}

/** IPC channels for this tool (must be `tool:<id>:*`). */
export const UNINSTALLER = {
  list: 'tool:uninstaller:list',
  run: 'tool:uninstaller:run',
  leftovers: 'tool:uninstaller:leftovers',
  removeRegistryKeys: 'tool:uninstaller:removeRegistryKeys'
} as const
