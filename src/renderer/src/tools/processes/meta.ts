import { Activity } from 'lucide-react'
import type { ToolMeta } from '../../tools'

/** Sidebar/registry metadata for the Processes & Ports tool. */
const meta: ToolMeta = {
  id: 'processes',
  label: 'Processes',
  icon: Activity,
  group: 'Dev',
  order: 2
}

export default meta
