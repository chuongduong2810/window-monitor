import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Boxes, Search, FolderOpen, Trash2, ExternalLink, Loader2 } from 'lucide-react'
import clsx from 'clsx'
import { DEV_RECLAIM, type DevArtifact } from '@shared/tools/dev-reclaim'
import { PageHeader } from '../../components/PageHeader'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { formatBytes, formatDate } from '../../lib/format'
import { useScanCache, useSettings, useToast } from '../../lib/store'

interface DevReclaimCache {
  artifacts: DevArtifact[]
  root: string
}

/**
 * Dev-artifact reclaim view — the reference implementation for plugin tools.
 * Pick a folder (or scan the user profile), watch artifacts stream in live,
 * select what to remove, and delete honoring the app's delete mode. Results are
 * cached (key `tool:dev-reclaim`) so switching tabs never re-scans.
 */
export default function DevReclaimView(): JSX.Element {
  const { settings } = useSettings()
  const toast = useToast()
  const cache = useScanCache()
  const prev = cache.get<DevReclaimCache>('tool:dev-reclaim')

  const [root, setRoot] = useState(prev?.root ?? '')
  const [artifacts, setArtifacts] = useState<DevArtifact[] | null>(prev?.artifacts ?? null)
  const [scanning, setScanning] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  // Stream artifacts as the main process finds them.
  useEffect(
    () =>
      window.toolApi.on(DEV_RECLAIM.found, (data) => {
        const batch = data as DevArtifact[]
        setArtifacts((cur) => {
          const merged = [...(cur ?? []), ...batch]
          merged.sort((a, b) => b.size - a.size)
          return merged
        })
      }),
    []
  )

  const scan = async (): Promise<void> => {
    setScanning(true)
    setArtifacts([])
    setSelected(new Set())
    const result = await window.toolApi.invoke<DevArtifact[]>(DEV_RECLAIM.scan, root)
    setArtifacts(result)
    cache.set('tool:dev-reclaim', { artifacts: result, root })
    setScanning(false)
  }

  const browse = async (): Promise<void> => {
    const folder = await window.api.pickFolder()
    if (folder) setRoot(folder)
  }

  const selectedItems = useMemo(
    () => (artifacts ?? []).filter((a) => selected.has(a.path)),
    [artifacts, selected]
  )
  const selectedSize = selectedItems.reduce((s, a) => s + a.size, 0)

  const toggle = (path: string): void =>
    setSelected((prevSel) => {
      const next = new Set(prevSel)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })

  const runDelete = async (): Promise<void> => {
    setBusy(true)
    const res = await window.api.deletePaths(
      selectedItems.map((a) => a.path),
      settings.deleteMode
    )
    setBusy(false)
    setConfirmOpen(false)
    toast(
      res.failed.length ? 'info' : 'success',
      `Reclaimed ${formatBytes(res.reclaimed)}${res.failed.length ? ` · ${res.failed.length} skipped` : ''}`
    )
    const remaining = (artifacts ?? []).filter((a) => !selected.has(a.path))
    setArtifacts(remaining)
    setSelected(new Set())
    cache.clearAll()
    cache.set('tool:dev-reclaim', { artifacts: remaining, root })
  }

  const requestDelete = (): void => {
    if (settings.confirmBeforeDelete) setConfirmOpen(true)
    else runDelete()
  }

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Dev Reclaim"
        subtitle="Find and delete build/dependency artifacts (node_modules, .venv, target, dist, …)."
        actions={
          <button
            className="btn-danger"
            disabled={selectedSize === 0 || busy}
            onClick={requestDelete}
          >
            <Trash2 size={15} />
            Delete {selectedSize > 0 ? formatBytes(selectedSize) : ''}
          </button>
        }
      />

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <button
          onClick={browse}
          className="flex items-center gap-1.5 rounded-lg bg-film/5 px-2.5 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-film/10"
        >
          <FolderOpen size={14} />
          Browse…
        </button>
        <button className="btn-primary ml-auto" onClick={scan} disabled={scanning}>
          {scanning ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
          {scanning ? 'Scanning…' : 'Scan'}
        </button>
        <div className="w-full truncate text-xs text-ink-faint">
          Scanning target: <span className="text-ink-muted">{root || 'User profile folder'}</span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {scanning && (
          <div className="card mb-2 flex items-center gap-3 p-4 text-sm text-ink-muted">
            <Loader2 size={16} className="animate-spin text-accent" />
            <span>Found {(artifacts ?? []).length} artifact folders…</span>
          </div>
        )}

        {!scanning && artifacts === null && (
          <div className="card grid place-items-center p-12 text-center">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-accent/10 text-accent">
              <Boxes size={30} />
            </div>
            <h3 className="mt-4 font-semibold text-ink">Ready to reclaim</h3>
            <p className="mt-1 max-w-sm text-sm text-ink-muted">
              Pick a folder (or scan your user profile) to find node_modules and other
              regenerable artifact folders.
            </p>
          </div>
        )}

        {!scanning && artifacts?.length === 0 && (
          <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
            No dev artifacts found under this folder.
          </div>
        )}

        {artifacts && artifacts.length > 0 && (
          <div className="space-y-1.5">
            {artifacts.map((a, i) => {
              const isSelected = selected.has(a.path)
              return (
                <motion.div
                  key={a.path}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.015, 0.3) }}
                  onClick={() => toggle(a.path)}
                  className={clsx(
                    'group flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors',
                    isSelected
                      ? 'border-accent/50 bg-accent/10'
                      : 'border-film/5 bg-base-700/40 hover:bg-base-700/70'
                  )}
                >
                  <div
                    className={clsx(
                      'grid h-6 w-6 shrink-0 place-items-center rounded-md border text-white transition-colors',
                      isSelected ? 'border-accent bg-accent' : 'border-film/15'
                    )}
                  >
                    {isSelected && <Trash2 size={13} />}
                  </div>
                  <div className="w-28 shrink-0">
                    <span className="rounded-md bg-film/5 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-muted">
                      {a.type}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{a.project}</p>
                    <p className="truncate text-xs text-ink-faint">{a.path}</p>
                  </div>
                  <span className="shrink-0 text-xs text-ink-faint">{formatDate(a.modified)}</span>
                  <span className="w-20 shrink-0 text-right font-semibold text-ink">
                    {formatBytes(a.size)}
                  </span>
                  <button
                    className="no-drag grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-faint opacity-0 transition-all hover:bg-film/10 hover:text-ink group-hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation()
                      window.api.revealPath(a.path)
                    }}
                    title="Reveal in Explorer"
                  >
                    <ExternalLink size={15} />
                  </button>
                </motion.div>
              )
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`Delete ${selectedItems.length} artifact folder${selectedItems.length === 1 ? '' : 's'}?`}
        lines={selectedItems.map((a) => `${a.project}/${a.type} — ${formatBytes(a.size)}`)}
        sizeLabel={formatBytes(selectedSize)}
        mode={settings.deleteMode}
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={runDelete}
      />
    </div>
  )
}
