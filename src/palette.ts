import { keepNativeCopy } from './nativeCopy'
import { readLocally, saveLocally } from './localSave'

/** The colour palettes the app offers. Their colours live in index.css. */
export const PALETTES = [
  { id: 'green', name: 'Green' },
  { id: 'blue', name: 'Blue' },
  { id: 'plum', name: 'Plum' },
  { id: 'clay', name: 'Clay' },
  { id: 'graphite', name: 'Graphite' },
] as const

export type PaletteId = (typeof PALETTES)[number]['id']

export const PALETTE_KEY = 'quiet-calendar:palette'

/** The palette picked in Settings, or green if none was picked yet. */
export function savedPalette(): PaletteId {
  const saved = readLocally(PALETTE_KEY)
  return PALETTES.find((palette) => palette.id === saved)?.id ?? 'green'
}

/**
 * Colours the page with a palette, including the browser's own bar, which
 * takes the paper colour in light mode and the darkest night shade in dark.
 */
export function applyPalette(id: PaletteId): void {
  const root = document.documentElement
  root.dataset.palette = id
  const style = getComputedStyle(root)
  const dark = root.dataset.theme === 'dark'
  const bar = style.getPropertyValue(dark ? '--night-1' : '--paper').trim()
  for (const meta of document.querySelectorAll<HTMLMetaElement>(
    'meta[name="theme-color"]',
  )) {
    meta.content = bar
  }
}

/** Switches to a palette and remembers it. */
export function choosePalette(id: PaletteId): void {
  saveLocally(PALETTE_KEY, id)
  keepNativeCopy(PALETTE_KEY, id)
  applyPalette(id)
}
