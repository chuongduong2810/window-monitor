import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  AlertTriangle,
  Loader2,
  Play,
  RefreshCw,
  RotateCw,
  Search,
  ServerCog,
  ShieldAlert,
  Square
} from 'lucide-react'
import clsx from 'clsx'
import {
  SERVICES,
  CRITICAL_SERVICES,
  type ServiceAction,
  type ServiceActionResult,
  type ServiceInfo,
  type ServiceStartupType
} from '@shared/tools/services'
import { PageHeader } from '../../components/PageHeader'
import { useScanCache, useToast } from '../../lib/store'

/** Cached service listing, keyed `tool:services`. */
interface ServicesCache {
  services: ServiceInfo[]
}

const STARTUP_TYPES: ServiceStartupType[] = ['Automatic', 'Manual', 'Disabled']

/** A mutation the user has asked for but not yet confirmed. */
type PendingAction =
  | { kind: 'action'; service: ServiceInfo; action: ServiceAction }
  | { kind: 'startup'; service: ServiceInfo; type: ServiceStartupType }

const ACTION_VERB: Record<ServiceAction, string> = {
  start: 'Start',
  stop: 'Stop',
  restart: 'Restart'
}

/** Human copy for the confirm dialog, tailored to the pending mutation. */
function describePending(pending: PendingAction): { title: string; body: string; danger: boolean } {
  if (pending.kind === 'startup') {
    return {
      title: `Set startup type to "${pending.type}"?`,
      body: `${pending.service.displayName} (${pending.service.name}) will use "Set-Service -StartupType ${pending.type}". This requires administrator rights.`,
      danger: pending.type === 'Disabled'
    }
  }
  const verb = ACTION_VERB[pending.action]
  return {
    title: `${verb} ${pending.service.displayName}?`,
    body: `Runs "${verb}-Service" on "${pending.service.name}". This requires administrator rights.`,
    danger: pending.action === 'stop'
  }
}

/**
 * Confirmation modal for a service mutation (start/stop/restart/startup
 * change). Deliberately not the shared `ConfirmDialog`, which is scoped to
 * file deletion (Recycle Bin vs. permanent wording) and doesn't fit
 * service-control copy — this mirrors its visual language instead.
 */
