import { keepNativeCopy } from './nativeCopy'
import { readLocally, saveLocally } from './localSave'
import { applyPalette, savedPalette } from './palette'

/** Light or dark: following the system, or always one of them. */
export const THEMES = [
  { id: 'system', name: 'System' },
  { id: 'light', name: 'Light' },
  { id: 'dark', name: 'Dark' },
] as const

export type ThemeId = (typeof THEMES)[number]['id']

/** index.html reads the same key before the page is drawn. */
export const THEME_KEY = 'quiet-calendar:theme'

const systemDark = () => window.matchMedia('(prefers-color-scheme: dark)')

/** The theme picked in Settings, or following the system if none was. */
export function savedTheme(): ThemeId {
  const saved = readLocally(THEME_KEY)
  return THEMES.find((theme) => theme.id === saved)?.id ?? 'system'
}

/**
 * Marks the page light or dark for index.css, and recolours the browser's
 * own bar to match through the palette.
 */
export function applyTheme(id: ThemeId): void {
  const dark = id === 'dark' || (id === 'system' && systemDark().matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  applyPalette(savedPalette())
}

/** Switches to a theme and remembers it. */
export function chooseTheme(id: ThemeId): void {
  saveLocally(THEME_KEY, id)
  keepNativeCopy(THEME_KEY, id)
  applyTheme(id)
}

/** Keeps following the system when it switches, while System is picked. */
export function followSystemTheme(): void {
  systemDark().addEventListener('change', () => {
    if (savedTheme() === 'system') applyTheme('system')
  })
}
