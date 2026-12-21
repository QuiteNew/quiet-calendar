import { addDays, dayKey, isSameDay, startOfDay, weekdayOf } from './dates.ts'
import type { Reminder, TimeBlock, Weekday } from './types.ts'

/** Whether a reminder or time block repeats on some weekdays. */
export const isRepeating = (entry: { days?: Weekday[] }) =>
  (entry.days?.length ?? 0) > 0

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
  // A one-off goes off once, then its follow-ups. Looking for it on each day
  // of the range took seconds for a year ahead with years of reminders.
  if (!isRepeating(reminder)) {
    const occurrence = new Date(reminder.at).getTime()
    for (let k = 0; k <= times; k++) {
      const at = occurrence + k * every
      if (at > from && at <= to) result.push({ at, occurrence, followUp: k })
    }
    return result
  }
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

/**
 * Each time `block` runs that overlaps [from, to): the block itself, or for a
 * repeating one, a copy of it on each of its days.
 */
export function blockTimes(
  block: TimeBlock,
  from: Date,
  to: Date,
): { start: Date; end: Date }[] {
  const first = new Date(block.start)
  const length = new Date(block.end).getTime() - first.getTime()
  const overlaps = (start: Date) =>
    start < to && start.getTime() + length > from.getTime()
  if (!isRepeating(block)) {
    return overlaps(first)
      ? [{ start: first, end: new Date(first.getTime() + length) }]
      : []
  }
  const times = []
  // Start a day early, for a time that runs past midnight into `from`.
  for (
    let day = startOfDay(new Date(from.getTime() - length));
    day < to;
    day = addDays(day, 1)
  ) {
    if (day < startOfDay(first)) continue
    if (!block.days!.includes(weekdayOf(day) as Weekday)) continue
    if (block.skipped?.includes(dayKey(day))) continue
    const start = new Date(day)
    start.setHours(first.getHours(), first.getMinutes(), 0, 0)
    if (overlaps(start)) {
      times.push({ start, end: new Date(start.getTime() + length) })
    }
  }
  return times
}
