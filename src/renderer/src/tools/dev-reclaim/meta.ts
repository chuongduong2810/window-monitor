import { Boxes } from 'lucide-react'
import type { ToolMeta } from '../../tools'

/** Sidebar/registry metadata for the Dev-artifact-reclaim tool. */
const meta: ToolMeta = {
  id: 'dev-reclaim',
  label: 'Dev Reclaim',
  icon: Boxes,
  group: 'Dev',
  order: 1
}

export default meta
