import { MousePointerClick } from 'lucide-react'
import type { ToolMeta } from '../../tools'

/** Sidebar/registry metadata for the Context-menu editor tool. */
const meta: ToolMeta = {
  id: 'context-menu',
  label: 'Context Menu',
  icon: MousePointerClick,
  group: 'System',
  order: 5
}

export default meta
