import { motion } from 'framer-motion'
import { FolderOpen, Check } from 'lucide-react'
import clsx from 'clsx'
import type { CleanupCategory } from '@shared/types'
import { ProgressBar } from './ProgressBar'
import { iconFor } from '../lib/icons'
import { formatBytes } from '../lib/format'

interface CategoryRowProps {
  category: CleanupCategory
  /** Whether this category is currently selected for cleanup. */
  selected: boolean
  /** Largest category size in the list, used to scale the size bar. */
  maxSize: number
  /** Entrance-animation index (staggers the fade-in). */
  index: number
  onToggle: (id: string) => void
}

/**
 * A single selectable cleanup-category row: icon, name + safety badge,
 * description, a size bar, the reclaimable size / file count, an open-folder
 * shortcut, and a selection checkbox. Empty categories render as non-selectable
 * "Clean" rows. Shared by the unified Cleanup view.
 */
export function CategoryRow({
  category,
  selected,
  maxSize,
  index,
  onToggle
}: CategoryRowProps): JSX.Element {
  const Icon = iconFor(category.icon)
  const empty = category.size === 0

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index * 0.04, 0.3) }}
      className={clsx(
        'card group flex items-center gap-4 p-4 transition-colors',
        !empty && 'cursor-pointer hover:border-accent/30',
        selected && !empty && 'ring-1 ring-accent/40'
      )}
      onClick={() => !empty && onToggle(category.id)}
    >
      <div
        className={clsx(
          'grid h-11 w-11 shrink-0 place-items-center rounded-xl',
          empty ? 'bg-white/5 text-ink-faint' : 'bg-accent/15 text-accent'
        )}
      >
        <Icon size={20} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate font-medium text-ink">{category.name}</span>
          {category.safe && (
            <span className="rounded-md bg-good/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-good">
              Safe
            </span>
          )}
        </div>
        <p className="truncate text-xs text-ink-muted">{category.description}</p>
        <div className="mt-2 max-w-md">
          <ProgressBar
            fraction={category.size / maxSize}
            color={empty ? 'bg-white/10' : 'bg-accent'}
          />
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className={clsx('font-semibold', empty ? 'text-ink-faint' : 'text-ink')}>
          {empty ? 'Clean' : formatBytes(category.size)}
        </span>
        <span className="text-[11px] text-ink-faint">
          {category.fileCount.toLocaleString()} files
        </span>
      </div>

      <button
        className="no-drag grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink-faint opacity-0 transition-all hover:bg-white/10 hover:text-ink group-hover:opacity-100"
        onClick={(e) => {
          e.stopPropagation()
          const dir = category.locations.find((l) => l.exists)?.path
          if (dir) window.api.openPath(dir)
        }}
        title="Open folder"
      >
        <FolderOpen size={15} />
      </button>

      {!empty && (
        <div
          className={clsx(
            'grid h-6 w-6 shrink-0 place-items-center rounded-md border transition-colors',
            selected ? 'border-accent bg-accent text-white' : 'border-white/15 text-transparent'
          )}
        >
          <Check size={14} />
        </div>
      )}
    </motion.div>
  )
}

/** Shimmering placeholder row shown while a scan is in progress. */
export function SkeletonRow(): JSX.Element {
  return (
    <div className="card relative flex items-center gap-4 overflow-hidden p-4">
      <div className="h-11 w-11 rounded-xl bg-white/5" />
      <div className="flex-1 space-y-2">
        <div className="h-3 w-40 rounded bg-white/5" />
        <div className="h-2 w-full max-w-md rounded bg-white/5" />
      </div>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/5 to-transparent" />
    </div>
  )
}
