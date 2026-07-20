import { useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  MousePointerClick,
  ShieldCheck,
  RefreshCw,
  Loader2,
  File,
  Folder,
  Monitor,
  HardDrive,
  AlertTriangle
} from 'lucide-react'
import clsx from 'clsx'
import {
  CONTEXT_MENU,
  CONTEXT_MENU_TARGET_ORDER,
  type ContextMenuEntry,
  type ContextMenuSetResult,
  type ContextMenuTarget
} from '@shared/tools/context-menu'
import { PageHeader } from '../../components/PageHeader'
import { useCachedResource, useToast } from '../../lib/store'

const TARGET_ICON: Record<ContextMenuTarget, React.ReactNode> = {
  Files: <File size={16} />,
  Folders: <Folder size={16} />,
  'Desktop background': <Monitor size={16} />,
  Drives: <HardDrive size={16} />
}

interface PendingToggle {
  entry: ContextMenuEntry
  nextEnabled: boolean
}

/**
 * Context-menu editor — de-clutters the Windows right-click menu by toggling
 * shell verbs and shellex handlers, grouped by where they apply (Files,
 * Folders, Desktop background, Drives).
 *
 * This is the most delicate tool in the app: every toggle is a reversible
 * move/flag (never a delete), and a `.reg` backup of every touched registry
 * root is exported before the first change each session. Results are cached
 * (key `tool:context-menu`) so switching tabs never re-scans.
 */
export default function ContextMenuView(): JSX.Element {
  const toast = useToast()
  const {
    data: entries,
    loading,
    refresh
  } = useCachedResource<ContextMenuEntry[]>('tool:context-menu', () =>
    window.toolApi.invoke<ContextMenuEntry[]>(CONTEXT_MENU.list)
  )
  const [pending, setPending] = useState<PendingToggle | null>(null)
  const [busy, setBusy] = useState(false)

  const groups = useMemo(() => {
    const byTarget = new Map<ContextMenuTarget, ContextMenuEntry[]>()
    for (const t of CONTEXT_MENU_TARGET_ORDER) byTarget.set(t, [])
    for (const e of entries ?? []) byTarget.get(e.target)?.push(e)
    return CONTEXT_MENU_TARGET_ORDER.map((target) => ({ target, items: byTarget.get(target) ?? [] }))
  }, [entries])

  const requestToggle = (entry: ContextMenuEntry): void => {
    setPending({ entry, nextEnabled: !entry.enabled })
  }

  const confirmToggle = async (): Promise<void> => {
    if (!pending) return
    setBusy(true)
    const res = await window.toolApi.invoke<ContextMenuSetResult>(
      CONTEXT_MENU.set,
      pending.entry,
      pending.nextEnabled
    )
    setBusy(false)
    setPending(null)
    if (res.ok) {
      await refresh()
      toast(
        'success',
        `${pending.entry.label} ${pending.nextEnabled ? 'enabled' : 'disabled'}${
          res.backupPath ? ' — .reg backup saved' : ''
        }`
      )
    } else {
      toast('error', res.error || 'Could not update the registry.')
    }
  }

  return (
    <div className="flex h-full flex-col gap-5">
      <PageHeader
        title="Context Menu"
        subtitle="De-clutter the Windows right-click menu by toggling shell entries and handlers."
        actions={
          <button className="btn-ghost" onClick={() => refresh()} disabled={loading}>
            {loading ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
            Refresh
          </button>
        }
      />

      <div className="card flex items-start gap-3 p-4 text-sm text-ink-muted">
        <ShieldCheck size={18} className="mt-0.5 shrink-0 text-accent" />
        <p>
          Every toggle is reversible: shell verbs are flagged with the same{' '}
          <code className="text-ink">LegacyDisable</code> value Explorer honors, and shellex handlers
          are moved into a managed key rather than deleted. Before the very first change this
          session, Window Monitor exports a <code className="text-ink">.reg</code> backup of every
          touched registry root to your app data folder.
        </p>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto pr-1">
        {loading && !entries && (
          <div className="card flex items-center gap-3 p-4 text-sm text-ink-muted">
            <Loader2 size={16} className="animate-spin text-accent" />
            <span>Scanning context-menu entries…</span>
          </div>
        )}

        {!loading && entries?.length === 0 && (
          <div className="card grid place-items-center p-12 text-center text-sm text-ink-muted">
            No context-menu entries found.
          </div>
        )}

        {groups.map(
          ({ target, items }) =>
            items.length > 0 && (
              <section key={target} className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">
                  {TARGET_ICON[target]}
                  {target}
                  <span className="text-xs font-normal normal-case text-ink-faint">
                    ({items.length})
                  </span>
                </div>
                {items.map((entry, i) => (
                  <motion.div
                    key={entry.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i * 0.01, 0.2) }}
                    className={clsx(
                      'flex items-center gap-3 rounded-xl border border-film/5 p-3 transition-colors',
                      entry.enabled ? 'bg-base-700/40' : 'bg-base-700/20 opacity-60'
                    )}
                  >
                    <span className="w-16 shrink-0">
                      <span className="rounded-md bg-film/5 px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-muted">
                        {entry.type}
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{entry.label}</p>
                      <p className="truncate text-xs text-ink-faint">{entry.source || entry.keyPath}</p>
                    </div>
                    <ToggleSwitch on={entry.enabled} onChange={() => requestToggle(entry)} />
                  </motion.div>
                ))}
              </section>
            )
        )}
      </div>

      <ToggleConfirmDialog
        pending={pending}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={confirmToggle}
      />
    </div>
  )
}

