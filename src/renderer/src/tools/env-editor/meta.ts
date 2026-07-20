import { Variable } from 'lucide-react'
import type { ToolMeta } from '../../tools'

/** Sidebar/registry metadata for the Env Editor tool. */
const meta: ToolMeta = {
  id: 'env-editor',
  label: 'Env Editor',
  icon: Variable,
  group: 'System',
  order: 1
}

export default meta
