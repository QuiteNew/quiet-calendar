import { PALETTE_KEY } from './palette'
import { THEME_KEY, applyTheme, savedTheme } from './theme'
import { TIME_ZONE_KEY } from './timeZone'
import { WEEK_START_KEY, applyWeekStart, savedWeekStart } from './weekStart'

/**
 * Applies the colour, light or dark, and the first day of the week when
 * another tab or window of the app changes them, then calls `changed` so
 * the calendar and the pickers can follow, also for times and time zones. Returns a function to stop.
 */
export function onSettingsFromElsewhere(changed: () => void): () => void {
  const onStorage = (e: StorageEvent) => {
    if (e.key === PALETTE_KEY || e.key === THEME_KEY) {
      // Applying the theme applies the saved palette with it.
      applyTheme(savedTheme())
    } else if (e.key === WEEK_START_KEY) {
      applyWeekStart(savedWeekStart())
    } else if (e.key !== TIME_ZONE_KEY) {
      return
    }
    changed()
  }
  window.addEventListener('storage', onStorage)
  return () => window.removeEventListener('storage', onStorage)
}
