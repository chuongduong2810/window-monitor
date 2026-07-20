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
import { toolsInGroup, type ToolGroup } from '../tools'

/** A navigable destination: a built-in view id or a registered tool id. */
export type ViewId = string

interface NavItem {
  id: ViewId
  label: string
  icon: LucideIcon
}

/** Built-in views, assigned to the same groups the tool registry uses. */
const DASHBOARD: NavItem = { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard }
const BUILTINS: Record<ToolGroup, NavItem[]> = {
  Cleanup: [
    { id: 'cleanup', label: 'Cleanup', icon: SprayCan },
    { id: 'large-files', label: 'Large Files', icon: FileSearch },
    { id: 'suggestions', label: 'Suggestions', icon: Sparkles }
  ],
  Dev: [],
  System: []
}
const GROUP_ORDER: ToolGroup[] = ['Cleanup', 'Dev', 'System']

interface SidebarProps {
  active: ViewId
  onNavigate: (id: ViewId) => void
}

/**
 * Left navigation rail. Groups (Cleanup / Dev / System) are assembled from the
 * built-in views plus any auto-discovered plugin tools, so new tools appear
 * automatically. The active item uses a shared-layout pill for smooth motion.
 */
export function Sidebar({ active, onNavigate }: SidebarProps): JSX.Element {
  const [version, setVersion] = useState('')

  useEffect(() => {
    window.api.getVersion().then(setVersion)
  }, [])

  const groups = GROUP_ORDER.map((group) => ({
    title: group,
    items: [
      ...BUILTINS[group],
      ...toolsInGroup(group).map((t) => ({ id: t.meta.id, label: t.meta.label, icon: t.meta.icon }))
    ]
  })).filter((g) => g.items.length > 0)

  return (
    <nav className="flex w-[212px] shrink-0 flex-col gap-3 overflow-y-auto border-r border-film/5 px-3 py-2">
      <div className="flex flex-col gap-1">
        <NavButton item={DASHBOARD} active={active === DASHBOARD.id} onClick={onNavigate} />
      </div>

      {groups.map((group) => (
        <div key={group.title} className="flex flex-col gap-1">
          <span className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest text-ink-faint">
            {group.title}
          </span>
          {group.items.map((item) => (
            <NavButton key={item.id} item={item} active={active === item.id} onClick={onNavigate} />
          ))}
        </div>
      ))}

      <div className="mt-auto pt-2">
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
