import type { Pressed } from '../src/notifications/habitNote.ts'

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

const ESCAPED: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
}
const escaped = (text: string) => text.replace(/[&<>"]/g, (x) => ESCAPED[x])

/**
 * The reminder of the line about `day` as Windows wants its notifications
 * written. For others that is left to Electron, but then Windows doesn't say
 * which of them was clicked. Null when `day` is no day.
 */
export function lineToast(
  title: string,
  body: string,
  day: unknown,
): string | null {
  if (typeof day !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(day)) return null
  const texts = [title, body].map((x) => `<text>${escaped(x)}</text>`).join('')
  return (
    `<toast launch="${escaped(`type=click&line=${day}`)}"><visual>` +
    `<binding template="ToastGeneric">${texts}</binding></visual></toast>`
  )
}

/**
 * What was pressed, from what Windows says about it: the button of a habit, as
 * `type=action&action=0&tag=reading@2026-12-30`, or the reminder of the line
 * about a day, as `type=click&line=2026-12-30`. Null for any other.
 */
export function whatWasPressed(said: string): Pressed | null {
  const habit = /^type=action&.*?\btag=(.+)@(\d{4}-\d\d-\d\d)$/s.exec(said)
  if (habit) return { habit: { id: habit[1], day: habit[2] } }
  const line = /^type=click&line=(\d{4}-\d\d-\d\d)$/.exec(said)
  return line && { line: line[1] }
}
