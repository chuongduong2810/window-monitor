# Adding a tool (plugin contract)

Tools are **drop-in**: a tool is a set of files under its own folders and is
auto-discovered — you never edit a central/shared file. This is what lets tools
be built in parallel without merge conflicts.

## Files to create (and ONLY these)

For a tool with id `my-tool`:

```
src/shared/tools/my-tool.ts              # shared types + channel constants (optional)
src/main/tools/my-tool/main.ts           # backend: export register(ctx)
src/renderer/src/tools/my-tool/meta.ts   # default export: ToolMeta
src/renderer/src/tools/my-tool/view.tsx  # default export: React component
```

**Do NOT edit** any of: `src/shared/types.ts`, `src/main/ipc.ts`,
`src/preload/index.ts`, `src/renderer/src/App.tsx`,
`src/renderer/src/components/Sidebar.tsx`, `package.json`. Auto-discovery
(`import.meta.glob`) wires everything. Editing shared files causes merge
conflicts with parallel tools.

**No new npm dependencies.** Use Node built-ins and PowerShell
(`child_process.spawn('powershell.exe', ...)`). PowerShell + `ConvertTo-Json`
covers WMI/CIM, services, registry, `Get-NetTCPConnection`, etc.

## Backend — `src/main/tools/my-tool/main.ts`

```ts
import type { ToolContext } from '../../tools'

export function register(ctx: ToolContext): void {
  ctx.ipcMain.handle('tool:my-tool:list', async () => {
    // ...return JSON-serializable data
  })
  // Stream events to the renderer:
  //   ctx.getWindow()?.webContents.send('tool:my-tool:progress', payload)
  // Elevated (single UAC prompt) mutations:
  //   const r = await ctx.elevate('Stop-Service -Name Foo')
}
```

Channel names MUST be `tool:<id>:<action>` (the renderer bridge blocks anything
not prefixed `tool:`).

## Renderer meta — `src/renderer/src/tools/my-tool/meta.ts`

```ts
import { Cpu } from 'lucide-react'          // pick any lucide icon
import type { ToolMeta } from '../../tools'

const meta: ToolMeta = { id: 'my-tool', label: 'My Tool', icon: Cpu, group: 'Dev', order: 2 }
export default meta
```

`group` is `'Cleanup' | 'Dev' | 'System'`.

## Renderer view — `src/renderer/src/tools/my-tool/view.tsx`

Default-export a component. Call the backend via the generic bridge:

```ts
const data = await window.toolApi.invoke('tool:my-tool:list')
const off  = window.toolApi.on('tool:my-tool:progress', (d) => { /* ... */ })
```

Reuse the shared building blocks:
- `../../components/PageHeader`, `../../components/ConfirmDialog`
- `../../lib/format` (`formatBytes`, `formatDate`)
- `../../lib/store` (`useSettings`, `useToast`, `useScanCache` / `useCachedResource`)
- `window.api.deletePaths(paths, mode)`, `window.api.pickFolder()`,
  `window.api.revealPath(p)`, `window.api.openPath(p)`

Honor `settings.deleteMode` + `settings.confirmBeforeDelete` for destructive
actions (see the reference tool). Cache results by a `tool:<id>` key so switching
tabs doesn't re-scan.

## Reference implementation

Copy the shape of **Dev Reclaim**:
- `src/shared/tools/dev-reclaim.ts`
- `src/main/tools/dev-reclaim/main.ts`
- `src/renderer/src/tools/dev-reclaim/{meta.ts,view.tsx}`

## Gate before shipping

```
npm run typecheck   # must pass
npm run build       # must pass
```
