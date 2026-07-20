import { useState } from 'react'
import { AnimatePresence, motion, LayoutGroup } from 'framer-motion'
import { TitleBar } from './components/TitleBar'
import { Sidebar, type ViewId } from './components/Sidebar'
import { AppProvider } from './lib/store'
import { Dashboard } from './views/Dashboard'
import { TempView } from './views/TempView'
import { CacheView } from './views/CacheView'
import { DevCacheView } from './views/DevCacheView'
import { LargeFilesView } from './views/LargeFilesView'
import { SuggestionsView } from './views/SuggestionsView'
import { SettingsView } from './views/SettingsView'

/**
 * Root application component. Owns the current view, renders the frameless
 * title bar, sidebar and the active view with an animated crossfade between
 * views. All global state (settings, toasts) lives in {@link AppProvider}.
 */
function App(): JSX.Element {
  const [view, setView] = useState<ViewId>('dashboard')

  const render = (): JSX.Element => {
    switch (view) {
      case 'dashboard':
        return <Dashboard onNavigate={setView} />
      case 'temp':
        return <TempView />
      case 'caches':
        return <CacheView />
      case 'devcaches':
        return <DevCacheView />
      case 'large-files':
        return <LargeFilesView />
      case 'suggestions':
        return <SuggestionsView onNavigate={setView} />
      case 'settings':
        return <SettingsView />
    }
  }

  return (
    <AppProvider>
      <div className="relative flex h-full flex-col bg-base-900">
        {/* Ambient background glow */}
        <div className="pointer-events-none absolute inset-0 bg-radial-fade" />
        <div className="pointer-events-none absolute -left-40 top-1/3 h-96 w-96 rounded-full bg-accent/10 blur-[120px]" />

        <TitleBar />
        <div className="relative flex min-h-0 flex-1">
          <LayoutGroup>
            <Sidebar active={view} onNavigate={setView} />
          </LayoutGroup>
          <main className="min-w-0 flex-1 overflow-hidden p-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={view}
                className="h-full"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.22, ease: 'easeOut' }}
              >
                {render()}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>
      </div>
    </AppProvider>
  )
}

export default App
