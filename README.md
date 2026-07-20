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
- **Large file finder** — scan any drive **or a folder you pick**, with results
  **streaming in live** as they're found; sort, reveal in Explorer, select and delete.
- **Smart suggestions** — ranked, safe-to-clean opportunities and low-disk alerts.
- **Dark / light mode** — System, Dark or Light theme, with a one-click toggle in
  the title bar. Persists across launches.
- **Auto-update** — checks for updates on launch and from Settings (requires a
  publish feed; see below).
- **Safety first** — permanent-delete or Recycle-Bin mode, and a confirmation
  dialog that itemises exactly what will be removed. Files in use are skipped.
- The app **version** is shown in the sidebar footer and in Settings → Updates.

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

## App icon

The icon set (`build/icon.ico` + `build/icon.png`) is generated from
`public/window_monitor.png` — the white background is trimmed and the corners
rounded to a transparent squircle:

```bash
npm run icon
```

## Auto-update

Auto-update is wired via `electron-updater` (checks on launch when packaged, and
on demand from **Settings → Updates**). To make it actually deliver updates you
must:

1. Add a `publish` provider to `electron-builder.yml`, e.g. GitHub Releases:
   ```yaml
   publish:
     provider: github
     owner: <your-user-or-org>
     repo: window-monitor
   ```
2. **Code-sign** the build (unsigned auto-updates are blocked by Windows).
3. Publish each release (`electron-builder --publish always`).

Without a publish feed the check simply reports "couldn't check for updates" and
is otherwise harmless.

## Tools

Window Monitor is a plugin toolkit — each tool is a self-contained folder that is
auto-discovered (see [docs/PLUGIN_TOOLS.md](docs/PLUGIN_TOOLS.md)). Sidebar groups:

- **Cleanup** — Cleanup (temp/caches/dev), Large Files, Suggestions.
- **Dev** — **Dev Reclaim** (node_modules/.venv/target/… finder), **Processes**
  (process manager + port finder), **WSL & Docker** (docker prune + WSL vhdx compact).
- **System** — **Env Editor** (user/system vars + PATH editor), **Startup**
  (enable/disable startup entries), **Services** (start/stop + startup type),
  **Uninstaller** (with leftover hunting), **Context Menu** (toggle shell entries).

System tools that modify the registry/services elevate per-action (one UAC
prompt) and confirm first; the Context-menu editor exports a `.reg` backup before
any change.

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
    tools/<id>/          Plugin tools (meta.ts + view.tsx), auto-discovered
    tools.tsx            Tool registry (import.meta.glob)
    lib/                 store (settings + toasts), formatting, icon map
  main/tools/<id>/       Plugin tool backends (register(ctx)), auto-discovered
  main/tools.ts          Backend tool registry; main/elevate.ts elevation helper
```

All filesystem access lives in the main process; the renderer only talks to it
through the typed `window.api` bridge (`contextIsolation` on, `sandbox` off).

## Author & license

Created by **Chuong Nguyen**. Released under the [MIT License](LICENSE).
