import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Rocket, RefreshCw, Loader2, FolderCog, KeyRound, ShieldAlert } from 'lucide-react'
import clsx from 'clsx'
import { STARTUP, type StartupEntry } from '@shared/tools/startup'
import { PageHeader } from '../../components/PageHeader'
import { useCachedResource, useToast } from '../../lib/store'

/** Fixed display order for the location groups (registry keys, then folders). */
const GROUP_ORDER = [
  'Registry (HKCU)',
  'Registry (HKLM)',
  'Registry (HKLM 32-bit)',
  'Startup Folder (User)',
  'Startup Folder (Common)'
]

/**
 * Startup manager view — lists everything that launches at sign-in (registry
 * Run keys + Startup folders), grouped by source, with a toggle to enable or
 * disable each entry. Disabling moves the entry into a managed sibling
 * location (a `WindowMonitorDisabled` registry subkey, or a `disabled`
 * subfolder) so it's fully reversible. Machine-wide (HKLM / common folder)
 * toggles run elevated and trigger a single UAC prompt. Cached under
 * `tool:startup` so switching tabs doesn't re-scan.
 */
export default function StartupView(): JSX.Element {
  const toast = useToast()
  const { data, loading, refresh } = useCachedResource<StartupEntry[]>('tool:startup', () =>
    window.toolApi.invoke<StartupEntry[]>(STARTUP.list)
  )
  const entries = data ?? []
  const [busyId, setBusyId] = useState<string | null>(null)
  const [refreshing, setRefreshing] = useState(false)

  const groups = useMemo(() => {
    const byLocation = new Map<string, StartupEntry[]>()
    for (const e of entries) {
      const list = byLocation.get(e.location) ?? []
      list.push(e)
      byLocation.set(e.location, list)
    }
    const ordered = [...GROUP_ORDER, ...[...byLocation.keys()].filter((k) => !GROUP_ORDER.includes(k))]
    return ordered
      .filter((location) => byLocation.has(location))
      .map((location) => ({
        location,
        items: (byLocation.get(location) ?? []).sort((a, b) => a.name.localeCompare(b.name))
      }))
  }, [entries])

  const doRefresh = async (): Promise<void> => {
    setRefreshing(true)
    await refresh()
    setRefreshing(false)
  }

  const toggle = async (entry: StartupEntry): Promise<void> => {
    setBusyId(entry.id)
    const next = !entry.enabled
    const res = await window.toolApi.invoke<{ ok: boolean; error?: string }>(
      STARTUP.set,
      entry,
      next
    )
    if (res.ok) {
      toast('success', `${entry.name} ${next ? 'enabled' : 'disabled'}`)
      await refresh()
    } else {
      toast('error', res.error || `Couldn't ${next ? 'enable' : 'disable'} ${entry.name}`)
    }
    setBusyId(null)
  }

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Startup"
        subtitle="See what launches at sign-in and turn entries on or off."
        actions={
          <button className="btn-ghost" onClick={doRefresh} disabled={loading || refreshing}>
            <RefreshCw size={15} className={loading || refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto pr-1">
        {loading && (
          <div className="card grid place-items-center gap-3 p-12 text-center text-sm text-ink-muted">
            <Loader2 size={22} className="animate-spin text-accent" />
            Reading startup entries…
          </div>
        )}

        {!loading && entries.length === 0 && (
          <div className="card grid place-items-center p-12 text-center">
            <div className="grid h-16 w-16 place-items-center rounded-2xl bg-accent/10 text-accent">
              <Rocket size={30} />
            </div>
            <h3 className="mt-4 font-semibold text-ink">No startup entries found</h3>
            <p className="mt-1 max-w-sm text-sm text-ink-muted">
              Nothing is registered in the Run keys or Startup folders.
            </p>
          </div>
        )}

        {!loading && groups.length > 0 && (
          <div className="space-y-5">
            {groups.map((g) => (
              <section key={g.location}>
                <div className="mb-2 flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  {g.items[0]?.kind === 'folder' ? <FolderCog size={13} /> : <KeyRound size={13} />}
                  {g.location}
                  <span className="rounded-full bg-film/5 px-2 py-0.5 text-[10px] font-medium normal-case text-ink-faint">
                    {g.items.filter((e) => e.enabled).length}/{g.items.length} enabled
                  </span>
                </div>
                <div className="space-y-1.5">
                  {g.items.map((entry, i) => (
                    <motion.div
                      key={entry.id}
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: Math.min(i * 0.015, 0.3) }}
                      className={clsx(
                        'flex items-center gap-3 rounded-xl border p-3 transition-colors',
                        entry.enabled
                          ? 'border-film/5 bg-base-700/40'
                          : 'border-film/5 bg-base-700/15 opacity-70'
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{entry.name}</p>
                        <p className="truncate text-xs text-ink-faint" title={entry.command}>
                          {entry.command}
                        </p>
                      </div>
                      {entry.scope === 'machine' && (
                        <span
                          className="flex shrink-0 items-center gap-1 rounded-md bg-warn/10 px-1.5 py-0.5 text-[10px] font-bold uppercase text-warn"
                          title="Toggling this entry requires administrator approval"
                        >
                          <ShieldAlert size={11} />
                          Admin
                        </span>
                      )}
                      <Toggle
                        on={entry.enabled}
                        busy={busyId === entry.id}
                        onChange={() => toggle(entry)}
                      />
                    </motion.div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

/** Small pill switch matching the app's Settings toggle, with a busy/spinner state. */
function Toggle({
  on,
  busy,
  onChange
}: {
  on: boolean
  busy?: boolean
  onChange: () => void
}): JSX.Element {
  return (
    <button
      type="button"
      onClick={onChange}
      disabled={busy}
      className={clsx(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60',
        on ? 'bg-accent' : 'bg-film/15'
      )}
    >
      {busy ? (
        <Loader2 size={13} className="absolute inset-0 m-auto animate-spin text-ink" />
      ) : (
        <motion.span
          layout
          transition={{ type: 'spring', stiffness: 500, damping: 32 }}
          className={clsx(
            'absolute top-0.5 h-5 w-5 rounded-full bg-ink shadow',
            on ? 'left-[22px]' : 'left-0.5'
          )}
        />
      )}
    </button>
  )
}
