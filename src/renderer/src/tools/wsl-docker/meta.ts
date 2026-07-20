import { Container } from 'lucide-react'
import type { ToolMeta } from '../../tools'

/** Sidebar/registry metadata for the WSL & Docker reclaim tool. */
const meta: ToolMeta = {
  id: 'wsl-docker',
  label: 'WSL & Docker',
  icon: Container,
  group: 'Dev',
  order: 3
}

export default meta
