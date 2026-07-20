import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, XCircle, Info } from 'lucide-react'
import { DEFAULT_SETTINGS, type AppSettings } from '@shared/types'

/* ------------------------------------------------------------------ settings */

interface SettingsContextValue {
  settings: AppSettings
  update: (patch: Partial<AppSettings>) => Promise<void>
}

const SettingsContext = createContext<SettingsContextValue>({
  settings: DEFAULT_SETTINGS,
  update: async () => {}
})

/** Access current settings and a persist-and-update function. */
export function useSettings(): SettingsContextValue {
  return useContext(SettingsContext)
}

/* --------------------------------------------------------------------- toast */

type ToastKind = 'success' | 'error' | 'info'
interface Toast {
  id: number
  kind: ToastKind
  message: string
}

const ToastContext = createContext<(kind: ToastKind, message: string) => void>(() => {})

/** Fire an ephemeral notification toast from anywhere in the tree. */
export function useToast(): (kind: ToastKind, message: string) => void {
  return useContext(ToastContext)
}

/* ------------------------------------------------------------------ provider */

/**
 * Top-level provider that loads persisted settings once and renders the toast
 * stack. Wraps the whole app so every view can read settings and raise toasts.
 */
export function AppProvider({ children }: { children: React.ReactNode }): JSX.Element {
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)

  useEffect(() => {
    window.api.getSettings().then(setSettings)
  }, [])

  const update = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await window.api.setSettings(patch)
    setSettings(next)
  }, [])

  const push = useCallback((kind: ToastKind, message: string) => {
    const id = nextId.current++
    setToasts((t) => [...t, { id, kind, message }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])

  return (
    <SettingsContext.Provider value={{ settings, update }}>
      <ToastContext.Provider value={push}>
        {children}
        <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex flex-col gap-2">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                className="glass pointer-events-auto flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm text-ink shadow-card"
                initial={{ opacity: 0, x: 40, scale: 0.9 }}
                animate={{ opacity: 1, x: 0, scale: 1 }}
                exit={{ opacity: 0, x: 40, scale: 0.9 }}
                transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              >
                {t.kind === 'success' && <CheckCircle2 size={17} className="text-good" />}
                {t.kind === 'error' && <XCircle size={17} className="text-danger" />}
                {t.kind === 'info' && <Info size={17} className="text-accent" />}
                <span className="max-w-[320px]">{t.message}</span>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </ToastContext.Provider>
    </SettingsContext.Provider>
  )
}
