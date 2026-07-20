import { useEffect, useState } from 'react'
import {
  Container,
  Layers,
  Minimize2,
  RefreshCw,
  Trash2,
  Loader2,
  HardDrive,
  PackageOpen
} from 'lucide-react'
import clsx from 'clsx'
import {
  WSL_DOCKER,
  type DockerUsage,
  type WslDistro
} from '@shared/tools/wsl-docker'
import { PageHeader } from '../../components/PageHeader'
import { ConfirmDialog } from '../../components/ConfirmDialog'
import { formatBytes } from '../../lib/format'
import { useScanCache, useToast } from '../../lib/store'

interface WslDockerCache {
  docker: DockerUsage
  distros: WslDistro[]
}

type PendingAction =
  | { kind: 'prune'; volumes: boolean }
  | { kind: 'compact'; distro: WslDistro }
  | null

/** Load Docker usage + WSL distro data from the main process, in parallel. */
async function loadAll(): Promise<WslDockerCache> {
  const [docker, distros] = await Promise.all([
    window.toolApi.invoke<DockerUsage>(WSL_DOCKER.dockerUsage),
    window.toolApi.invoke<WslDistro[]>(WSL_DOCKER.wslDistros)
  ])
  return { docker, distros }
}

/** Pull the last non-empty line out of `docker system prune` output (usually the reclaimed-space summary). */
function lastLine(text: string): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  return lines[lines.length - 1] ?? ''
}

/**
 * WSL & Docker reclaim view — Docker usage/prune plus WSL distro vhdx compaction.
 * Both actions are destructive (prune deletes unused Docker data; compact stops
 * WSL) so both confirm first. Results are cached under `tool:wsl-docker` so
 * switching tabs doesn't re-scan.
 */
