import { PackageMinus } from 'lucide-react'
import type { ToolMeta } from '../../tools'

/** Sidebar/registry metadata for the Uninstaller tool. */
const meta: ToolMeta = {
  id: 'uninstaller',
  label: 'Uninstaller',
  icon: PackageMinus,
  group: 'System',
  order: 4
}

export default meta
