import { useState } from 'react'
import { PALETTES, choosePalette, savedPalette } from './palette'
import { THEMES, chooseTheme, savedTheme } from './theme'

/** System, Light or Dark, as one segmented choice. */
export function ThemePicker() {
  const [current, setCurrent] = useState(savedTheme)

  return (
    <fieldset className="segmented theme-picker">
      <legend className="visually-hidden">Light or dark</legend>
      {THEMES.map((theme) => (
        <label key={theme.id}>
          <input
            type="radio"
            name="theme"
            checked={current === theme.id}
            onChange={() => {
              chooseTheme(theme.id)
              setCurrent(theme.id)
            }}
          />
          {theme.name}
        </label>
      ))}
    </fieldset>
  )
}

/** A row of colour swatches, one per palette, that recolours the app. */
export function PalettePicker({ labelledBy }: { labelledBy: string }) {
  const [current, setCurrent] = useState(savedPalette)

  return (
    <fieldset className="palettes" aria-labelledby={labelledBy}>
      {PALETTES.map((palette) => (
        <label key={palette.id} className="palette" data-palette={palette.id}>
          <input
            type="radio"
            name="palette"
            value={palette.id}
            checked={current === palette.id}
            onChange={() => {
              choosePalette(palette.id)
              setCurrent(palette.id)
            }}
          />
          <span className="palette-swatch" aria-hidden="true" />
          {palette.name}
        </label>
      ))}
    </fieldset>
  )
}