/**
 * On/off switch matching the app's existing settings toggle, but using the
 * theme-aware `film` token for the knob instead of a raw white so it reads
 * correctly in both light and dark mode.
 */
function ToggleSwitch({ on, onChange }: { on: boolean; onChange: () => void }): JSX.Element {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onChange()
      }}
      className={clsx('relative h-6 w-11 shrink-0 rounded-full transition-colors', on ? 'bg-accent' : 'bg-film/15')}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        className={clsx('absolute top-0.5 h-5 w-5 rounded-full bg-film shadow', on ? 'left-[22px]' : 'left-0.5')}
      />
    </button>
  )
}

/**
 * Confirmation shown before every toggle. The shared `ConfirmDialog` component
 * is written for delete/reclaim actions ("permanently deleted", "Recycle
 * Bin"); this tool's action is a reversible registry flag/move, not a delete,
 * so a small dialog with accurate copy is used here instead — kept visually
 * consistent with `ConfirmDialog` (backdrop, card, spring motion, layout).
 */
function ToggleConfirmDialog({
  pending,
  busy,
  onCancel,
  onConfirm
}: {
  pending: PendingToggle | null
  busy: boolean
  onCancel: () => void
  onConfirm: () => void
}): JSX.Element {
  const disabling = pending ? !pending.nextEnabled : false
  return (
    <AnimatePresence>
      {pending && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-base-900/60 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={busy ? undefined : onCancel}
        >
          <motion.div
            className="card w-[440px] max-w-[90vw] p-6"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
                <AlertTriangle size={20} />
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-ink">
                  {disabling ? 'Disable' : 'Enable'} “{pending.entry.label}”?
                </h3>
                <p className="mt-1 text-sm text-ink-muted">
                  {disabling
                    ? pending.entry.type === 'shell'
                      ? 'Explorer will stop showing this entry. This flips a reversible LegacyDisable flag — nothing is deleted.'
                      : 'The handler is moved into a managed key, not deleted, so it can be restored exactly.'
                    : 'This restores the entry to its original location and Explorer will show it again.'}
                </p>
              </div>
            </div>

            <div className="mt-4 rounded-xl bg-base-800/60 p-3 text-xs text-ink-muted">
              <p className="truncate">
                <span className="font-semibold text-ink">{pending.entry.target}</span> ·{' '}
                {pending.entry.keyPath}
              </p>
            </div>

            <div className="mt-4 flex items-center justify-between gap-3">
              <span className="text-xs text-ink-faint">
                A <code className="text-ink-muted">.reg</code> backup is exported before the first
                change.
              </span>
              <div className="flex shrink-0 gap-2">
                <button className="btn-ghost" onClick={onCancel} disabled={busy}>
                  Cancel
                </button>
                <button className="btn-primary" onClick={onConfirm} disabled={busy}>
                  {busy ? <Loader2 size={15} className="animate-spin" /> : <MousePointerClick size={15} />}
                  {busy ? 'Working…' : disabling ? 'Disable' : 'Enable'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
