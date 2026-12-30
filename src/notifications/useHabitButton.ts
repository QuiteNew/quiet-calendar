import { useEffect, useEffectEvent } from 'react'
import { desktop } from '../desktop'
import type { HabitNote } from './habitNote'

/**
 * Calls `onNote` when the button on a habit's notification is pressed, also
 * while the window is closed to the tray.
 */
export function useHabitButton(onNote: (note: HabitNote) => void) {
  const note = useEffectEvent(onNote)

  useEffect(() => {
    if (!desktop) return
    const app = desktop
    const take = () => {
      app
        .takeHabits()
        .then((habits) => habits.forEach((x) => note(x)))
        .catch(() => {})
    }
    // One may have been pressed before the page was there, which then started
    // the app.
    take()
    return app.onHabit(take)
  }, [])
}
