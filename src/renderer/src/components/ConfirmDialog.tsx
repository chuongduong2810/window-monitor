import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Trash2, RotateCcw } from 'lucide-react'
import type { DeleteMode } from '@shared/types'

interface ConfirmDialogProps {
  open: boolean
  title: string
  /** Lines describing exactly what will be removed. */
  lines: string[]
  /** Total bytes that will be reclaimed, pre-formatted. */
  sizeLabel: string
  mode: DeleteMode
  busy?: boolean
  onCancel: () => void
  onConfirm: () => void
}

/**
 * Modal shown before any destructive cleanup. It states the delete mode
 * (permanent vs Recycle Bin), the amount to be freed, and an itemised list, so
 * the action is never a surprise. Backdrop and panel animate in/out.
 */
export function ConfirmDialog({
  open,
  title,
  lines,
  sizeLabel,
  mode,
  busy,
  onCancel,
  onConfirm
}: ConfirmDialogProps): JSX.Element {
  const permanent = mode === 'permanent'
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={busy ? undefined : onCancel}
        >
          <motion.div
            className="card w-[440px] max-w-[90vw] p-6"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ type: 'spring', stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                  permanent ? 'bg-danger/15 text-danger' : 'bg-accent/15 text-accent'
                }`}
              >
                {permanent ? <AlertTriangle size={20} /> : <RotateCcw size={20} />}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-ink">{title}</h3>
                <p className="mt-1 text-sm text-ink-muted">
                  {permanent
                    ? 'These items will be permanently deleted and cannot be recovered.'
                    : 'These items will be sent to the Recycle Bin.'}
                </p>
              </div>
            </div>

            <div className="mt-4 max-h-40 overflow-y-auto rounded-xl bg-base-800/60 p-3 text-xs text-ink-muted">
              <ul className="space-y-1">
                {lines.map((l, i) => (
                  <li key={i} className="truncate">
                    {l}
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-4 flex items-center justify-between">
              <span className="text-sm text-ink-muted">
                Reclaims <span className="font-semibold text-good">{sizeLabel}</span>
              </span>
              <div className="flex gap-2">
                <button className="btn-ghost" onClick={onCancel} disabled={busy}>
                  Cancel
                </button>
                <button
                  className={permanent ? 'btn-danger' : 'btn-primary'}
                  onClick={onConfirm}
                  disabled={busy}
                >
                  <Trash2 size={15} />
                  {busy ? 'Cleaning…' : permanent ? 'Delete' : 'Recycle'}
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
