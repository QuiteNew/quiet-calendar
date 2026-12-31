import { DAY_MS, addDays, dayKey, shortDay, startOfDay } from './dates.ts'
import { showTime } from './timeText.ts'
import type { TimeBlock } from './types.ts'

/*
 * Time blocks for whole days: from the start of the first day to the end of the
 * last, which is where the day after it starts.
 */

/** How many days there are from one midnight to another. */
export const daysFrom = (from: Date, to: Date) =>
  // One of them is 23 or 25 hours when the clocks change.
  Math.round((to.getTime() - from.getTime()) / DAY_MS)

/** How many days an all-day block is for. */
export const daysLong = ({ start, end }: Pick<TimeBlock, 'start' | 'end'>) =>
  Math.max(1, daysFrom(new Date(start), new Date(end)))

/** `days` whole days from that of `first` on. */
export function wholeDays(first: Date, days: number) {
  const start = startOfDay(first)
  return { start, end: addDays(start, days) }
}

/** The last day of an all-day block that ends at `end`. */
export const lastDayOf = (end: Date): Date => addDays(startOfDay(end), -1)

/** "Thu, Dec 24 to Mon, Dec 28", or one day alone. */
export function daysOfLabel(start: Date, end: Date): string {
  const [first, last] = [start, lastDayOf(end)].map((x) => shortDay(dayKey(x)))
  return first === last ? first : `${first} to ${last}`
}

/** "on the day", "the day before" or "3 days before". */
export const daysBeforeLabel = (days: number): string =>
  days === 0
    ? 'on the day'
    : days === 1
      ? 'the day before'
      : days === 7
        ? 'a week before'
        : `${days} days before`

/** When an all-day block alerts, such as "the day before at 18:00". */
export const alertOnLabel = ({
  daysBefore,
  time,
}: NonNullable<TimeBlock['alertOn']>): string =>
  `${daysBeforeLabel(daysBefore)} at ${showTime(time)}`
