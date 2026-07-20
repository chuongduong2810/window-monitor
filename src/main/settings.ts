import { app } from 'electron'
import { promises as fs } from 'fs'
import { join } from 'path'
import { DEFAULT_SETTINGS, type AppSettings } from '@shared/types'

/** Absolute path to the settings file inside Electron's userData dir. */
function settingsPath(): string {
  return join(app.getPath('userData'), 'settings.json')
}

/**
 * Load persisted settings, merged over defaults so new fields always have a
 * value. Missing/corrupt files fall back to {@link DEFAULT_SETTINGS}.
 */
export async function loadSettings(): Promise<AppSettings> {
  try {
    const raw = await fs.readFile(settingsPath(), 'utf-8')
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

/**
 * Persist settings to disk, merging the given patch over the current values.
 *
 * @param patch Partial settings to apply.
 * @returns The full, saved settings object.
 */
export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const current = await loadSettings()
  const next = { ...current, ...patch }
  await fs.writeFile(settingsPath(), JSON.stringify(next, null, 2), 'utf-8')
  return next
}
