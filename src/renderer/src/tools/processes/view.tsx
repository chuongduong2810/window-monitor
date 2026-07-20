import { useEffect, useMemo, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { Activity, Ban, Loader2, Network, Search } from 'lucide-react'
import clsx from 'clsx'
import { PROCESSES, type ProcessInfo, type PortInfo, type KillResult } from '@shared/tools/processes'
import { PageHeader } from '../../components/PageHeader'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { formatBytes } from '../../lib/format'
import { useScanCache, useSettings, useToast } from '../../lib/store'

/** Last known snapshot, cached across tab switches. */
interface ProcessesCache {
  processes: ProcessInfo[]
  ports: PortInfo[]
}

type Tab = 'processes' | 'ports'
type SortKey = 'ram' | 'cpu'

/** What's pending confirmation/kill: a process row or a port's owning process. */
interface KillTarget {
  pid: number
  name: string
}

const REFRESH_MS = 4000

/**
 * Processes & Ports view — live process manager plus a "what's using this
 * port?" finder. Auto-refreshes both lists on an interval while mounted, and
 * caches the last snapshot (key `tool:processes`) so switching tabs is instant.
 */
export default function ProcessesView(): JSX.Element {
  const { settings } = useSettings()
  const toast = useToast()
  const cache = useScanCache()
  const prev = cache.get<ProcessesCache>('tool:processes')

  const [tab, setTab] = useState<Tab>('processes')
  const [processes, setProcesses] = useState<ProcessInfo[] | null>(prev?.processes ?? null)
  const [ports, setPorts] = useState<PortInfo[] | null>(prev?.ports ?? null)
  const [search, setSearch] = useState('')
  const [sortKey, setSortKey] = useState<SortKey>('ram')
  const [confirmTarget, setConfirmTarget] = useState<KillTarget | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busyPid, setBusyPid] = useState<number | null>(null)

  const loadRef = useRef<() => Promise<void>>(async () => {})

  // Load both lists on mount and every REFRESH_MS thereafter, while mounted.
  useEffect(() => {
    let cancelled = false
    const load = async (): Promise<void> => {
      try {
        const [nextProcesses, nextPorts] = await Promise.all([
          window.toolApi.invoke<ProcessInfo[]>(PROCESSES.list),
          window.toolApi.invoke<PortInfo[]>(PROCESSES.ports)
        ])
        if (cancelled) return
        setProcesses(nextProcesses)
        setPorts(nextPorts)
        cache.set('tool:processes', { processes: nextProcesses, ports: nextPorts })
      } catch {
        // Transient PowerShell hiccup — keep showing the last good snapshot.
      }
    }
    loadRef.current = load
    void load()
    const id = setInterval(load, REFRESH_MS)
    return () => {
      cancelled = true
      clearInterval(id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const filteredProcesses = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = (processes ?? []).filter(
      (p) => !q || p.name.toLowerCase().includes(q) || String(p.pid).includes(q)
    )
    return [...list].sort((a, b) => b[sortKey] - a[sortKey])
  }, [processes, search, sortKey])

  const filteredPorts = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = (ports ?? []).filter(
      (p) =>
        !q ||
        p.name.toLowerCase().includes(q) ||
        String(p.pid).includes(q) ||
        String(p.port).includes(q)
    )
    return [...list].sort((a, b) => a.port - b.port)
  }, [ports, search])

  const requestKill = (target: KillTarget): void => {
    if (settings.confirmBeforeDelete) {
      setConfirmTarget(target)
      setConfirmOpen(true)
    } else {
      void doKill(target)
    }
  }

  const doKill = async (target: KillTarget): Promise<void> => {
    setBusyPid(target.pid)
    const res = await window.toolApi.invoke<KillResult>(PROCESSES.kill, target.pid)
    setBusyPid(null)
    setConfirmOpen(false)
    setConfirmTarget(null)
    if (res.ok) {
      toast('success', `Ended ${target.name} (PID ${target.pid})`)
      setProcesses((cur) => (cur ?? []).filter((p) => p.pid !== target.pid))
      setPorts((cur) => (cur ?? []).filter((p) => p.pid !== target.pid))
      void loadRef.current()
    } else {
      toast('error', res.error || `Couldn't end ${target.name}`)
    }
  }

  const initialLoading = processes === null && ports === null

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Processes"
        subtitle="See what's running, what's listening on which port, and end what's misbehaving."
      />

      <div className="card flex flex-wrap items-center gap-3 p-3">
        <div className="flex gap-1">
          <TabButton active={tab === 'processes'} onClick={() => setTab('processes')} icon={<Activity size={14} />}>
            Processes
          </TabButton>
          <TabButton active={tab === 'ports'} onClick={() => setTab('ports')} icon={<Network size={14} />}>
            Ports
          </TabButton>
        </div>

        <div className="ml-auto flex min-w-[220px] items-center gap-2 rounded-lg bg-film/5 px-2.5 py-1.5">
          <Search size={14} className="shrink-0 text-ink-faint" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'processes' ? 'Search name or PID…' : 'Search name, PID or port…'}
            className="w-full bg-transparent text-sm text-ink placeholder:text-ink-faint focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto pr-1">
        {initialLoading && (
          <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
            <Loader2 size={22} className="mb-2 animate-spin text-accent" />
            Loading…
          </div>
        )}

        {!initialLoading && tab === 'processes' && (
          <ProcessesTable
            rows={filteredProcesses}
            total={(processes ?? []).length}
            sortKey={sortKey}
            onSort={setSortKey}
            busyPid={busyPid}
            onKill={(p) => requestKill({ pid: p.pid, name: p.name })}
          />
        )}

        {!initialLoading && tab === 'ports' && (
          <PortsTable rows={filteredPorts} total={(ports ?? []).length} busyPid={busyPid} onKill={(p) => requestKill({ pid: p.pid, name: p.name })} />
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title={`End ${confirmTarget?.name ?? 'process'} (PID ${confirmTarget?.pid ?? ''})?`}
        lines={confirmTarget ? [`${confirmTarget.name} — PID ${confirmTarget.pid}`] : []}
        sizeLabel="terminated"
        mode="permanent"
        busy={busyPid !== null}
        onCancel={() => {
          setConfirmOpen(false)
          setConfirmTarget(null)
        }}
        onConfirm={() => confirmTarget && void doKill(confirmTarget)}
      />
    </div>
  )
}

