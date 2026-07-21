import { useEffect, useState } from 'react'
import {
  Container,
  Layers,
  Minimize2,
  RefreshCw,
  Trash2,
  Loader2,
  HardDrive,
  PackageOpen,
  ChevronRight
} from 'lucide-react'
import clsx from 'clsx'
import {
  WSL_DOCKER,
  type DockerContainer,
  type DockerImage,
  type DockerUsage,
  type DockerVolume,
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

/** Details lazily loaded when a Docker usage row is expanded. */
interface DockerDetails {
  images?: DockerImage[]
  containers?: DockerContainer[]
  volumes?: DockerVolume[]
}

/** Usage-row types that can be drilled into, mapped to their details key. */
const DETAIL_KEY: Record<string, keyof DockerDetails> = {
  Images: 'images',
  Containers: 'containers',
  'Local Volumes': 'volumes'
}

type PendingAction =
  | { kind: 'prune'; volumes: boolean }
  | { kind: 'compact'; distro: WslDistro }
  | { kind: 'removeImage'; image: DockerImage }
  | { kind: 'removeContainer'; container: DockerContainer }
  | { kind: 'removeVolume'; volume: DockerVolume }
  | null

async function loadAll(): Promise<WslDockerCache> {
  const [docker, distros] = await Promise.all([
    window.toolApi.invoke<DockerUsage>(WSL_DOCKER.dockerUsage),
    window.toolApi.invoke<WslDistro[]>(WSL_DOCKER.wslDistros)
  ])
  return { docker, distros }
}

function lastLine(text: string): string {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  return lines[lines.length - 1] ?? ''
}

/**
 * WSL & Docker reclaim view — Docker usage/prune plus WSL distro vhdx compaction.
 * Each Docker usage row (Images, Containers, Local Volumes) expands to a live,
 * drillable list of the individual items, each removable in place. Destructive
 * actions confirm first. Summary + distro data are cached under `tool:wsl-docker`.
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

  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [details, setDetails] = useState<DockerDetails>({})
  const [detailLoading, setDetailLoading] = useState<string | null>(null)

  const load = async (): Promise<void> => {
    setLoading(true)
    const result = await loadAll()
    setDocker(result.docker)
    setDistros(result.distros)
    cache.set('tool:wsl-docker', result)
    setDetails({})
    setExpanded(new Set())
    setLoading(false)
  }

  useEffect(() => {
    if (!prev) void load()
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
    cache.set('tool:wsl-docker', {
      docker: docker ?? { installed: false, rows: [], totalReclaimableBytes: 0 },
      distros: list
    })
  }

  /** Load the item list for a detail key (Images/Containers/Volumes). */
  const loadDetail = async (key: keyof DockerDetails): Promise<void> => {
    setDetailLoading(key)
    const channel =
      key === 'images'
        ? WSL_DOCKER.dockerImages
        : key === 'containers'
          ? WSL_DOCKER.dockerContainers
          : WSL_DOCKER.dockerVolumes
    const items = await window.toolApi.invoke<DockerImage[] | DockerContainer[] | DockerVolume[]>(
      channel
    )
    setDetails((d) => ({ ...d, [key]: items }))
    setDetailLoading(null)
  }

  const toggleRow = async (type: string): Promise<void> => {
    const key = DETAIL_KEY[type]
    if (!key) return
    const isOpen = expanded.has(type)
    setExpanded((prevSet) => {
      const next = new Set(prevSet)
      isOpen ? next.delete(type) : next.add(type)
      return next
    })
    if (!isOpen && !details[key]) await loadDetail(key)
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
    if (res.ok) {
      setDetails({})
      await refreshDocker()
    }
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

  /** Remove one Docker resource, then refresh its list + the usage summary. */
  const runRemove = async (
    channel: string,
    idOrName: string,
    key: keyof DockerDetails,
    label: string
  ): Promise<void> => {
    setBusy(true)
    const res = await window.toolApi.invoke<{ ok: boolean; error?: string }>(channel, idOrName)
    setBusy(false)
    setPending(null)
    toast(res.ok ? 'success' : 'error', res.ok ? `Removed ${label}` : res.error || `Couldn't remove ${label}`)
    if (res.ok) {
      await loadDetail(key)
      await refreshDocker()
    }
  }

  const dialogProps = (() => {
    if (!pending) return null
    switch (pending.kind) {
      case 'prune': {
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
      case 'compact': {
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
      }
      case 'removeImage': {
        const { image } = pending
        return {
          title: 'Remove image?',
          lines: [`${image.repository}:${image.tag}`, `Image ${image.id}`],
          sizeLabel: image.size || formatBytes(image.sizeBytes),
          onConfirm: () =>
            runRemove(WSL_DOCKER.dockerRemoveImage, image.id, 'images', `${image.repository}:${image.tag}`)
        }
      }
      case 'removeContainer': {
        const { container } = pending
        return {
          title: 'Remove container?',
          lines: [`${container.name} (${container.image})`, container.status].filter(Boolean),
          sizeLabel: container.size || formatBytes(container.sizeBytes),
          onConfirm: () =>
            runRemove(WSL_DOCKER.dockerRemoveContainer, container.id, 'containers', container.name)
        }
      }
      case 'removeVolume': {
        const { volume } = pending
        return {
          title: 'Remove volume?',
          lines: [
            volume.name,
            volume.inUse ? 'This volume is currently in use by a container.' : 'Unused volume.'
          ],
          sizeLabel: '—',
          onConfirm: () =>
            runRemove(WSL_DOCKER.dockerRemoveVolume, volume.name, 'volumes', volume.name)
        }
      }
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
                {docker.rows.map((row) => {
                  const key = DETAIL_KEY[row.type]
                  const isOpen = expanded.has(row.type)
                  return (
                    <div key={row.type}>
                      <button
                        onClick={() => toggleRow(row.type)}
                        disabled={!key}
                        className={clsx(
                          'flex w-full items-center gap-3 rounded-xl border border-film/5 bg-base-700/40 p-3 text-left text-sm transition-colors',
                          key && 'hover:border-accent/30',
                          !key && 'cursor-default'
                        )}
                      >
                        {key ? (
                          <ChevronRight
                            size={15}
                            className={clsx(
                              'shrink-0 text-ink-faint transition-transform',
                              isOpen && 'rotate-90 text-accent'
                            )}
                          />
                        ) : (
                          <span className="w-[15px] shrink-0" />
                        )}
                        <span className="flex-1 truncate font-medium text-ink">{row.type}</span>
                        <span className="w-24 shrink-0 text-right text-ink-muted">{row.size}</span>
                        <span className="w-32 shrink-0 text-right font-semibold text-warn">
                          {row.reclaimable}
                        </span>
                      </button>

                      {isOpen && key && (
                        <div className="ml-4 mt-1.5 space-y-1 border-l border-film/10 pl-3">
                          {detailLoading === key ? (
                            <div className="flex items-center gap-2 p-2 text-xs text-ink-muted">
                              <Loader2 size={13} className="animate-spin text-accent" /> Loading…
                            </div>
                          ) : (details[key]?.length ?? 0) === 0 ? (
                            <div className="p-2 text-xs text-ink-faint">Nothing here.</div>
                          ) : key === 'images' ? (
                            details.images!.map((img) => (
                              <DetailRow
                                key={img.id + img.tag}
                                title={`${img.repository}:${img.tag}`}
                                subtitle={`${img.id.slice(0, 12)} · ${img.created}`}
                                badge={img.dangling ? { text: 'dangling', tone: 'warn' } : undefined}
                                size={img.size}
                                busy={busy}
                                onRemove={() => setPending({ kind: 'removeImage', image: img })}
                              />
                            ))
                          ) : key === 'containers' ? (
                            details.containers!.map((c) => (
                              <DetailRow
                                key={c.id}
                                title={c.name}
                                subtitle={`${c.image} · ${c.status}`}
                                badge={{
                                  text: c.running ? 'running' : 'stopped',
                                  tone: c.running ? 'good' : 'muted'
                                }}
                                size={c.size}
                                busy={busy}
                                onRemove={() => setPending({ kind: 'removeContainer', container: c })}
                              />
                            ))
                          ) : (
                            details.volumes!.map((v) => (
                              <DetailRow
                                key={v.name}
                                title={v.name}
                                subtitle={`driver: ${v.driver}`}
                                badge={{
                                  text: v.inUse ? 'in use' : 'unused',
                                  tone: v.inUse ? 'good' : 'muted'
                                }}
                                size=""
                                busy={busy}
                                onRemove={() => setPending({ kind: 'removeVolume', volume: v })}
                              />
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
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

/** One drilled-in Docker item row (image/container/volume) with a remove action. */
function DetailRow({
  title,
  subtitle,
  badge,
  size,
  busy,
  onRemove
}: {
  title: string
  subtitle: string
  badge?: { text: string; tone: 'good' | 'warn' | 'muted' }
  size: string
  busy: boolean
  onRemove: () => void
}): JSX.Element {
  return (
    <div className="group flex items-center gap-3 rounded-lg bg-base-700/30 p-2.5 text-sm">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-ink">{title}</p>
        <p className="truncate text-xs text-ink-faint">{subtitle}</p>
      </div>
      {badge && (
        <span
          className={clsx(
            'shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase',
            badge.tone === 'good' && 'bg-good/15 text-good',
            badge.tone === 'warn' && 'bg-warn/15 text-warn',
            badge.tone === 'muted' && 'bg-film/5 text-ink-muted'
          )}
        >
          {badge.text}
        </span>
      )}
      {size && <span className="w-20 shrink-0 text-right text-ink-muted">{size}</span>}
      <button
        className="no-drag grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-danger/15 hover:text-danger"
        disabled={busy}
        onClick={onRemove}
        title="Remove"
      >
        <Trash2 size={14} />
      </button>
    </div>
  )
}
