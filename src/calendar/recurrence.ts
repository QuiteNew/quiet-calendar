import { addDays, dayKey, isSameDay, startOfDay, weekdayOf } from './dates.ts'
import type { Reminder } from './types.ts'

export const isRepeating = (r: Reminder) => (r.days?.length ?? 0) > 0

/** When `reminder` goes off on `day`, or null if it doesn't. Ignores follow-ups. */
export function occurrenceOn(reminder: Reminder, day: Date): Date | null {
  const first = new Date(reminder.at)
  if (!isRepeating(reminder)) return isSameDay(first, day) ? first : null
  if (startOfDay(day) < startOfDay(first)) return null
  if (!reminder.days!.includes(weekdayOf(day) as never)) return null
  if (reminder.skipped?.includes(dayKey(day))) return null
  const at = startOfDay(day)
  at.setHours(first.getHours(), first.getMinutes(), 0, 0)
  return at
}

/** Every time `reminder` goes off in (from, to], follow-ups included. */
export function firingsBetween(
  reminder: Reminder,
  from: number,
  to: number,
): { at: number; occurrence: number; followUp: number }[] {
  const every = (reminder.followUp?.everyMinutes ?? 0) * 60_000
  const times = every > 0 ? (reminder.followUp?.times ?? 0) : 0
  const lookBack = every * times

  const result = []
  for (
    let day = startOfDay(new Date(from - lookBack));
    day.getTime() <= to;
    day = addDays(day, 1)
  ) {
    const occ = occurrenceOn(reminder, day)
    if (!occ) continue
    for (let k = 0; k <= times; k++) {
      const at = occ.getTime() + k * every
      if (at > from && at <= to) {
        result.push({ at, occurrence: occ.getTime(), followUp: k })
      }
    }
  }
  return result
}