function TabButton({
  active,
  onClick,
  icon,
  children
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  children: React.ReactNode
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
        active ? 'bg-accent text-white' : 'bg-film/5 text-ink-muted hover:bg-film/10'
      )}
    >
      {icon}
      {children}
    </button>
  )
}

function SortHeader({
  label,
  active,
  onClick
}: {
  label: string
  active: boolean
  onClick: () => void
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'w-20 shrink-0 text-right text-xs font-semibold uppercase tracking-wide transition-colors',
        active ? 'text-accent' : 'text-ink-faint hover:text-ink-muted'
      )}
    >
      {label}
    </button>
  )
}

function ProcessesTable({
  rows,
  total,
  sortKey,
  onSort,
  busyPid,
  onKill
}: {
  rows: ProcessInfo[]
  total: number
  sortKey: SortKey
  onSort: (k: SortKey) => void
  busyPid: number | null
  onKill: (p: ProcessInfo) => void
}): JSX.Element {
  if (total === 0) {
    return (
      <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
        No processes found.
      </div>
    )
  }
  if (rows.length === 0) {
    return (
      <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
        No processes match your search.
      </div>
    )
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-3 px-3 text-xs font-semibold uppercase tracking-wide text-ink-faint">
        <div className="flex-1">Name</div>
        <div className="w-16 shrink-0 text-right">PID</div>
        <SortHeader label="RAM" active={sortKey === 'ram'} onClick={() => onSort('ram')} />
        <SortHeader label="CPU s" active={sortKey === 'cpu'} onClick={() => onSort('cpu')} />
        <div className="w-24 shrink-0 text-right">Action</div>
      </div>
      {rows.map((p, i) => (
        <motion.div
          key={p.pid}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: Math.min(i * 0.01, 0.3) }}
          className="flex items-center gap-3 rounded-xl border border-film/5 bg-base-700/40 p-3"
        >
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink">{p.name}</p>
            <p className="truncate text-xs text-ink-faint">{p.path || '—'}</p>
          </div>
          <span className="w-16 shrink-0 text-right text-xs text-ink-faint">{p.pid}</span>
          <span className="w-20 shrink-0 text-right font-semibold text-ink">{formatBytes(p.ram)}</span>
          <span className="w-20 shrink-0 text-right text-ink-muted">{p.cpu.toFixed(1)}</span>
          <div className="w-24 shrink-0 text-right">
            <button
              className="btn-danger no-drag px-2.5 py-1 text-xs"
              disabled={busyPid === p.pid}
              onClick={() => onKill(p)}
            >
              {busyPid === p.pid ? <Loader2 size={12} className="animate-spin" /> : <Ban size={12} />}
              End task
            </button>
          </div>
        </motion.div>
      ))}
    </div>
  )
}

function PortsTable({
  rows,
  total,
  busyPid,
  onKill
}: {
  rows: PortInfo[]
  total: number
  busyPid: number | null
  onKill: (p: PortInfo) => void
}): JSX.Element {
  if (total === 0) {
    return (
      <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
        No listening ports found.
      </div>
    )
  }
  if (rows.length === 0) {
    return (
      <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
        No ports match your search.
      </div>
    )
  }
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-3 px-3 text-xs font-semibold uppercase tracking-wide text-ink-faint">
        <div className="w-20 shrink-0">Port</div>
        <div className="flex-1">Address</div>
        <div className="flex-1">Process</div>
        <div className="w-16 shrink-0 text-right">PID</div>
        <div className="w-24 shrink-0 text-right">Action</div>
      </div>
      {rows.map((p, i) => (
        <motion.div
          key={`${p.port}-${p.pid}-${p.address}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: Math.min(i * 0.01, 0.3) }}
          className="flex items-center gap-3 rounded-xl border border-film/5 bg-base-700/40 p-3"
        >
          <span className="w-20 shrink-0 font-semibold text-ink">{p.port}</span>
          <span className="flex-1 truncate text-sm text-ink-muted">{p.address}</span>
          <span className="flex-1 truncate text-sm font-medium text-ink">{p.name}</span>
          <span className="w-16 shrink-0 text-right text-xs text-ink-faint">{p.pid}</span>
          <div className="w-24 shrink-0 text-right">
            <button
              className="btn-danger no-drag px-2.5 py-1 text-xs"
              disabled={busyPid === p.pid}
              onClick={() => onKill(p)}
            >
              {busyPid === p.pid ? <Loader2 size={12} className="animate-spin" /> : <Ban size={12} />}
              Free
            </button>
          </div>
        </motion.div>
      ))}
    </div>
  )
}
