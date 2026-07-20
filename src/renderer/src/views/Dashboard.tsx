import { motion } from 'framer-motion'
import { HardDrive, Sparkles, ArrowRight, Gauge } from 'lucide-react'
import type { DriveInfo, Suggestion } from '@shared/types'
import { DonutChart } from '../components/DonutChart'
import { PageHeader } from '../components/PageHeader'
import { formatBytes } from '../lib/format'
import { iconFor } from '../lib/icons'
import { useCachedResource } from '../lib/store'
import type { ViewId } from '../components/Sidebar'

interface DashboardProps {
  onNavigate: (id: ViewId) => void
}

/**
 * Landing view: per-drive usage gauges, an at-a-glance reclaimable-space total,
 * and the top cleanup suggestions. Everything loads asynchronously with
 * animated entrances so the window paints instantly.
 */
export function Dashboard({ onNavigate }: DashboardProps): JSX.Element {
  // Shared cache keys: 'drives' is reused by Large Files, 'suggestions' by the
  // Suggestions view — so these load once per session and survive tab switches.
  const { data: drives } = useCachedResource<DriveInfo[]>('drives', () => window.api.getDrives())
  const { data: suggestions } = useCachedResource<Suggestion[]>('suggestions', () =>
    window.api.getSuggestions()
  )

  const reclaimable = (suggestions ?? []).reduce((s, x) => s + x.size, 0)

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto pr-1">
      <PageHeader
        title="Storage Overview"
        subtitle="Monitor your drives and reclaim space in a couple of clicks."
      />

      {/* Drives */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {drives === undefined
          ? Array.from({ length: 2 }).map((_, i) => <DriveSkeleton key={i} />)
          : drives.map((d, i) => {
              const used = d.total > 0 ? d.used / d.total : 0
              return (
                <motion.div
                  key={d.letter}
                  className="card flex items-center gap-5 p-5"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.06 }}
                >
                  <DonutChart
                    fraction={used}
                    size={128}
                    thickness={12}
                    sublabel={`${formatBytes(d.free)} free`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <HardDrive size={16} className="text-accent" />
                      <span className="font-semibold text-ink">
                        {d.letter} {d.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-faint">{d.fileSystem}</p>
                    <div className="mt-3 space-y-1 text-sm">
                      <Row label="Used" value={formatBytes(d.used)} />
                      <Row label="Free" value={formatBytes(d.free)} />
                      <Row label="Total" value={formatBytes(d.total)} strong />
                    </div>
                  </div>
                </motion.div>
              )
            })}
      </section>

      {/* Reclaimable summary */}
      <motion.div
        className="card relative overflow-hidden p-5"
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
      >
        <div className="absolute inset-0 bg-radial-fade" />
        <div className="relative flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-accent/15 text-accent">
              <Gauge size={24} />
            </div>
            <div>
              <p className="text-sm text-ink-muted">Reclaimable right now</p>
              <p className="text-3xl font-bold text-ink">
                {suggestions === undefined ? '—' : formatBytes(reclaimable)}
              </p>
            </div>
          </div>
          <button className="btn-primary" onClick={() => onNavigate('suggestions')}>
            <Sparkles size={16} />
            Review &amp; Clean
          </button>
        </div>
      </motion.div>

      {/* Top suggestions */}
      <section className="space-y-2 pb-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-muted">
            Top Suggestions
          </h2>
          <button
            className="flex items-center gap-1 text-xs text-accent hover:underline"
            onClick={() => onNavigate('suggestions')}
          >
            View all <ArrowRight size={13} />
          </button>
        </div>

        {suggestions === undefined ? (
          <DriveSkeleton />
        ) : suggestions.length === 0 ? (
          <div className="card p-6 text-center text-sm text-ink-muted">
            Nothing to clean — your storage is tidy. 🎉
          </div>
        ) : (
          suggestions.slice(0, 3).map((s, i) => {
            const Icon = iconFor(s.icon)
            const color =
              s.severity === 'high' ? 'text-danger' : s.severity === 'medium' ? 'text-warn' : 'text-good'
            return (
              <motion.button
                key={s.id}
                className="card flex w-full items-center gap-4 p-4 text-left transition-colors hover:border-accent/30"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.2 + i * 0.05 }}
                onClick={() =>
                  onNavigate(s.action.type === 'view' ? (s.action.target as ViewId) : 'suggestions')
                }
              >
                <div className={`grid h-10 w-10 place-items-center rounded-xl bg-white/5 ${color}`}>
                  <Icon size={19} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{s.title}</p>
                  <p className="truncate text-xs text-ink-muted">{s.detail}</p>
                </div>
                {s.size > 0 && (
                  <span className="shrink-0 font-semibold text-good">{formatBytes(s.size)}</span>
                )}
              </motion.button>
            )
          })
        )}
      </section>
    </div>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }): JSX.Element {
  return (
    <div className="flex items-center justify-between">
      <span className="text-ink-muted">{label}</span>
      <span className={strong ? 'font-semibold text-ink' : 'text-ink'}>{value}</span>
    </div>
  )
}

function DriveSkeleton(): JSX.Element {
  return (
    <div className="card relative flex items-center gap-5 overflow-hidden p-5">
      <div className="h-32 w-32 rounded-full bg-white/5" />
      <div className="flex-1 space-y-2">
        <div className="h-3 w-28 rounded bg-white/5" />
        <div className="h-2 w-full rounded bg-white/5" />
        <div className="h-2 w-3/4 rounded bg-white/5" />
      </div>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/5 to-transparent" />
    </div>
  )
}
