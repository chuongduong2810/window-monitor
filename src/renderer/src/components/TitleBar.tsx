import { Minus, Square, X, HardDriveDownload, Sun, Moon } from 'lucide-react'
import { useSettings } from '../lib/store'

/**
 * Custom frameless title bar. The centre region is a draggable window handle;
 * the window control buttons (and the theme toggle) opt out of dragging via the
 * `no-drag` class and call into the preload / settings bridges.
 */
export function TitleBar(): JSX.Element {
  const { settings, update } = useSettings()
  // Treat anything but explicit "light" as dark-ish for the toggle icon.
  const isDark = settings.theme !== 'light'

  return (
    <div className="drag flex h-11 shrink-0 items-center justify-between pl-4 pr-2 select-none">
      <div className="flex items-center gap-2 text-ink-muted">
        <HardDriveDownload size={16} className="text-accent" />
        <span className="text-xs font-semibold tracking-wide text-ink">Window Monitor</span>
      </div>
      <div className="no-drag flex items-center gap-1">
        <button
          onClick={() => update({ theme: isDark ? 'light' : 'dark' })}
          className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-film/10 hover:text-ink"
          aria-label="Toggle theme"
          title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {isDark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
        <button
          onClick={() => window.windowControls.minimize()}
          className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-film/10 hover:text-ink"
          aria-label="Minimize"
        >
          <Minus size={15} />
        </button>
        <button
          onClick={() => window.windowControls.maximize()}
          className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-film/10 hover:text-ink"
          aria-label="Maximize"
        >
          <Square size={12} />
        </button>
        <button
          onClick={() => window.windowControls.close()}
          className="grid h-8 w-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-danger hover:text-white"
          aria-label="Close"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  )
}
