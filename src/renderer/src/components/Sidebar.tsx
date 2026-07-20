import { motion } from 'framer-motion'
import {
  LayoutDashboard,
  Trash2,
  Globe,
  TerminalSquare,
  FileSearch,
  Sparkles,
  Settings,
  type LucideIcon
} from 'lucide-react'
import clsx from 'clsx'

/** The set of top-level views, in sidebar order. */
export type ViewId =
  | 'dashboard'
  | 'temp'
  | 'caches'
  | 'devcaches'
  | 'large-files'
  | 'suggestions'
  | 'settings'

interface NavItem {
  id: ViewId
  label: string
  icon: LucideIcon
}

const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'temp', label: 'Temp Files', icon: Trash2 },
  { id: 'caches', label: 'App Caches', icon: Globe },
  { id: 'devcaches', label: 'Dev Caches', icon: TerminalSquare },
  { id: 'large-files', label: 'Large Files', icon: FileSearch },
  { id: 'suggestions', label: 'Suggestions', icon: Sparkles }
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
  return (
    <nav className="flex w-[212px] shrink-0 flex-col gap-1 border-r border-white/5 px-3 py-2">
      <div className="flex flex-col gap-1">
        {NAV.map((item) => (
          <NavButton key={item.id} item={item} active={active === item.id} onClick={onNavigate} />
        ))}
      </div>
      <div className="mt-auto">
        <NavButton
          item={{ id: 'settings', label: 'Settings', icon: Settings }}
          active={active === 'settings'}
          onClick={onNavigate}
        />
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
