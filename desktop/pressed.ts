import type { Pressed, Shown } from '../src/notifications/habitNote.ts'

/** The most Windows takes as the id of a notification. */
const LONGEST_ID = 64

/**
 * The id of the notification for `habit`, so that a later one of the same day
 * takes its place. Null when Windows wouldn't take it, as with an id too long,
 * which only an imported file could bring.
 */
export function noteId(habit: Pressed['habit']): string | null {
  const text = habit && `${habit.id}@${habit.day}`
  return text && text.length <= LONGEST_ID ? text : null
}

const ESCAPED: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
}
/** Everything that can't be in XML at all, not even escaped. */
const NOT_IN_XML = /[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu
const escaped = (text: string) =>
  text.replace(NOT_IN_XML, '').replace(/[&<>"]/g, (x) => ESCAPED[x])

/**
 * What Windows gives back when a button is pressed. It says by itself what that
 * does, as the app may have been quit in between and be started by the press.
 */
const saidBy = ({ habit, snooze }: Pressed) =>
  habit
    ? `type=action&action=0&tag=${habit.id}@${habit.day}`
    : `type=action&snooze=${snooze?.minutes}&key=${snooze?.key}`

/**
 * A reminder as Windows wants its notifications written. Electron can write
 * them too, but then Windows doesn't say which of them was clicked, and its
 * buttons only say their number.
 */
export function toast({ title, body, line, buttons }: Shown): string {
  const texts = [title, body].map((x) => `<text>${escaped(x)}</text>`).join('')
  const actions = buttons.map(
    ({ text, ...pressed }) =>
      `<action activationType="foreground" content="${escaped(text)}" ` +
      `arguments="${escaped(saidBy(pressed))}"/>`,
  )
  return (
    `<toast launch="${escaped(`type=click${line ? `&line=${line}` : ''}`)}">` +
    `<visual><binding template="ToastGeneric">${texts}</binding></visual>` +
    (actions.length > 0 ? `<actions>${actions.join('')}</actions>` : '') +
    '</toast>'
  )
}

/**
 * What was pressed, from what Windows says about it: the button of a habit, as
 * `type=action&action=0&tag=reading@2026-12-30`, the one that puts an alert
 * off, as `type=action&snooze=10&key=tea@1798707600000#0`, or the reminder of
 * the line about a day, as `type=click&line=2026-12-30`. Null for any other.
 */
export function whatWasPressed(said: string): Pressed | null {
  const later = /^type=action&snooze=(\d+)&key=(.+)$/s.exec(said)
  if (later) return { snooze: { key: later[2], minutes: Number(later[1]) } }
  const habit = /^type=action&.*?\btag=(.+)@(\d{4}-\d\d-\d\d)$/s.exec(said)
  if (habit) return { habit: { id: habit[1], day: habit[2] } }
  const line = /^type=click&line=(\d{4}-\d\d-\d\d)$/.exec(said)
  return line && { line: line[1] }
}
