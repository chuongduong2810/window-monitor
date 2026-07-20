import { Rocket } from 'lucide-react'
import type { ToolMeta } from '../../tools'

/** Sidebar/registry metadata for the Startup manager tool. */
const meta: ToolMeta = {
  id: 'startup',
  label: 'Startup',
  icon: Rocket,
  group: 'System',
  order: 2
}

export default meta