function ActionConfirmDialog({
  pending,
  busy,
  onCancel,
  onConfirm
}: {
  pending: PendingAction | null
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}): JSX.Element {
  const info = pending ? describePending(pending) : null
  const critical = pending ? CRITICAL_SERVICES.has(pending.service.name) : false

  return (
    <AnimatePresence>
      {pending && info && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={busy ? undefined : onCancel}
        >
          <motion.div
            className="card w-[460px] max-w-[90vw] p-6"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={clsx(
                  'grid h-10 w-10 shrink-0 place-items-center rounded-xl',
                  info.danger ? 'bg-danger/15 text-danger' : 'bg-accent/15 text-accent'
                )}
              >
                <AlertTriangle size={20} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-ink">{info.title}</h3>
                <p className="mt-1 text-sm text-ink-muted">{info.body}</p>
              </div>
            </div>

            {critical && (
              <div className="mt-4 flex items-start gap-2 rounded-xl border border-warn/30 bg-warn/10 p-3 text-xs text-warn">
                <ShieldAlert size={16} className="mt-0.5 shrink-0" />
                <span>
                  This is a core Windows service. Changing it can break system stability,
                  networking, updates, or security. Proceed only if you know what you&apos;re doing.
                </span>
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2">
              <button className="btn-ghost" onClick={onCancel} disabled={busy}>
                Cancel
              </button>
              <button
                className={info.danger ? 'btn-danger' : 'btn-primary'}
                onClick={onConfirm}
                disabled={busy}
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : <AlertTriangle size={15} />}
                {busy ? 'Working…' : 'Confirm'}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * Services-manager view — a friendlier `services.msc`. Lists every Windows
 * service with search/filter, and lets the user start/stop/restart a service
 * or change its startup type, each confirmed and run elevated. Results are
 * cached (key `tool:services`) so switching tabs never re-lists.
 */
export default function ServicesView(): JSX.Element {
  const toast = useToast()
  const cache = useScanCache()
  const prev = cache.get<ServicesCache>('tool:services')

  const [services, setServices] = useState<ServiceInfo[] | null>(prev?.services ?? null)
  const [loading, setLoading] = useState(false)
  const [search, setSearch] = useState('')
  const [stateFilter, setStateFilter] = useState('All')
  const [startupFilter, setStartupFilter] = useState('All')
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [busy, setBusy] = useState(false)

  const load = async (): Promise<void> => {
    setLoading(true)
    const result = await window.toolApi.invoke<ServiceInfo[]>(SERVICES.list)
    setServices(result)
    cache.set('tool:services', { services: result })
    setLoading(false)
  }

  // Load once on mount unless a cached listing already exists.
  useEffect(() => {
    if (!prev) void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const states = useMemo(
    () => Array.from(new Set((services ?? []).map((s) => s.state))).sort(),
    [services]
  )
  const startupModes = useMemo(
    () => Array.from(new Set((services ?? []).map((s) => s.startMode))).sort(),
    [services]
  )

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return (services ?? []).filter((s) => {
      if (stateFilter !== 'All' && s.state !== stateFilter) return false
      if (startupFilter !== 'All' && s.startMode !== startupFilter) return false
      if (!q) return true
      return (
        s.displayName.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q)
      )
    })
  }, [services, search, stateFilter, startupFilter])

  /** Apply the currently pending mutation against the backend (elevated). */
  const runPending = async (): Promise<void> => {
    if (!pending) return
    setBusy(true)
    const result =
      pending.kind === 'action'
        ? await window.toolApi.invoke<ServiceActionResult>(
            SERVICES.action,
            pending.service.name,
            pending.action
          )
        : await window.toolApi.invoke<ServiceActionResult>(
            SERVICES.startup,
            pending.service.name,
            pending.type
          )
    setBusy(false)
    setPending(null)

    if (result.ok) {
      toast(
        'success',
        pending.kind === 'action'
          ? `${pending.service.displayName}: ${ACTION_VERB[pending.action].toLowerCase()} succeeded.`
          : `${pending.service.displayName}: startup type set to ${pending.type}.`
      )
      // Optimistically reflect the change; Refresh re-syncs from the real state.
      setServices((cur) => {
        const next = (cur ?? []).map((s) => {
          if (s.name !== pending.service.name) return s
          if (pending.kind === 'startup') return { ...s, startMode: pending.type }
          if (pending.action === 'stop') return { ...s, state: 'Stopped' }
          return { ...s, state: 'Running' } // start or restart
        })
        cache.set('tool:services', { services: next })
        return next
      })
    } else {
      toast('error', result.error || 'Action failed.')
    }
  }

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Services"
        subtitle="Browse, start/stop, and configure Windows services — a friendlier services.msc."
        actions={
          <button className="btn-ghost" onClick={load} disabled={loading}>
            {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            Refresh
          </button>
        }
      />

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="flex min-w-[220px] flex-1 items-center gap-2 rounded-lg bg-film/5 px-3 py-1.5">
          <Search size={14} className="text-ink-faint" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or description…"
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
          />
        </div>
        <select
          value={stateFilter}
          onChange={(e) => setStateFilter(e.target.value)}
          className="rounded-lg bg-film/5 px-2.5 py-1.5 text-sm text-ink-muted focus:outline-none"
        >
          <option value="All">All states</option>
          {states.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={startupFilter}
          onChange={(e) => setStartupFilter(e.target.value)}
          className="rounded-lg bg-film/5 px-2.5 py-1.5 text-sm text-ink-muted focus:outline-none"
        >
          <option value="All">All startup types</option>
          {startupModes.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {services && (
          <div className="w-full text-xs text-ink-faint">
            {filtered.length} of {services.length} services
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {loading && !services && (
          <div className="card grid place-items-center gap-3 p-12 text-center text-sm text-ink-muted">
            <Loader2 size={22} className="animate-spin text-accent" />
            Loading services…
          </div>
        )}

        {!loading && services && filtered.length === 0 && (
          <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
            No services match your search/filters.
          </div>
        )}

        {!loading && services === null && (
          <div className="card grid place-items-center p-12 text-center">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-accent/10 text-accent">
              <ServerCog size={30} />
            </div>
            <h3 className="mt-4 font-semibold text-ink">No services loaded</h3>
            <p className="mt-1 max-w-sm text-sm text-ink-muted">
              Hit Refresh to list every Windows service on this machine.
            </p>
          </div>
        )}

        {filtered.length > 0 && (
          <div className="space-y-1.5">
            {filtered.map((s, i) => {
              const critical = CRITICAL_SERVICES.has(s.name)
              const running = s.state === 'Running'
              const currentStartup: ServiceStartupType = (
                STARTUP_TYPES as string[]
              ).includes(s.startMode)
                ? (s.startMode as ServiceStartupType)
                : 'Manual'

              return (
                <motion.div
                  key={s.name}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: Math.min(i * 0.01, 0.25) }}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-film/5 bg-base-700/40 p-3 transition-colors hover:bg-base-700/70"
                >
                  <div className="min-w-0 flex-[2] basis-52">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-medium text-ink">{s.displayName}</p>
                      {critical && (
                        <span title="Core Windows service" className="shrink-0 text-warn">
                          <ShieldAlert size={13} aria-label="Core Windows service" />
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-ink-faint">{s.name}</p>
                  </div>

                  <span
                    className={clsx(
                      'w-20 shrink-0 rounded-md px-2 py-0.5 text-center text-[11px] font-semibold uppercase',
                      running ? 'bg-good/15 text-good' : 'bg-film/10 text-ink-faint'
                    )}
                  >
                    {s.state}
                  </span>

                  <span className="w-24 shrink-0 truncate text-xs text-ink-muted">{s.startMode}</span>

                  <p
                    className="hidden min-w-0 flex-[3] basis-40 truncate text-xs text-ink-faint lg:block"
                    title={s.description}
                  >
                    {s.description || '—'}
                  </p>

                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    <button
                      className="no-drag grid h-8 w-8 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-film/10 hover:text-good disabled:pointer-events-none disabled:opacity-30"
                      title="Start"
                      disabled={running}
                      onClick={() => setPending({ kind: 'action', service: s, action: 'start' })}
                    >
                      <Play size={14} />
                    </button>
                    <button
                      className="no-drag grid h-8 w-8 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-film/10 hover:text-danger disabled:pointer-events-none disabled:opacity-30"
                      title="Stop"
                      disabled={!running}
                      onClick={() => setPending({ kind: 'action', service: s, action: 'stop' })}
                    >
                      <Square size={14} />
                    </button>
                    <button
                      className="no-drag grid h-8 w-8 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-film/10 hover:text-accent disabled:pointer-events-none disabled:opacity-30"
                      title="Restart"
                      disabled={!running}
                      onClick={() => setPending({ kind: 'action', service: s, action: 'restart' })}
                    >
                      <RotateCw size={14} />
                    </button>
                    <select
                      className="no-drag ml-1 rounded-lg bg-film/5 px-2 py-1.5 text-xs text-ink-muted focus:outline-none"
                      value={currentStartup}
                      title="Startup type"
                      onChange={(e) => {
                        const type = e.target.value as ServiceStartupType
                        if (type !== currentStartup) setPending({ kind: 'startup', service: s, type })
                      }}
                    >
                      {STARTUP_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </motion.div>
              )
            })}
          </div>
        )}
      </div>

      <ActionConfirmDialog
        pending={pending}
        busy={busy}
        onCancel={() => (busy ? undefined : setPending(null))}
        onConfirm={runPending}
      />
    </div>
  )
}
