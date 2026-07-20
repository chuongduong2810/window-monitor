import type { BrowserWindow, IpcMain } from 'electron'

/**
 * Context handed to every tool's `register()` so it can wire IPC handlers, push
 * events to the renderer, and perform elevated actions — without touching any
 * central file. This is what makes tools drop-in and parallel-safe.
 */
export interface ToolContext {
  ipcMain: IpcMain
  /** The current main window (for `webContents.send` streaming). */
  getWindow: () => BrowserWindow | null
  /** Run a PowerShell command elevated (single UAC prompt). */
  elevate: (command: string) => Promise<{ ok: boolean; error?: string }>
}

/** Shape each tool's `src/main/tools/<id>/main.ts` must export. */
interface ToolModule {
  register?: (ctx: ToolContext) => void
}

/**
 * Auto-discover and register every tool's main-process module.
 *
 * Tools live in `src/main/tools/<id>/main.ts` and export a `register(ctx)`.
 * `import.meta.glob` inlines them at build time, so adding a tool is purely
 * additive — no central registry file to edit, hence no merge conflicts when
 * tools are built in parallel.
 *
 * Convention for channels: `tool:<id>:<action>` (the renderer bridge only
 * allows the `tool:` prefix).
 */
export function registerTools(ctx: ToolContext): void {
  const modules = import.meta.glob('./tools/*/main.{ts,js}', { eager: true }) as Record<
    string,
    ToolModule
  >
  for (const mod of Object.values(modules)) {
    mod.register?.(ctx)
  }
}
