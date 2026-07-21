import {
  Trash2,
  Globe,
  Image,
  FileWarning,
  Package,
  HardDrive,
  Bot,
  type LucideIcon
} from 'lucide-react'

/**
 * Map the string `icon` keys used by the main-process scanners to concrete
 * lucide icon components, so the backend never imports React.
 */
const MAP: Record<string, LucideIcon> = {
  'trash-2': Trash2,
  globe: Globe,
  image: Image,
  'file-warning': FileWarning,
  package: Package,
  'hard-drive': HardDrive,
  bot: Bot
}

/** Resolve an icon key to a lucide component, falling back to a package icon. */
export function iconFor(key: string): LucideIcon {
  return MAP[key] ?? Package
}
