# Window Monitor

A beautiful, modern desktop app for monitoring Windows storage and reclaiming
disk space — scan drives, clean temp/cache and developer caches, hunt down large
files, and act on smart, safe suggestions.

![Dashboard](docs/dashboard.png)

## Features

- **Storage overview** — animated per-drive usage gauges (used / free / total).
- **Cleanup** — one tab with a segmented filter and a single "Clean" action
  across three groups:
  - _Temp files_ — `%TEMP%`, `C:\Windows\Temp`, Prefetch, Windows Update cache.
  - _App caches_ — Microsoft Edge, Google Chrome, Explorer thumbnails, crash dumps.
  - _Developer caches_ — npm (via `npm cache clean --force`), Yarn, pnpm, pip,
    NuGet, Gradle, Electron/Playwright.
- **Large file finder** — walk any drive for the biggest files with a live
  progress count; sort, reveal in Explorer, and select what to delete.
- **Smart suggestions** — ranked, safe-to-clean opportunities and low-disk alerts.
- **Safety first** — permanent-delete or Recycle-Bin mode, and a confirmation
  dialog that itemises exactly what will be removed. Files in use are skipped.

## Tech stack

Electron · electron-vite · React · TypeScript · Tailwind CSS · Framer Motion ·
lucide-react. Windows scanning uses Node `fs` with PowerShell for drive info and
Recycle-Bin deletes.

## Development

```bash
npm install      # install dependencies
npm run dev      # launch the app with hot reload
npm run build    # type-check and bundle main / preload / renderer
npm run typecheck
```

## Building the Windows installer

```bash
npm run dist     # produces dist/Window Monitor-Setup-<version>.exe (NSIS)
```

The installer lets the user choose the install directory and creates Start-menu
and desktop shortcuts.

## Architecture

```
src/
  shared/types.ts        Shared IPC data contracts (main ⇄ renderer)
  main/
    index.ts             Frameless window + lifecycle
    ipc.ts               IPC handler registry
    delete.ts            Delete engine (permanent / Recycle Bin)
    settings.ts          Persisted user settings
    scanners/            drives, temp, caches, devcaches, largefiles, suggestions
  preload/index.ts       Typed contextBridge API (window.api)
  renderer/src/
    App.tsx              Shell: title bar, grouped sidebar, animated view switch
    components/          Reusable UI (DonutChart, CategoryRow, ConfirmDialog…)
    views/               Dashboard, Cleanup (unified temp/caches/dev),
                         LargeFiles, Suggestions, Settings
    lib/                 store (settings + toasts), formatting, icon map
```

All filesystem access lives in the main process; the renderer only talks to it
through the typed `window.api` bridge (`contextIsolation` on, `sandbox` off).
