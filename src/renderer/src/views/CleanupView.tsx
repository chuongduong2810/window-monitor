import { useEffect, useMemo, useState } from 'react'
import { RefreshCw, Sparkles } from 'lucide-react'
import clsx from 'clsx'
import type { CleanupCategory } from '@shared/types'
import { PageHeader } from '../components/PageHeader'
import { CategoryRow, SkeletonRow } from '../components/CategoryRow'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { formatBytes } from '../lib/format'
import { useCachedResource, useScanCache, useSettings, useToast } from '../lib/store'

/** A named group of cleanup categories shown under one section header. */
interface CleanupSection {
  id: string
  label: string
  description: string
  categories: CleanupCategory[]
}

const SECTIONS = [
  { id: 'temp', label: 'Temp Files', description: 'Transient files from Windows and your apps.' },
  { id: 'caches', label: 'App Caches', description: 'Browser and Explorer caches.' },
  {
    id: 'devcaches',
    label: 'Developer Caches',
    description: 'Package-manager and build-tool caches.'
  }
] as const

/**
 * Scan every cleanup group in one pass and shape it into sections. Kept in the
 * renderer so no backend change is needed to combine the three scans.
 */
async function loadCleanup(): Promise<CleanupSection[]> {
  const [temp, caches, dev] = await Promise.all([
    window.api.scanTemp(),
    window.api.scanCaches(),
    window.api.scanDevCaches()
  ])
  const byId: Record<string, CleanupCategory[]> = { temp: [temp], caches, devcaches: dev }
  return SECTIONS.map((s) => ({ ...s, categories: byId[s.id] ?? [] }))
}

/**
 * Unified Cleanup tab. Merges Temp Files, App Caches and Developer Caches into a
 * single view with a segmented filter, grouped sections, one shared selection
 * and a single "Clean" action across every category. Results are cached
 * (key: "cleanup") so switching tabs never re-scans; a Rescan or any cleanup
 * (which changes the disk) refreshes and invalidates the other views' caches.
 */
export function CleanupView(): JSX.Element {
  const { settings } = useSettings()
  const toast = useToast()
  const cache = useScanCache()
  const { data, loading: scanning, refresh } = useCachedResource<CleanupSection[]>(
    'cleanup',
    loadCleanup
  )
  const sections = useMemo(() => data ?? [], [data])
  const allCategories = useMemo(() => sections.flatMap((s) => s.categories), [sections])

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [filter, setFilter] = useState<string>('all')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  // Default selection: every category that actually holds data.
  useEffect(() => {
    setSelected(new Set(allCategories.filter((c) => c.size > 0).map((c) => c.id)))
  }, [allCategories])

  const maxSize = Math.max(1, ...allCategories.map((c) => c.size))
  const selectedCats = useMemo(
    () => allCategories.filter((c) => selected.has(c.id)),
    [allCategories, selected]
  )
  const selectedSize = selectedCats.reduce((s, c) => s + c.size, 0)

  const sectionTotal = (s: CleanupSection): number =>
    s.categories.reduce((a, c) => a + c.size, 0)
  const grandTotal = allCategories.reduce((a, c) => a + c.size, 0)
  const visibleSections = filter === 'all' ? sections : sections.filter((s) => s.id === filter)

  const toggle = (id: string): void =>
    setSelected((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  /** Select or clear every non-empty category within one section. */
  const setSectionSelection = (section: CleanupSection, on: boolean): void =>
    setSelected((prev) => {
      const next = new Set(prev)
      for (const c of section.categories) {
        if (c.size === 0) continue
        on ? next.add(c.id) : next.delete(c.id)
      }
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
    cache.clearAll()
    refresh()
  }

  const requestClean = (): void => {
    if (settings.confirmBeforeDelete) setConfirmOpen(true)
    else runClean()
  }

  const segments = [
    { id: 'all', label: 'All', size: grandTotal },
    ...sections.map((s) => ({ id: s.id, label: s.label, size: sectionTotal(s) }))
  ]

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Cleanup"
        subtitle="Reclaim space from temporary files, app caches and developer caches."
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

      {/* Segmented filter */}
      <div className="flex flex-wrap gap-1.5">
        {segments.map((seg) => (
          <button
            key={seg.id}
            onClick={() => setFilter(seg.id)}
            className={clsx(
              'flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
              filter === seg.id
                ? 'bg-accent text-white shadow-glow'
                : 'bg-white/5 text-ink-muted hover:bg-white/10'
            )}
          >
            {seg.label}
            <span
              className={clsx(
                'rounded-md px-1.5 py-0.5 text-[10px] font-semibold',
                filter === seg.id ? 'bg-white/20 text-white' : 'bg-white/5 text-ink-faint'
              )}
            >
              {formatBytes(seg.size)}
            </span>
          </button>
        ))}
      </div>

      {/* Sections */}
      <div className="flex-1 space-y-5 overflow-y-auto pr-1">
        {scanning
          ? Array.from({ length: 4 }).map((_, i) => <SkeletonRow key={i} />)
          : visibleSections.map((section) => {
              const nonEmpty = section.categories.filter((c) => c.size > 0)
              const allOn = nonEmpty.length > 0 && nonEmpty.every((c) => selected.has(c.id))
              return (
                <section key={section.id} className="space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <div className="flex items-baseline gap-2">
                      <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
                        {section.label}
                      </h2>
                      <span className="text-xs text-ink-faint">
                        {formatBytes(sectionTotal(section))}
                      </span>
                    </div>
                    {nonEmpty.length > 0 && (
                      <button
                        className="text-xs text-accent transition-colors hover:text-accent-soft"
                        onClick={() => setSectionSelection(section, !allOn)}
                      >
                        {allOn ? 'Clear' : 'Select all'}
                      </button>
                    )}
                  </div>
                  {section.categories.map((cat, i) => (
                    <CategoryRow
                      key={cat.id}
                      category={cat}
                      selected={selected.has(cat.id)}
                      maxSize={maxSize}
                      index={i}
                      onToggle={toggle}
                    />
                  ))}
                </section>
              )
            })}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`Clean ${selectedCats.length} categor${selectedCats.length === 1 ? 'y' : 'ies'}?`}
        lines={selectedCats.map(
          (c) => `${c.name} — ${formatBytes(c.size)} (${c.fileCount.toLocaleString()} files)`
        )}
        sizeLabel={formatBytes(selectedSize)}
        mode={settings.deleteMode}
        busy={busy}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={runClean}
      />
    </div>
  )
}
