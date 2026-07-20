import { useState } from 'react'
import { AnimatePresence, motion, LayoutGroup } from 'framer-motion'
import { TitleBar } from './components/TitleBar'
import { Sidebar, type ViewId } from './components/Sidebar'
import { AppProvider } from './lib/store'
import { Dashboard } from './views/Dashboard'
import { CleanupView } from './views/CleanupView'
import { LargeFilesView } from './views/LargeFilesView'
import { SuggestionsView } from './views/SuggestionsView'
import { SettingsView } from './views/SettingsView'
import { TOOLS } from './tools'

/**
 * Root application component. Owns the current view, renders the frameless
 * title bar, sidebar and the active view with an animated crossfade between
 * views. Built-in views are routed explicitly; anything else is resolved from
 * the auto-discovered tool registry. All global state lives in {@link AppProvider}.
 */
function App(): JSX.Element {
  const [view, setView] = useState<ViewId>('dashboard')

  const render = (): JSX.Element => {
    switch (view) {
      case 'dashboard':
        return <Dashboard onNavigate={setView} />
      case 'cleanup':
        return <CleanupView />
      case 'large-files':
        return <LargeFilesView />
      case 'suggestions':
        return <SuggestionsView onNavigate={setView} />
      case 'settings':
        return <SettingsView />
      default: {
        const tool = TOOLS.find((t) => t.meta.id === view)
        if (tool) {
          const Component = tool.Component
          return <Component />
        }
        return <Dashboard onNavigate={setView} />
      }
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
