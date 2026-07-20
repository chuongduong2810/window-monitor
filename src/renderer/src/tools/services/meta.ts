import { ServerCog } from 'lucide-react'
import type { ToolMeta } from '../../tools'

/** Sidebar/registry metadata for the Services-manager tool. */
const meta: ToolMeta = {
  id: 'services',
  label: 'Services',
  icon: ServerCog,
  group: 'System',
  order: 3
}

export default meta
