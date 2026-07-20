import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  Trash2,
  RotateCcw,
  ShieldCheck,
  Info,
  Palette,
  Monitor,
  Moon,
  Sun,
  RefreshCw,
  DownloadCloud
} from 'lucide-react'
import clsx from 'clsx'
import type { ThemeMode, UpdateStatus } from '@shared/types'
import { PageHeader } from '../components/PageHeader'
import { useSettings, useToast } from '../lib/store'

/** Human-readable line describing the current auto-update state. */
function updateText(status: UpdateStatus | null): string {
  switch (status?.state) {
    case 'checking':
      return 'Checking for updates…'
    case 'available':
      return `Update v${status.version} found — downloading…`
    case 'downloading':
      return `Downloading update… ${status.percent}%`
    case 'downloaded':
      return `Update v${status.version} ready to install.`
    case 'not-available':
      return 'You’re on the latest version.'
    case 'error':
      return `Couldn’t check for updates: ${status.message}`
    default:
      return 'Automatically checks for updates on launch.'
  }
}

/**
 * Settings view: appearance (theme), deletion mode, safety, and updates/about.
 * Every change persists immediately via the settings store.
 */
export function SettingsView(): JSX.Element {
  const { settings, update } = useSettings()
  const toast = useToast()
  const [version, setVersion] = useState('')
  const [status, setStatus] = useState<UpdateStatus | null>(null)

  useEffect(() => {
    window.api.getVersion().then(setVersion)
    return window.api.onUpdateStatus(setStatus)
  }, [])

  const checkForUpdates = (): void => {
    setStatus({ state: 'checking' })
    window.api.checkForUpdates()
    toast('info', 'Checking for updates…')
  }

  const themes: { id: ThemeMode; label: string; icon: React.ReactNode }[] = [
    { id: 'system', label: 'System', icon: <Monitor size={18} /> },
    { id: 'dark', label: 'Dark', icon: <Moon size={18} /> },
    { id: 'light', label: 'Light', icon: <Sun size={18} /> }
  ]

  return (
    <div className="flex h-full flex-col gap-5 overflow-y-auto pr-1">
      <PageHeader title="Settings" subtitle="Personalize Window Monitor and control how it removes files." />

      <Section title="Appearance" icon={<Palette size={16} />}>
        <div className="grid grid-cols-3 gap-3">
          {themes.map((t) => (
            <button
              key={t.id}
              onClick={() => update({ theme: t.id })}
              className={clsx(
                'card flex flex-col items-center gap-2 p-4 transition-all',
                settings.theme === t.id ? 'ring-2 ring-accent/50' : 'hover:border-film/10'
              )}
            >
              <span
                className={clsx(
                  'grid h-10 w-10 place-items-center rounded-xl',
                  settings.theme === t.id ? 'bg-accent/15 text-accent' : 'bg-film/5 text-ink-muted'
                )}
              >
                {t.icon}
              </span>
              <span className="text-sm font-medium text-ink">{t.label}</span>
            </button>
          ))}
        </div>
      </Section>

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

      <Section title="Updates" icon={<DownloadCloud size={16} />}>
        <div className="card flex items-center justify-between gap-4 p-4">
          <div className="min-w-0">
            <p className="font-medium text-ink">Version {version || '—'}</p>
            <p className="truncate text-xs text-ink-muted">{updateText(status)}</p>
          </div>
          {status?.state === 'downloaded' ? (
            <button className="btn-primary" onClick={() => window.api.quitAndInstall()}>
              <DownloadCloud size={15} />
              Restart &amp; install
            </button>
          ) : (
            <button
              className="btn-ghost"
              onClick={checkForUpdates}
              disabled={status?.state === 'checking' || status?.state === 'downloading'}
            >
              <RefreshCw
                size={15}
                className={
                  status?.state === 'checking' || status?.state === 'downloading'
                    ? 'animate-spin'
                    : ''
                }
              />
              Check for updates
            </button>
          )}
        </div>
      </Section>

      <div className="card flex items-start gap-3 p-4 text-sm text-ink-muted">
        <Info size={18} className="mt-0.5 shrink-0 text-accent" />
        <p>
          Window Monitor only targets well-known temporary, cache and package-manager
          locations. Files currently in use are skipped automatically. The large-file
          finder never deletes anything without your explicit selection.
        </p>
      </div>

      <p className="pb-2 text-center text-xs text-ink-faint">
        Window Monitor {version && `v${version}`} · © {new Date().getFullYear()} Chuong Nguyen ·
        MIT License
      </p>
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
          : 'hover:border-film/10'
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
        on ? 'bg-accent' : 'bg-film/15'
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
