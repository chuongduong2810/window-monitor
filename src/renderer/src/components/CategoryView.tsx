import { useEffect, useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { RefreshCw, Sparkles, FolderOpen, Check } from 'lucide-react'
import clsx from 'clsx'
import type { CleanupCategory } from '@shared/types'
import { PageHeader } from './PageHeader'
import { ProgressBar } from './ProgressBar'
import { ConfirmDialog } from './ConfirmDialog'
import { iconFor } from '../lib/icons'
import { formatBytes } from '../lib/format'
import { useCachedResource, useScanCache, useSettings, useToast } from '../lib/store'

interface CategoryViewProps {
  title: string
  subtitle: string
  /** Stable cache key so results survive tab switches (e.g. "temp"). */
  cacheKey: string
  /** Loader returning the categories this view manages. */
  load: () => Promise<CleanupCategory[]>
}

/**
 * Generic "scan → select → clean" view shared by Temp, App Caches and Dev
 * Caches. Results are cached by {@link CategoryViewProps.cacheKey} so switching
 * tabs restores them instantly instead of re-scanning; a manual Rescan (or any
 * cleanup, which changes the disk) refreshes them. Categories with content are
 * pre-selected; empty ones are disabled.
 */
export function CategoryView({ title, subtitle, cacheKey, load }: CategoryViewProps): JSX.Element {
  const { settings } = useSettings()
  const toast = useToast()
  const cache = useScanCache()
  const { data, loading: scanning, refresh } = useCachedResource<CleanupCategory[]>(cacheKey, load)
  const categories = useMemo(() => data ?? [], [data])
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  // Default selection: everything that actually holds data. Re-derived whenever
  // a fresh scan replaces the category list.
  useEffect(() => {
    setSelected(new Set(categories.filter((c) => c.size > 0).map((c) => c.id)))
  }, [categories])

  const selectedCats = useMemo(
    () => categories.filter((c) => selected.has(c.id)),
    [categories, selected]
  )
  const selectedSize = selectedCats.reduce((s, c) => s + c.size, 0)
  const maxSize = Math.max(1, ...categories.map((c) => c.size))

  const toggle = (id: string): void =>
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const runClean = async (): Promise<void> => {
    setBusy(true)
    let reclaimed = 0
    let failures = 0
    for (const cat of selectedCats) {
      const res = await window.api.cleanCategory(cat.id, settings.deleteMode)
      reclaimed += res.reclaimed
      failures += res.failed.length
    }
    setBusy(false)
    setConfirmOpen(false)
    toast(
      failures ? 'info' : 'success',
      `Reclaimed ${formatBytes(reclaimed)}${failures ? ` · ${failures} item(s) in use skipped` : ''}`
    )
    // The disk changed — invalidate every cached scan, then refresh this view.
    cache.clearAll()
    refresh()
  }

  /** Open the confirm dialog, or clean straight away if confirmation is off. */
  const requestClean = (): void => {
    if (settings.confirmBeforeDelete) setConfirmOpen(true)
    else runClean()
  }

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          <>
            <button className="btn-ghost" onClick={refresh} disabled={scanning || busy}>
              <RefreshCw size={15} className={scanning ? 'animate-spin' : ''} />
              Rescan
            </button>
            <button
              className="btn-primary"
              disabled={selectedSize === 0 || scanning || busy}
              onClick={requestClean}
            >
              <Sparkles size={15} />
              Clean {selectedSize > 0 ? formatBytes(selectedSize) : ''}
            </button>
          </>
        }
      />

      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        {scanning
          ? Array.from({ length: 4 }).map((_, i) => <SkeletonRow key={i} />)
          : categories.map((cat, i) => {
              const Icon = iconFor(cat.icon)
              const empty = cat.size === 0
              const isSelected = selected.has(cat.id)
              return (
                <motion.div
                  key={cat.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className={clsx(
                    'card group flex items-center gap-4 p-4 transition-colors',
                    !empty && 'cursor-pointer hover:border-accent/30',
                    isSelected && !empty && 'ring-1 ring-accent/40'
                  )}
                  onClick={() => !empty && toggle(cat.id)}
                >
                  <div
                    className={clsx(
                      'grid h-11 w-11 shrink-0 place-items-center rounded-xl',
                      empty ? 'bg-white/5 text-ink-faint' : 'bg-accent/15 text-accent'
                    )}
                  >
                    <Icon size={20} />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-medium text-ink">{cat.name}</span>
                      {cat.safe && (
                        <span className="rounded-md bg-good/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-good">
                          Safe
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-ink-muted">{cat.description}</p>
                    <div className="mt-2 max-w-md">
                      <ProgressBar
                        fraction={cat.size / maxSize}
                        color={empty ? 'bg-white/10' : 'bg-accent'}
                      />
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className={clsx('font-semibold', empty ? 'text-ink-faint' : 'text-ink')}>
                      {empty ? 'Clean' : formatBytes(cat.size)}
                    </span>
                    <span className="text-[11px] text-ink-faint">
                      {cat.fileCount.toLocaleString()} files
                    </span>
                  </div>

                  <button
                    className="no-drag grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-faint opacity-0 transition-all hover:bg-white/10 hover:text-ink group-hover:opacity-100"
                    onClick={(e) => {
                      e.stopPropagation()
                      const dir = cat.locations.find((l) => l.exists)?.path
                      if (dir) window.api.openPath(dir)
                    }}
                    title="Open folder"
                  >
                    <FolderOpen size={15} />
                  </button>

                  {!empty && (
                    <div
                      className={clsx(
                        'grid h-6 w-6 shrink-0 place-items-center rounded-md border transition-colors',
                        isSelected
                          ? 'border-accent bg-accent text-white'
                          : 'border-white/15 text-transparent'
                      )}
                    >
                      <Check size={14} />
                    </div>
                  )}
                </motion.div>
              )
            })}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`Clean ${selectedCats.length} categor${selectedCats.length === 1 ? 'y' : 'ies'}?`}
        lines={selectedCats.map((c) => `${c.name} — ${formatBytes(c.size)} (${c.fileCount.toLocaleString()} files)`)}
        sizeLabel={formatBytes(selectedSize)}
        mode={settings.deleteMode}
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={runClean}
      />
    </div>
  )
}

/** Shimmering placeholder row shown while a scan is in progress. */
function SkeletonRow(): JSX.Element {
  return (
    <div className="card relative flex items-center gap-4 overflow-hidden p-4">
      <div className="h-11 w-11 rounded-xl bg-white/5" />
      <div className="flex-1 space-y-2">
        <div className="h-3 w-40 rounded bg-white/5" />
        <div className="h-2 w-full max-w-md rounded bg-white/5" />
      </div>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/5 to-transparent" />
    </div>
  )
}
