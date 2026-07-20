import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  SprayCan,
  FileSearch,
  Sparkles,
  Settings,
  type LucideIcon
} from 'lucide-react'
import clsx from 'clsx'

/** The set of top-level views. */
export type ViewId = 'dashboard' | 'cleanup' | 'large-files' | 'suggestions' | 'settings'

interface NavItem {
  id: ViewId
  label: string
  icon: LucideIcon
}

/**
 * Sidebar navigation grouped into labelled sections. Grouping keeps the rail
 * readable as more tools are added to Window Monitor over time — new tools slot
 * into the relevant group (or a new one) rather than growing one flat list.
 */
interface NavGroup {
  /** Section heading, or undefined for the top (Dashboard) group. */
  title?: string
  items: NavItem[]
}

const GROUPS: NavGroup[] = [
  { items: [{ id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    title: 'Tools',
    items: [
      { id: 'cleanup', label: 'Cleanup', icon: SprayCan },
      { id: 'large-files', label: 'Large Files', icon: FileSearch },
      { id: 'suggestions', label: 'Suggestions', icon: Sparkles }
    ]
  }
]

interface SidebarProps {
  active: ViewId
  onNavigate: (id: ViewId) => void
}

/**
 * Left navigation rail. The active item is highlighted with a shared-layout
 * pill (`layoutId`) so selection animates smoothly between items.
 */
export function Sidebar({ active, onNavigate }: SidebarProps): JSX.Element {
  const [version, setVersion] = useState('')

  useEffect(() => {
    window.api.getVersion().then(setVersion)
  }, [])

  return (
    <nav className="flex w-[212px] shrink-0 flex-col gap-3 border-r border-film/5 px-3 py-2">
      {GROUPS.map((group, gi) => (
        <div key={group.title ?? gi} className="flex flex-col gap-1">
          {group.title && (
            <span className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest text-ink-faint">
              {group.title}
            </span>
          )}
          {group.items.map((item) => (
            <NavButton key={item.id} item={item} active={active === item.id} onClick={onNavigate} />
          ))}
        </div>
      ))}
      <div className="mt-auto">
        <NavButton
          item={{ id: 'settings', label: 'Settings', icon: Settings }}
          active={active === 'settings'}
          onClick={onNavigate}
        />
        <p className="px-3 pt-2 text-[11px] text-ink-faint">
          Window Monitor{version ? ` v${version}` : ''}
        </p>
      </div>
    </nav>
  )
}

function NavButton({
  item,
  active,
  onClick
}: {
  item: NavItem
  active: boolean
  onClick: (id: ViewId) => void
}): JSX.Element {
  const Icon = item.icon
  return (
    <button
      onClick={() => onClick(item.id)}
      className={clsx(
        'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
        active ? 'text-white' : 'text-ink-muted hover:text-ink'
      )}
    >
      {active && (
        <motion.div
          layoutId="nav-active"
          className="absolute inset-0 rounded-xl bg-accent/15 ring-1 ring-accent/30"
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        />
      )}
      <Icon size={18} className={clsx('relative z-10', active && 'text-accent')} />
      <span className="relative z-10">{item.label}</span>
    </button>
  )
}
