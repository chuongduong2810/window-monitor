import { useState } from 'react'
import { motion } from 'framer-motion'
import { RefreshCw, Sparkles, ArrowRight, PartyPopper } from 'lucide-react'
import clsx from 'clsx'
import type { Suggestion } from '@shared/types'
import { PageHeader } from '../components/PageHeader'
import { ConfirmDialog } from '../components/ConfirmDialog'
import { formatBytes } from '../lib/format'
import { iconFor } from '../lib/icons'
import { useCachedResource, useScanCache, useSettings, useToast } from '../lib/store'
import type { ViewId } from '../components/Sidebar'

interface SuggestionsViewProps {
  onNavigate: (id: ViewId) => void
}

const SEVERITY: Record<Suggestion['severity'], { ring: string; text: string; label: string }> = {
  high: { ring: 'ring-danger/40', text: 'text-danger', label: 'High impact' },
  medium: { ring: 'ring-warn/40', text: 'text-warn', label: 'Medium' },
  low: { ring: 'ring-good/40', text: 'text-good', label: 'Low' }
}

/**
 * Smart recommendations view. Lists safe-to-clean opportunities ranked by
 * impact; each can be cleaned in place (category actions, confirmed) or routes
 * to the relevant view (e.g. the large-file finder for a low-disk warning).
 */
export function SuggestionsView({ onNavigate }: SuggestionsViewProps): JSX.Element {
  const { settings } = useSettings()
  const toast = useToast()
  const cache = useScanCache()
  // Shares the 'suggestions' cache with the Dashboard, so switching tabs never
  // re-scans; a manual Refresh or any cleanup re-runs it.
  const {
    data: suggestions,
    loading: scanning,
    refresh
  } = useCachedResource<Suggestion[]>('suggestions', () => window.api.getSuggestions())
  const [active, setActive] = useState<Suggestion | null>(null)
  const [busy, setBusy] = useState(false)

  const act = (s: Suggestion): void => {
    if (s.action.type === 'view') {
      onNavigate(s.action.target as ViewId)
    } else if (settings.confirmBeforeDelete) {
      setActive(s)
    } else {
      cleanCategory(s)
    }
  }

  /** Clean a category suggestion and report the result. */
  const cleanCategory = async (s: Suggestion): Promise<void> => {
    setBusy(true)
    const res = await window.api.cleanCategory(s.action.target, settings.deleteMode)
    setBusy(false)
    setActive(null)
    toast(
      res.failed.length ? 'info' : 'success',
      `Reclaimed ${formatBytes(res.reclaimed)}${res.failed.length ? ` · ${res.failed.length} skipped` : ''}`
    )
    // Disk changed — drop all cached scans, then refresh this list.
    cache.clearAll()
    refresh()
  }

  const total = (suggestions ?? []).reduce((s, x) => s + x.size, 0)

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Smart Suggestions"
        subtitle={
          suggestions && suggestions.length > 0
            ? `${formatBytes(total)} of safe cleanup opportunities found.`
            : 'Personalized, safe recommendations to free up space.'
        }
        actions={
          <button className="btn-ghost" onClick={refresh} disabled={scanning}>
            <RefreshCw size={15} className={scanning ? 'animate-spin' : ''} />
            Refresh
          </button>
        }
      />

      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        {scanning ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="card relative h-[74px] overflow-hidden p-4">
              <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/5 to-transparent" />
            </div>
          ))
        ) : suggestions && suggestions.length === 0 ? (
          <div className="card grid place-items-center p-12 text-center">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-good/10 text-good">
              <PartyPopper size={30} />
            </div>
            <h3 className="mt-4 font-semibold text-ink">All clear!</h3>
            <p className="mt-1 max-w-sm text-sm text-ink-muted">
              No significant cleanup opportunities right now. Check back after a week of use.
            </p>
          </div>
        ) : (
          suggestions?.map((s, i) => {
            const Icon = iconFor(s.icon)
            const sev = SEVERITY[s.severity]
            return (
              <motion.div
                key={s.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05 }}
                className={clsx('card flex items-center gap-4 p-4 ring-1', sev.ring)}
              >
                <div className={clsx('grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white/5', sev.text)}>
                  <Icon size={20} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium text-ink">{s.title}</span>
                    <span className={clsx('text-[10px] font-semibold uppercase tracking-wide', sev.text)}>
                      {sev.label}
                    </span>
                  </div>
                  <p className="truncate text-xs text-ink-muted">{s.detail}</p>
                </div>
                {s.size > 0 && (
                  <span className="shrink-0 font-semibold text-good">{formatBytes(s.size)}</span>
                )}
                <button className="btn-primary shrink-0" onClick={() => act(s)}>
                  {s.action.type === 'view' ? (
                    <>
                      Review <ArrowRight size={15} />
                    </>
                  ) : (
                    <>
                      <Sparkles size={15} /> Clean
                    </>
                  )}
                </button>
              </motion.div>
            )
          })
        )}
      </div>

      <ConfirmDialog
        open={active !== null}
        title={active?.title ?? ''}
        lines={active ? [active.detail] : []}
        sizeLabel={active ? formatBytes(active.size) : ''}
        mode={settings.deleteMode}
        busy={busy}
        onCancel={() => setActive(null)}
        onConfirm={() => active && cleanCategory(active)}
      />
    </div>
  )
}
