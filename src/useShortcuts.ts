import { useEffect } from 'react'

/**
 * Runs `keys[key]` when that key is pressed on its own, such as "n" or
 * "ArrowLeft". Keys typed into a field, pressed with Ctrl, Alt or Cmd, or
 * already handled by something on the page, like the arrows in the month
 * grid, are left alone, and so is everything while the sheet or a small panel
 * is open.
 */
export function useShortcuts(keys: Record<string, () => void>) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return
      const target = e.target as HTMLElement
      if (
        target.closest(
          'input, textarea, select, [contenteditable], dialog, [popover]',
        )
      )
        return
      const run = keys[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!run) return
      e.preventDefault()
      run()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })
}
