import { motion } from 'framer-motion'
import clsx from 'clsx'

interface ProgressBarProps {
  /** Fill fraction, 0..1. */
  fraction: number
  className?: string
  /** Tailwind color class for the fill, e.g. "bg-accent". */
  color?: string
}

/**
 * Slim animated horizontal meter. The fill width springs to `fraction` on
 * change, used for per-drive usage and per-category size bars.
 */
export function ProgressBar({
  fraction,
  className,
  color = 'bg-accent'
}: ProgressBarProps): JSX.Element {
  const clamped = Math.max(0, Math.min(1, fraction))
  return (
    <div className={clsx('h-2 w-full overflow-hidden rounded-full bg-white/8', className)}>
      <motion.div
        className={clsx('h-full rounded-full', color)}
        initial={{ width: 0 }}
        animate={{ width: `${clamped * 100}%` }}
        transition={{ type: 'spring', stiffness: 120, damping: 20 }}
      />
    </div>
  )
}
