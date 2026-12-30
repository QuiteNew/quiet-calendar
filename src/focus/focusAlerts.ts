import { formatTime } from '../calendar/dates.ts'
import { formatDuration } from '../calendar/day.ts'
import type { Alert } from '../notifications/schedule.ts'
import { focusEnds, type Focus } from './focus.ts'

/** Later than this, as after the app was closed, it says nothing any more. */
const TOO_LATE_MS = 5 * 60_000

/** What to say at the end of the stretch and of the break, while it runs. */
export function focusAlerts(focus: Focus | null): Alert[] {
  const ends = focus && focusEnds(focus)
  if (!ends) return []
  const { id, title: on, work, rest } = focus
  const alert = (part: string, at: number, title: string, body: string) => ({
    // The same through every pause, for each to ring once.
    key: `focus:${id}@${part}`,
    title,
    body,
    at,
    entry: { title, description: body },
    focus: true as const,
  })
  const done = `${formatDuration(work)}${on ? ` on ${on}` : ' of focus'} done.`
  if (rest === 0) return [alert('work', ends.work, 'Time is up', done)]
  const until = `The break is until ${formatTime(new Date(ends.rest))}.`
  return [
    alert('work', ends.work, 'Time for a break', `${done} ${until}`),
    alert('rest', ends.rest, 'The break is over', 'Ready to focus again?'),
  ]
}

/** The last one that has rung by `now`. */
const latest = (focus: Focus | null, now: number) =>
  focusAlerts(focus).findLast((x) => x.at <= now)

/** The alert that came due in (from, now], if it isn't too late for it. */
export function focusAlertsBetween(
  focus: Focus | null,
  from: number,
  now: number,
): Alert[] {
  const alert = latest(focus, now)
  const after = Math.max(from, now - TOO_LATE_MS)
  return alert && alert.at > after ? [alert] : []
}

/**
 * Whether what `alert` says still holds, for any that isn't about focus too:
 * not once the break is over as well, or it was stopped or started again.
 */
export const stillHolds = (
  alert: Alert,
  focus: Focus | null,
  now = Date.now(),
): boolean => !alert.focus || latest(focus, now)?.key === alert.key
