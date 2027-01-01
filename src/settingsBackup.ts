import type { SettingsBackup } from './calendar/backup'
import { PALETTES, choosePalette, savedPalette } from './palette'
import { cleanServerUrl, loadSyncSettings } from './sync/api'
import { THEMES, chooseTheme, savedTheme } from './theme'
import { chooseOnTravel, savedOnTravel } from './timeZone'
import {
  chooseWeekNumbers,
  chooseWeekStart,
  savedWeekNumbers,
  savedWeekStart,
} from './weekStart'

/**
 * The settings as a backup keeps them: colours, light or dark, the first day
 * of the week and whether weeks show their number, what times do in another
 * time zone, and the sync server's address but never its token.
 */
export function currentSettings(): SettingsBackup {
  const { serverUrl } = loadSyncSettings()
  return {
    palette: savedPalette(),
    theme: savedTheme(),
    weekStart: savedWeekStart(),
    weekNumbers: savedWeekNumbers() ? 'on' : 'off',
    onTravel: savedOnTravel(),
    serverUrl: serverUrl || undefined,
  }
}

/**
 * Applies settings from a backup and says which changed. A value this
 * version doesn't know is skipped. The server address is only offered to
 * `keepServerUrl`, which keeps it while sync is off and ignores it otherwise.
 */
export function applySettings(
  settings: SettingsBackup,
  keepServerUrl: (url: string) => boolean,
): string[] {
  const changed: string[] = []
  const palette = PALETTES.find((x) => x.id === settings.palette)
  if (palette && palette.id !== savedPalette()) {
    choosePalette(palette.id)
    changed.push('colour')
  }
  const theme = THEMES.find((x) => x.id === settings.theme)
  if (theme && theme.id !== savedTheme()) {
    chooseTheme(theme.id)
    changed.push('light or dark')
  }
  const weekStart = settings.weekStart
  if (
    (weekStart === 'monday' || weekStart === 'sunday') &&
    weekStart !== savedWeekStart()
  ) {
    chooseWeekStart(weekStart)
    changed.push('first day of the week')
  }
  const { weekNumbers } = settings
  if (
    (weekNumbers === 'on' || weekNumbers === 'off') &&
    (weekNumbers === 'on') !== savedWeekNumbers()
  ) {
    chooseWeekNumbers(weekNumbers === 'on')
    changed.push('week numbers')
  }
  const { onTravel } = settings
  if (
    (onTravel === 'keep' || onTravel === 'move') &&
    onTravel !== savedOnTravel()
  ) {
    chooseOnTravel(onTravel)
    changed.push('times when the time zone changes')
  }
  const url =
    settings.serverUrl === undefined ? null : cleanServerUrl(settings.serverUrl)
  if (url && keepServerUrl(url)) changed.push('sync server address')
  return changed
}
