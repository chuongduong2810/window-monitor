import { motion } from 'framer-motion'
import { Trash2, RotateCcw, ShieldCheck, Info } from 'lucide-react'
import clsx from 'clsx'
import type { DeleteMode } from '@shared/types'
import { PageHeader } from '../components/PageHeader'
import { useSettings } from '../lib/store'

/**
 * Settings view. Lets the user choose how deletions happen (permanent vs
 * Recycle Bin) and whether a confirmation is required. Changes persist
 * immediately via the settings store.
 */
export function SettingsView(): JSX.Element {
  const { settings, update } = useSettings()

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto pr-1">
      <PageHeader title="Settings" subtitle="Control how Window Monitor removes files." />

      <Section title="Deletion mode" icon={<Trash2 size={16} />}>
        <div className="grid grid-cols-2 gap-3">
          <ModeCard
            active={settings.deleteMode === 'permanent'}
            onClick={() => update({ deleteMode: 'permanent' })}
            icon={<Trash2 size={18} />}
            title="Permanent"
            body="Files are deleted immediately and cannot be recovered."
            accent="danger"
          />
          <ModeCard
            active={settings.deleteMode === 'recycle'}
            onClick={() => update({ deleteMode: 'recycle' })}
            icon={<RotateCcw size={18} />}
            title="Recycle Bin"
            body="Files go to the Recycle Bin so you can restore them later."
            accent="accent"
          />
        </div>
      </Section>

      <Section title="Safety" icon={<ShieldCheck size={16} />}>
        <label className="card flex cursor-pointer items-center justify-between p-4">
          <div>
            <p className="font-medium text-ink">Confirm before deleting</p>
            <p className="text-xs text-ink-muted">
              Always show a summary of what will be removed before it happens.
            </p>
          </div>
          <Toggle
            on={settings.confirmBeforeDelete}
            onChange={(v) => update({ confirmBeforeDelete: v })}
          />
        </label>
      </Section>

      <div className="card flex items-start gap-3 p-4 text-sm text-ink-muted">
        <Info size={18} className="mt-0.5 shrink-0 text-accent" />
        <p>
          Window Monitor only targets well-known temporary, cache and package-manager
          locations. Files currently in use are skipped automatically. The large-file
          finder never deletes anything without your explicit selection.
        </p>
      </div>
    </div>
  )
}

function Section({
  title,
  icon,
  children
}: {
  title: string
  icon: React.ReactNode
  children: React.ReactNode
}): JSX.Element {
  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-3"
    >
      <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">
        {icon}
        {title}
      </div>
      {children}
    </motion.section>
  )
}

function ModeCard({
  active,
  onClick,
  icon,
  title,
  body,
  accent
}: {
  active: boolean
  onClick: () => void
  icon: React.ReactNode
  title: string
  body: string
  accent: 'danger' | 'accent'
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      className={clsx(
        'card p-4 text-left transition-all',
        active
          ? accent === 'danger'
            ? 'ring-2 ring-danger/50'
            : 'ring-2 ring-accent/50'
          : 'hover:border-white/10'
      )}
    >
      <div
        className={clsx(
          'grid h-10 w-10 place-items-center rounded-xl',
          accent === 'danger' ? 'bg-danger/15 text-danger' : 'bg-accent/15 text-accent'
        )}
      >
        {icon}
      </div>
      <p className="mt-3 font-semibold text-ink">{title}</p>
      <p className="mt-1 text-xs text-ink-muted">{body}</p>
    </button>
  )
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }): JSX.Element {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className={clsx(
        'relative h-6 w-11 shrink-0 rounded-full transition-colors',
        on ? 'bg-accent' : 'bg-white/15'
      )}
    >
      <motion.span
        layout
        transition={{ type: 'spring', stiffness: 500, damping: 32 }}
        className={clsx(
          'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow',
          on ? 'left-[22px]' : 'left-0.5'
        )}
      />
    </button>
  )
}
