import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from 'react'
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

/* --------------------------------------------------------------- scan cache */

interface ScanCache {
  get: <T>(key: string) => T | undefined
  set: (key: string, value: unknown) => void
  /** Remove a single cached entry. */
  clear: (key: string) => void
  /** Drop every cached scan result (call after the disk changes). */
  clearAll: () => void
}

const ScanCacheContext = createContext<ScanCache>({
  get: () => undefined,
  set: () => {},
  clear: () => {},
  clearAll: () => {}
})

/**
 * Access the in-memory scan-result cache. Results are keyed (typically by view)
 * so switching tabs restores prior results instantly instead of re-scanning.
 * The cache lives for the app session and is dropped on reload.
 */
export function useScanCache(): ScanCache {
  return useContext(ScanCacheContext)
}

/**
 * Load a resource once and keep it cached across tab switches. Returns the
 * cached value immediately when present; otherwise runs `loader` and stores the
 * result. `refresh()` forces a re-run and updates the cache.
 *
 * @param key Stable cache key (usually the view id).
 * @param loader Async producer of the resource. Its identity may change between
 *               renders — only `key` drives automatic re-execution.
 */
export function useCachedResource<T>(
  key: string,
  loader: () => Promise<T>
): { data: T | undefined; loading: boolean; refresh: () => Promise<void> } {
  const cache = useScanCache()
  const loaderRef = useRef(loader)
  loaderRef.current = loader
  const [data, setData] = useState<T | undefined>(() => cache.get<T>(key))
  const [loading, setLoading] = useState(cache.get<T>(key) === undefined)

  const load = useCallback(
    async (force: boolean) => {
      if (!force) {
        const cached = cache.get<T>(key)
        if (cached !== undefined) {
          setData(cached)
          setLoading(false)
          return
        }
      }
      setLoading(true)
      const result = await loaderRef.current()
      cache.set(key, result)
      setData(result)
      setLoading(false)
    },
    [key, cache]
  )

  useEffect(() => {
    const cached = cache.get<T>(key)
    if (cached === undefined) void load(false)
    else setData(cached)
    // Only the key should retrigger; loader is read via ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  return { data, loading, refresh: () => load(true) }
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

  // Apply the colour theme to <html> as a `dark`/`light` class. When the theme
  // is "system", follow the OS preference and react to live changes.
  useEffect(() => {
    const root = document.documentElement
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = (): void => {
      const isDark = settings.theme === 'system' ? media.matches : settings.theme === 'dark'
      root.classList.toggle('dark', isDark)
      root.classList.toggle('light', !isDark)
    }
    apply()
    if (settings.theme === 'system') {
      media.addEventListener('change', apply)
      return () => media.removeEventListener('change', apply)
    }
    return undefined
  }, [settings.theme])

  const update = useCallback(async (patch: Partial<AppSettings>) => {
    const next = await window.api.setSettings(patch)
    setSettings(next)
  }, [])

  const push = useCallback((kind: ToastKind, message: string) => {
    const id = nextId.current++
    setToasts((t) => [...t, { id, kind, message }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200)
  }, [])

  const cacheRef = useRef<Map<string, unknown>>(new Map())
  const scanCache = useMemo<ScanCache>(
    () => ({
      get: <T,>(key: string) => cacheRef.current.get(key) as T | undefined,
      set: (key, value) => {
        cacheRef.current.set(key, value)
      },
      clear: (key) => {
        cacheRef.current.delete(key)
      },
      clearAll: () => {
        cacheRef.current.clear()
      }
    }),
    []
  )

  return (
    <SettingsContext.Provider value={{ settings, update }}>
      <ScanCacheContext.Provider value={scanCache}>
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
      </ScanCacheContext.Provider>
    </SettingsContext.Provider>
  )
}
