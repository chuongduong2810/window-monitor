import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import {
  FileSearch,
  Search,
  FolderSearch,
  FolderOpen,
  Trash2,
  ExternalLink,
  Loader2,
  FileBox
} from 'lucide-react'
import clsx from 'clsx'
import type { DriveInfo, LargeFile } from '@shared/types'
import { PageHeader } from '../components/PageHeader'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { formatBytes, formatDate } from '../lib/format'
import { useCachedResource, useScanCache, useSettings, useToast } from '../lib/store'

/** Cached large-file scan: results plus the params that produced them. */
interface LargeFilesCache {
  files: LargeFile[]
  root: string
  threshold: number
}

const THRESHOLDS = [
  { label: '50 MB', value: 50 * 1024 * 1024 },
  { label: '100 MB', value: 100 * 1024 * 1024 },
  { label: '500 MB', value: 500 * 1024 * 1024 },
  { label: '1 GB', value: 1024 * 1024 * 1024 }
]

/**
 * Large-file finder. The user picks a root drive and size threshold, runs a
 * live-progress scan, then selects files to delete. Deletion honors the app's
 * delete mode and is always confirmed.
 */
export function LargeFilesView(): JSX.Element {
  const { settings } = useSettings()
  const toast = useToast()
  const cache = useScanCache()
  // Drives are shared (also loaded by the Dashboard); the previous scan and its
  // params are restored from cache so leaving and returning keeps the results.
  const { data: drives } = useCachedResource<DriveInfo[]>('drives', () => window.api.getDrives())
  const prev = cache.get<LargeFilesCache>('large-files')
  const [root, setRoot] = useState<string>(prev?.root ?? '')
  const [threshold, setThreshold] = useState<number>(prev?.threshold ?? settings.largeFileThreshold)
  const [files, setFiles] = useState<LargeFile[] | null>(prev?.files ?? null)
  const [scanning, setScanning] = useState(false)
  const [progress, setProgress] = useState<{ scanned: number; current: string } | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  // Default the root to the first drive once drives are known (if not already set).
  useEffect(() => {
    if (!root && drives && drives.length) setRoot(`${drives[0].letter}\\`)
  }, [drives, root])

  // Subscribe to live scan-progress events.
  useEffect(() => window.api.onLargeFilesProgress((p) => setProgress(p)), [])

  // Subscribe to matches streamed during a scan, so results appear live. Keep
  // the list sorted (largest first) and capped for a responsive UI.
  useEffect(
    () =>
      window.api.onLargeFilesFound((batch) => {
        setFiles((prev) => {
          const merged = [...(prev ?? []), ...batch]
          merged.sort((a, b) => b.size - a.size)
          return merged.slice(0, 200)
        })
      }),
    []
  )

  const scan = async (): Promise<void> => {
    if (!root) return
    setScanning(true)
    setProgress({ scanned: 0, current: root })
    setFiles([]) // empty (not null) so live results render instead of the "ready" state
    setSelected(new Set())
    const result = await window.api.scanLargeFiles(root, threshold)
    setFiles(result)
    cache.set('large-files', { files: result, root, threshold })
    setScanning(false)
    setProgress(null)
  }

  /** Pick an arbitrary folder to scan via the native dialog. */
  const browse = async (): Promise<void> => {
    const folder = await window.api.pickFolder()
    if (folder) setRoot(folder)
  }

  const selectedFiles = useMemo(
    () => (files ?? []).filter((f) => selected.has(f.path)),
    [files, selected]
  )
  const selectedSize = selectedFiles.reduce((s, f) => s + f.size, 0)

  const toggle = (path: string): void =>
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(path) ? next.delete(path) : next.add(path)
      return next
    })

  const runDelete = async (): Promise<void> => {
    setBusy(true)
    const res = await window.api.deletePaths(
      selectedFiles.map((f) => f.path),
      settings.deleteMode
    )
    setBusy(false)
    setConfirmOpen(false)
    toast(
      res.failed.length ? 'info' : 'success',
      `Reclaimed ${formatBytes(res.reclaimed)}${res.failed.length ? ` · ${res.failed.length} skipped` : ''}`
    )
    const remaining = (files ?? []).filter((f) => !selected.has(f.path))
    setFiles(remaining)
    setSelected(new Set())
    // Disk changed: invalidate other views' caches, but keep this list current.
    cache.clearAll()
    cache.set('large-files', { files: remaining, root, threshold })
  }

  /** Open the confirm dialog, or delete straight away if confirmation is off. */
  const requestDelete = (): void => {
    if (settings.confirmBeforeDelete) setConfirmOpen(true)
    else runDelete()
  }

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Large Files"
        subtitle="Find the biggest files eating your disk and remove what you don't need."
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

      {/* Controls */}
      <div className="card flex flex-wrap items-center gap-4 p-4">
        <div className="flex items-center gap-2">
          <FolderSearch size={16} className="text-ink-muted" />
          <span className="text-sm text-ink-muted">Drive</span>
          <div className="flex gap-1">
            {(drives ?? []).map((d) => (
              <button
                key={d.letter}
                onClick={() => setRoot(`${d.letter}\\`)}
                className={clsx(
                  'rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors',
                  root === `${d.letter}\\`
                    ? 'bg-accent text-white'
                    : 'bg-film/5 text-ink-muted hover:bg-film/10'
                )}
              >
                {d.letter}
              </button>
            ))}
            <button
              onClick={browse}
              className="flex items-center gap-1.5 rounded-lg bg-film/5 px-2.5 py-1.5 text-sm font-medium text-ink-muted transition-colors hover:bg-film/10"
              title="Choose a folder to scan"
            >
              <FolderOpen size={14} />
              Browse…
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-ink-muted">Min size</span>
          <div className="flex gap-1">
            {THRESHOLDS.map((t) => (
              <button
                key={t.value}
                onClick={() => setThreshold(t.value)}
                className={clsx(
                  'rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors',
                  threshold === t.value
                    ? 'bg-accent text-white'
                    : 'bg-film/5 text-ink-muted hover:bg-film/10'
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <button className="btn-primary ml-auto" onClick={scan} disabled={scanning || !root}>
          {scanning ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
          {scanning ? 'Scanning…' : 'Scan'}
        </button>

        {root && (
          <div className="w-full truncate text-xs text-ink-faint">
            Scanning target: <span className="text-ink-muted">{root}</span>
          </div>
        )}
      </div>

      {/* Progress / results */}
      <div className="flex-1 overflow-y-auto pr-1">
        {scanning && (
          <div className="card flex items-center gap-3 p-4 text-sm text-ink-muted">
            <Loader2 size={16} className="animate-spin text-accent" />
            <span>
              Scanned {progress?.scanned.toLocaleString() ?? 0} files…
            </span>
            <span className="truncate text-ink-faint">{progress?.current}</span>
          </div>
        )}

        {!scanning && files === null && (
          <EmptyState
            icon={<FileSearch size={30} />}
            title="Ready to scan"
            body="Pick a drive and size threshold, then hit Scan to find your largest files."
          />
        )}

        {!scanning && files?.length === 0 && (
          <EmptyState
            icon={<FileBox size={30} />}
            title="No large files found"
            body="Nothing on this drive exceeds the selected threshold."
          />
        )}

        {files && files.length > 0 && (
          <div className={clsx('space-y-1.5', scanning && 'mt-2')}>
            {files.map((f, i) => {
              const isSelected = selected.has(f.path)
              return (
                <motion.div
                  key={f.path}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.015, 0.3) }}
                  onClick={() => toggle(f.path)}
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
                  <div className="w-14 shrink-0 text-center">
                    <span className="rounded-md bg-film/5 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-muted">
                      {f.ext || 'file'}
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-ink">{f.name}</p>
                    <p className="truncate text-xs text-ink-faint">{f.path}</p>
                  </div>
                  <span className="shrink-0 text-xs text-ink-faint">{formatDate(f.modified)}</span>
                  <span className="w-20 shrink-0 text-right font-semibold text-ink">
                    {formatBytes(f.size)}
                  </span>
                  <button
                    className="no-drag grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-faint opacity-0 transition-all hover:bg-film/10 hover:text-ink group-hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation()
                      window.api.revealPath(f.path)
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
        title={`Delete ${selectedFiles.length} file${selectedFiles.length === 1 ? '' : 's'}?`}
        lines={selectedFiles.map((f) => `${f.name} — ${formatBytes(f.size)}`)}
        sizeLabel={formatBytes(selectedSize)}
        mode={settings.deleteMode}
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={runDelete}
      />
    </div>
  )
}

function EmptyState({
  icon,
  title,
  body
}: {
  icon: React.ReactNode
  title: string
  body: string
}): JSX.Element {
  return (
    <div className="card grid place-items-center p-12 text-center">
      <div className="grid h-16 w-16 place-items-center rounded-2xl bg-accent/10 text-accent">
        {icon}
      </div>
      <h3 className="mt-4 font-semibold text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">{body}</p>
    </div>
  )
}
