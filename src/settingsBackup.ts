import type { SettingsBackup } from './calendar/backup'
import { savedPalette } from './palette'
import { loadSyncSettings } from './sync/api'
import { savedTheme } from './theme'
import { savedWeekStart } from './weekStart'

/**
 * The settings as a backup keeps them: colours, light or dark, the first day
 * of the week, and the sync server's address but never its token.
 */
export function currentSettings(): SettingsBackup {
  const { serverUrl } = loadSyncSettings()
  return {
    palette: savedPalette(),
    theme: savedTheme(),
    weekStart: savedWeekStart(),
    serverUrl: serverUrl || undefined,
  }
}
