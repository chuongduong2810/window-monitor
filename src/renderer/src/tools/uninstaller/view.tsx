import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  PackageMinus,
  Search,
  Trash2,
  ExternalLink,
  Loader2,
  ChevronDown,
  ChevronUp,
  FileSearch,
  RefreshCw,
  ArrowUpDown
} from 'lucide-react'
import clsx from 'clsx'
import {
  UNINSTALLER,
  type InstalledApp,
  type LeftoverScanResult,
  type UninstallRunResult
} from '@shared/tools/uninstaller'
import type { DeleteResult } from '@shared/types'
import { PageHeader } from '../../components/PageHeader'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { formatBytes } from '../../lib/format'
import { useCachedResource, useSettings, useToast } from '../../lib/store'

type SortKey = 'size' | 'name'

/**
 * Uninstaller view — lists installed Win32 + UWP apps (searchable, sortable by
 * name/size), launches the vendor uninstaller for a selected app, and hunts
 * down residual files/registry keys left behind for confirmed cleanup. The
 * app list is cached (key `tool:uninstaller`) so switching tabs never
 * re-scans the registry.
 */
export default function UninstallerView(): JSX.Element {
  const { settings } = useSettings()
  const toast = useToast()
  const {
    data: apps,
    loading,
    refresh
  } = useCachedResource<InstalledApp[]>('tool:uninstaller', () =>
    window.toolApi.invoke<InstalledApp[]>(UNINSTALLER.list)
  )

  const [query, setQuery] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('size')
  const [sortDesc, setSortDesc] = useState(true)

  const [uninstallTarget, setUninstallTarget] = useState<InstalledApp | null>(null)
  const [uninstalling, setUninstalling] = useState(false)

  const [leftoverAppId, setLeftoverAppId] = useState<string | null>(null)
  const [leftoverLoading, setLeftoverLoading] = useState(false)
  const [leftoverData, setLeftoverData] = useState<LeftoverScanResult | null>(null)
  const [selectedFiles, setSelectedFiles] = useState<Set<string>>(new Set())
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set())
  const [cleanupConfirmOpen, setCleanupConfirmOpen] = useState(false)
  const [cleaning, setCleaning] = useState(false)

  const filtered = useMemo(() => {
    const list = apps ?? []
    const q = query.trim().toLowerCase()
    const matched = q
      ? list.filter(
          (a) => a.name.toLowerCase().includes(q) || (a.publisher ?? '').toLowerCase().includes(q)
        )
      : list
    const sorted = [...matched].sort((a, b) => {
      const cmp = sortKey === 'size' ? a.size - b.size : a.name.localeCompare(b.name)
      return sortDesc ? -cmp : cmp
    })
    return sorted
  }, [apps, query, sortKey, sortDesc])

  const toggleSort = (key: SortKey): void => {
    if (sortKey === key) {
      setSortDesc((d) => !d)
    } else {
      setSortKey(key)
      setSortDesc(key === 'size')
    }
  }

  const requestUninstall = (app: InstalledApp): void => {
    if (settings.confirmBeforeDelete) setUninstallTarget(app)
    else void doUninstall(app)
  }

  const doUninstall = async (app: InstalledApp): Promise<void> => {
    setUninstalling(true)
    const res = await window.toolApi.invoke<UninstallRunResult>(UNINSTALLER.run, app)
    setUninstalling(false)
    setUninstallTarget(null)
    toast(
      res.ok ? 'success' : 'error',
      res.ok
        ? `Launched the uninstaller for ${app.name}. Refresh once it finishes.`
        : `Couldn't uninstall ${app.name}: ${res.error ?? 'Unknown error'}`
    )
  }

  const toggleLeftovers = async (app: InstalledApp): Promise<void> => {
    if (leftoverAppId === app.id) {
      setLeftoverAppId(null)
      return
    }
    setLeftoverAppId(app.id)
    setLeftoverData(null)
    setSelectedFiles(new Set())
    setSelectedKeys(new Set())
    setLeftoverLoading(true)
    const result = await window.toolApi.invoke<LeftoverScanResult>(UNINSTALLER.leftovers, app)
    setLeftoverData(result)
    setSelectedFiles(new Set(result.files.map((f) => f.path)))
    setSelectedKeys(new Set(result.registryKeys))
    setLeftoverLoading(false)
  }

  const toggleFile = (path: string): void =>
    setSelectedFiles((cur) => {
      const next = new Set(cur)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })

  const toggleKey = (key: string): void =>
    setSelectedKeys((cur) => {
      const next = new Set(cur)
      next.has(key) ? next.delete(key) : next.add(key)
      return next
    })

  const selectedFileSize = useMemo(
    () =>
      (leftoverData?.files ?? [])
        .filter((f) => selectedFiles.has(f.path))
        .reduce((s, f) => s + f.size, 0),
    [leftoverData, selectedFiles]
  )
  const selectedCount = selectedFiles.size + selectedKeys.size

  const requestCleanup = (): void => {
    if (settings.confirmBeforeDelete) setCleanupConfirmOpen(true)
    else void runCleanup()
  }

  const runCleanup = async (): Promise<void> => {
    if (!leftoverData) return
    setCleaning(true)
    const filePaths = leftoverData.files.filter((f) => selectedFiles.has(f.path)).map((f) => f.path)
    const keyPaths = leftoverData.registryKeys.filter((k) => selectedKeys.has(k))

    const emptyDeleteResult: DeleteResult = { reclaimed: 0, removed: 0, failed: [] }
    const [fileRes, keyRes] = await Promise.all([
      filePaths.length ? window.api.deletePaths(filePaths, settings.deleteMode) : Promise.resolve(emptyDeleteResult),
      keyPaths.length
        ? window.toolApi.invoke<UninstallRunResult>(UNINSTALLER.removeRegistryKeys, keyPaths)
        : Promise.resolve<UninstallRunResult>({ ok: true })
    ])

    setCleaning(false)
    setCleanupConfirmOpen(false)

    const parts: string[] = []
    if (filePaths.length) parts.push(`freed ${formatBytes(fileRes.reclaimed)}`)
    if (keyPaths.length && keyRes.ok) {
      parts.push(`removed ${keyPaths.length} registry key${keyPaths.length === 1 ? '' : 's'}`)
    }
    const failedFilePaths = new Set(fileRes.failed.map((f) => f.path))
    toast(
      failedFilePaths.size || !keyRes.ok ? 'info' : 'success',
      `${parts.join(', ') || 'Nothing removed'}${
        failedFilePaths.size ? ` · ${failedFilePaths.size} file(s) skipped` : ''
      }${!keyRes.ok ? ` · registry cleanup failed: ${keyRes.error ?? 'unknown error'}` : ''}`
    )

    setLeftoverData((cur) =>
      cur
        ? {
            files: cur.files.filter((f) => !selectedFiles.has(f.path) || failedFilePaths.has(f.path)),
            registryKeys: !keyRes.ok ? cur.registryKeys : cur.registryKeys.filter((k) => !selectedKeys.has(k))
          }
        : cur
    )
    setSelectedFiles(new Set())
    setSelectedKeys(new Set())
  }

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Uninstaller"
        subtitle="List installed programs, uninstall them, and hunt down the files and registry keys they leave behind."
        actions={
          <button className="btn-primary" onClick={() => void refresh()} disabled={loading}>
            {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        }
      />

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg bg-film/5 px-3 py-2">
          <Search size={14} className="text-ink-faint" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name or publisher…"
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
          />
        </div>
        <button
          onClick={() => toggleSort('name')}
          className={clsx(
            'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors',
            sortKey === 'name' ? 'bg-accent/15 text-accent' : 'bg-film/5 text-ink-muted hover:bg-film/10'
          )}
        >
          <ArrowUpDown size={14} />
          Name
        </button>
        <button
          onClick={() => toggleSort('size')}
          className={clsx(
            'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors',
            sortKey === 'size' ? 'bg-accent/15 text-accent' : 'bg-film/5 text-ink-muted hover:bg-film/10'
          )}
        >
          <ArrowUpDown size={14} />
          Size
        </button>
        <div className="text-xs text-ink-faint">{filtered.length} apps</div>
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {loading && !apps && (
          <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
            <Loader2 size={24} className="mb-2 animate-spin text-accent" />
            Reading installed programs…
          </div>
        )}

        {!loading && filtered.length === 0 && (
          <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
            No installed programs matched.
          </div>
        )}

        {filtered.length > 0 && (
          <div className="space-y-1.5">
            {filtered.map((app, i) => {
              const expanded = leftoverAppId === app.id
              return (
                <motion.div
                  key={app.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.015, 0.3) }}
                  className="rounded-xl border border-film/5 bg-base-700/40"
                >
                  <div className="flex items-center gap-3 p-3">
                    <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/10 text-accent">
                      <PackageMinus size={16} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">
                        {app.name}
                        {app.uwp && (
                          <span className="ml-2 rounded-md bg-film/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-faint">
                            UWP
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-ink-faint">
                        {[app.publisher, app.version].filter(Boolean).join(' · ') || app.location || '—'}
                      </p>
                    </div>
                    <span className="w-24 shrink-0 text-right font-semibold text-ink">
                      {app.uwp && app.size === 0 ? 'Unknown' : formatBytes(app.size)}
                    </span>
                    {app.location && (
                      <button
                        className="no-drag grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-film/10 hover:text-ink"
                        onClick={() => window.api.revealPath(app.location as string)}
                        title="Reveal install folder"
                      >
                        <ExternalLink size={15} />
                      </button>
                    )}
                    <button
                      className={clsx(
                        'flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors',
                        expanded ? 'bg-accent/15 text-accent' : 'bg-film/5 text-ink-muted hover:bg-film/10'
                      )}
                      onClick={() => void toggleLeftovers(app)}
                    >
                      <FileSearch size={14} />
                      Find leftovers
                      {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>
                    <button className="btn-danger" onClick={() => requestUninstall(app)}>
                      <Trash2 size={14} />
                      Uninstall
                    </button>
                  </div>

                  {expanded && (
                    <div className="border-t border-film/5 p-3">
                      {leftoverLoading && (
                        <div className="flex items-center gap-2 py-4 text-sm text-ink-muted">
                          <Loader2 size={15} className="animate-spin text-accent" />
                          Searching for residual files and registry keys…
                        </div>
                      )}

                      {!leftoverLoading && leftoverData && (
                        <>
                          {leftoverData.files.length === 0 && leftoverData.registryKeys.length === 0 ? (
                            <p className="py-2 text-sm text-ink-muted">
                              No residual files or registry keys found.
                            </p>
                          ) : (
                            <div className="space-y-3">
                              {leftoverData.files.length > 0 && (
                                <div>
                                  <p className="mb-1.5 text-xs font-semibold uppercase text-ink-faint">
                                    Residual files
                                  </p>
                                  <div className="space-y-1">
                                    {leftoverData.files.map((f) => (
                                      <label
                                        key={f.path}
                                        className="flex cursor-pointer items-center gap-2.5 rounded-lg bg-base-800/60 px-2.5 py-1.5 text-xs"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={selectedFiles.has(f.path)}
                                          onChange={() => toggleFile(f.path)}
                                          className="accent-accent"
                                        />
                                        <span className="min-w-0 flex-1 truncate text-ink-muted">{f.path}</span>
                                        <span className="shrink-0 font-medium text-ink">{formatBytes(f.size)}</span>
                                      </label>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {leftoverData.registryKeys.length > 0 && (
                                <div>
                                  <p className="mb-1.5 text-xs font-semibold uppercase text-ink-faint">
                                    Registry keys
                                  </p>
                                  <div className="space-y-1">
                                    {leftoverData.registryKeys.map((k) => (
                                      <label
                                        key={k}
                                        className="flex cursor-pointer items-center gap-2.5 rounded-lg bg-base-800/60 px-2.5 py-1.5 text-xs"
                                      >
                                        <input
                                          type="checkbox"
                                          checked={selectedKeys.has(k)}
                                          onChange={() => toggleKey(k)}
                                          className="accent-accent"
                                        />
                                        <span className="min-w-0 flex-1 truncate text-ink-muted">{k}</span>
                                      </label>
                                    ))}
                                  </div>
                                </div>
                              )}

                              <div className="flex justify-end">
                                <button
                                  className="btn-danger"
                                  disabled={selectedCount === 0 || cleaning}
                                  onClick={requestCleanup}
                                >
                                  <Trash2 size={14} />
                                  Clean up {selectedCount > 0 ? `(${selectedCount})` : ''}
                                  {selectedFileSize > 0 ? ` · ${formatBytes(selectedFileSize)}` : ''}
                                </button>
                              </div>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </motion.div>
              )
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={uninstallTarget !== null}
        title={`Uninstall ${uninstallTarget?.name ?? ''}?`}
        lines={
          uninstallTarget
            ? [[uninstallTarget.publisher, uninstallTarget.version].filter(Boolean).join(' · ') || 'Unknown publisher']
            : []
        }
        sizeLabel={uninstallTarget ? formatBytes(uninstallTarget.size) : '0 B'}
        mode="permanent"
        busy={uninstalling}
        onCancel={() => setUninstallTarget(null)}
        onConfirm={() => uninstallTarget && void doUninstall(uninstallTarget)}
      />

      <ConfirmDialog
        open={cleanupConfirmOpen}
        title={`Remove ${selectedCount} leftover item${selectedCount === 1 ? '' : 's'}?`}
        lines={[
          ...(leftoverData?.files ?? []).filter((f) => selectedFiles.has(f.path)).map((f) => f.path),
          ...(leftoverData?.registryKeys ?? []).filter((k) => selectedKeys.has(k))
        ]}
        sizeLabel={formatBytes(selectedFileSize)}
        mode={settings.deleteMode}
        busy={cleaning}
        onCancel={() => setCleanupConfirmOpen(false)}
        onConfirm={() => void runCleanup()}
      />
    </div>
  )
}