export default function WslDockerView(): JSX.Element {
  const toast = useToast()
  const cache = useScanCache()
  const prev = cache.get<WslDockerCache>('tool:wsl-docker')

  const [docker, setDocker] = useState<DockerUsage | null>(prev?.docker ?? null)
  const [distros, setDistros] = useState<WslDistro[] | null>(prev?.distros ?? null)
  const [loading, setLoading] = useState(!prev)
  const [pending, setPending] = useState<PendingAction>(null)
  const [busy, setBusy] = useState(false)

  const load = async (): Promise<void> => {
    setLoading(true)
    const result = await loadAll()
    setDocker(result.docker)
    setDistros(result.distros)
    cache.set('tool:wsl-docker', result)
    setLoading(false)
  }

  useEffect(() => {
    if (!prev) void load()
    // Only run once on mount; refresh() is used for explicit re-scans.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refreshDocker = async (): Promise<void> => {
    const usage = await window.toolApi.invoke<DockerUsage>(WSL_DOCKER.dockerUsage)
    setDocker(usage)
    cache.set('tool:wsl-docker', { docker: usage, distros: distros ?? [] })
  }

  const refreshDistros = async (): Promise<void> => {
    const list = await window.toolApi.invoke<WslDistro[]>(WSL_DOCKER.wslDistros)
    setDistros(list)
    cache.set('tool:wsl-docker', { docker: docker ?? { installed: false, rows: [], totalReclaimableBytes: 0 }, distros: list })
  }

  const runPrune = async (volumes: boolean): Promise<void> => {
    setBusy(true)
    const res = await window.toolApi.invoke<{ ok: boolean; output: string; error?: string }>(
      WSL_DOCKER.dockerPrune,
      { volumes }
    )
    setBusy(false)
    setPending(null)
    toast(
      res.ok ? 'success' : 'error',
      res.ok ? lastLine(res.output) || 'Docker prune completed.' : res.error || 'Docker prune failed.'
    )
    if (res.ok) await refreshDocker()
  }

  const runCompact = async (distro: WslDistro): Promise<void> => {
    setBusy(true)
    const res = await window.toolApi.invoke<{
      ok: boolean
      error?: string
      beforeSize: number
      afterSize: number
    }>(WSL_DOCKER.wslCompact, distro.name)
    setBusy(false)
    setPending(null)
    if (res.ok) {
      const saved = Math.max(0, res.beforeSize - res.afterSize)
      toast(
        'success',
        `${distro.name}: ${formatBytes(res.beforeSize)} → ${formatBytes(res.afterSize)}${
          saved > 0 ? ` (saved ${formatBytes(saved)})` : ''
        }`
      )
      await refreshDistros()
    } else {
      toast('error', res.error || 'Compaction failed.')
    }
  }

  const dialogProps = (() => {
    if (!pending) return null
    if (pending.kind === 'prune') {
      const { volumes } = pending
      return {
        title: volumes ? 'Prune Docker data (including volumes)?' : 'Prune unused Docker data?',
        lines: volumes
          ? ['Removes stopped containers, unused images/networks, build cache, and unused volumes.']
          : ['Removes stopped containers, unused images/networks, and build cache.'],
        sizeLabel: docker ? formatBytes(docker.totalReclaimableBytes) : '—',
        onConfirm: () => runPrune(volumes)
      }
    }
    const { distro } = pending
    return {
      title: `Compact ${distro.name}?`,
      lines: [
        'This shuts down WSL (wsl --shutdown), stopping all running distros, then compacts the vhdx.',
        distro.vhdxPath ?? ''
      ].filter(Boolean),
      sizeLabel: formatBytes(distro.size),
      onConfirm: () => runCompact(distro)
    }
  })()

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="WSL & Docker"
        subtitle="Reclaim space from Docker (prune) and WSL (compact bloated ext4.vhdx)."
        actions={
          <button className="btn-ghost" onClick={load} disabled={loading}>
            {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            Refresh
          </button>
        }
      />

      {loading && !docker && !distros && (
        <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
          <Loader2 size={22} className="mb-2 animate-spin text-accent" />
          Checking Docker and WSL…
        </div>
      )}

      {!loading || docker || distros ? (
        <div className="flex-1 space-y-5 overflow-y-auto pr-1">
          {/* Docker card */}
          <div className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
                  <Container size={20} />
                </div>
                <div>
                  <h3 className="font-semibold text-ink">Docker</h3>
                  <p className="text-xs text-ink-muted">
                    {docker?.installed
                      ? `${formatBytes(docker.totalReclaimableBytes)} reclaimable`
                      : 'Not detected'}
                  </p>
                </div>
              </div>
              {docker?.installed && (
                <div className="flex shrink-0 gap-2">
                  <button
                    className="btn-ghost"
                    disabled={busy}
                    onClick={() => setPending({ kind: 'prune', volumes: false })}
                  >
                    <Trash2 size={14} />
                    Prune
                  </button>
                  <button
                    className="btn-danger"
                    disabled={busy}
                    onClick={() => setPending({ kind: 'prune', volumes: true })}
                  >
                    <Trash2 size={14} />
                    Prune incl. volumes
                  </button>
                </div>
              )}
            </div>

            {docker?.installed && docker.rows.length > 0 && (
              <div className="mt-4 space-y-1.5">
                {docker.rows.map((row) => (
                  <div
                    key={row.type}
                    className="flex items-center gap-3 rounded-xl border border-film/5 bg-base-700/40 p-3 text-sm"
                  >
                    <span className="flex-1 truncate font-medium text-ink">{row.type}</span>
                    <span className="w-24 shrink-0 text-right text-ink-muted">{row.size}</span>
                    <span className="w-32 shrink-0 text-right font-semibold text-warn">
                      {row.reclaimable}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {!docker?.installed && (
              <div className="mt-4 rounded-xl bg-base-700/40 p-4 text-sm text-ink-muted">
                Docker Desktop / Engine was not found on this machine. Install it to see reclaimable
                space here.
              </div>
            )}
          </div>

          {/* WSL card */}
          <div className="card p-5">
            <div className="flex items-center gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent">
                <Layers size={20} />
              </div>
              <div>
                <h3 className="font-semibold text-ink">WSL Distributions</h3>
                <p className="text-xs text-ink-muted">
                  {distros && distros.length > 0
                    ? `${distros.length} distro${distros.length === 1 ? '' : 's'} found`
                    : 'Not detected'}
                </p>
              </div>
            </div>

            {distros && distros.length > 0 && (
              <div className="mt-4 space-y-1.5">
                {distros.map((d) => (
                  <div
                    key={d.name}
                    className="flex items-center gap-3 rounded-xl border border-film/5 bg-base-700/40 p-3 text-sm"
                  >
                    <PackageOpen size={16} className="shrink-0 text-ink-faint" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-ink">{d.name}</p>
                      <p className="truncate text-xs text-ink-faint">
                        {d.vhdxPath ?? 'ext4.vhdx not found'}
                      </p>
                    </div>
                    <span
                      className={clsx(
                        'shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase',
                        d.state.toLowerCase() === 'running'
                          ? 'bg-good/15 text-good'
                          : 'bg-film/5 text-ink-muted'
                      )}
                    >
                      {d.state}
                    </span>
                    <span className="w-20 shrink-0 text-right font-semibold text-ink">
                      {d.vhdxPath ? formatBytes(d.size) : '—'}
                    </span>
                    <button
                      className="btn-ghost"
                      disabled={busy || !d.vhdxPath}
                      onClick={() => setPending({ kind: 'compact', distro: d })}
                      title="Shuts down WSL, then compacts the vhdx"
                    >
                      <Minimize2 size={14} />
                      Compact
                    </button>
                  </div>
                ))}
              </div>
            )}

            {(!distros || distros.length === 0) && (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-base-700/40 p-4 text-sm text-ink-muted">
                <HardDrive size={16} className="shrink-0" />
                No WSL distributions were found on this machine.
              </div>
            )}
          </div>
        </div>
      ) : null}

      {dialogProps && (
        <ConfirmDialog
          open={!!pending}
          title={dialogProps.title}
          lines={dialogProps.lines}
          sizeLabel={dialogProps.sizeLabel}
          mode="permanent"
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={dialogProps.onConfirm}
        />
      )}
    </div>
  )
}
