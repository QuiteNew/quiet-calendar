import type { HabitNote } from '../src/notifications/habitNote.ts'

/** The most Windows takes as the id of a notification. */
const LONGEST_ID = 64

/**
 * The id of the notification for `habit`, which says by itself what its button
 * notes down: Windows gives it back even when the app was quit in between and
 * is started by the press. Null when it can't, as with an id too long, which
 * only an imported file could bring.
 */
export function noteId(habit: unknown): string | null {
  const { id, day } = Object(habit) as Record<string, unknown>
  const text = `${id}@${day}`
  if (!id || !day || text.length > LONGEST_ID) return null
  return text
}

/**
 * The habit whose button was pressed, from what Windows says about it, such as
 * `type=action&action=0&tag=reading@2026-12-30`.
 */
export function pressedHabit(said: string): HabitNote | null {
  const found = /^type=action&.*?\btag=(.+)@(\d{4}-\d\d-\d\d)$/s.exec(said)
  return found && { id: found[1], day: found[2] }
}
