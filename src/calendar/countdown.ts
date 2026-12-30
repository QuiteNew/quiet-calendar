import { daysBetween } from '../checklists/avoid.ts'
import { dayKey, startOfDay } from './dates.ts'
import type { DayItem } from './day.ts'
import { everyOf, isRepeating, repeatDays, type Repeat } from './recurrence.ts'
import type { Reminder, TimeBlock } from './types.ts'

/** An entry whose days are counted down, and how many are left. */
export interface Countdown {
  /** Its next time. */
  item: DayItem
  days: number
}

/**
 * Whether the days to an entry can be counted down: once, or every month or
 * year. Something back within days never gets far enough away.
 */
export const canCountDown = (repeat: Repeat): boolean =>
  !isRepeating(repeat) || ['month', 'year'].includes(everyOf(repeat) ?? '')

/**
 * The next time of an entry first at `first`, from the start of `today` on, if
 * the days to it are to be counted down.
 */
function nextTime(
  entry: Reminder | TimeBlock,
  first: Date,
  today: Date,
): Date | undefined {
  if (!entry.countdown || !canCountDown(entry)) return undefined
  if (!isRepeating(entry)) return first >= today ? first : undefined
  const from = first > today ? first : today
  // Up to the next one, and one further for each time that is skipped.
  const periods = (entry.interval ?? 1) * ((entry.skipped?.length ?? 0) + 1)
  const months = everyOf(entry) === 'year' ? periods * 12 : periods
  const to = new Date(from.getFullYear(), from.getMonth() + months + 1, 0)
  const next = repeatDays(entry, first, from, to).at(0)
  next?.setHours(first.getHours(), first.getMinutes(), 0, 0)
  return next
}

/**
 * Everything the days are counted down to on the day of `now`, nearest first.
 * On its own day an entry is with the rest of that day instead.
 */
export function countdowns(
  reminders: Reminder[],
  blocks: TimeBlock[],
  now: Date,
): Countdown[] {
  const today = startOfDay(now)
  const items: DayItem[] = []
  for (const entry of reminders) {
    const at = nextTime(entry, new Date(entry.at), today)
    if (at) items.push({ kind: 'reminder', entry, at })
  }
  for (const entry of blocks) {
    const first = new Date(entry.start)
    const at = nextTime(entry, first, today)
    if (!at) continue
    const length = Date.parse(entry.end) - +first
    items.push({ kind: 'block', entry, at, end: new Date(+at + length) })
  }
  return items
    .sort((a, b) => +a.at - +b.at)
    .map((item) => ({
      item,
      days: daysBetween(dayKey(today), dayKey(item.at)),
    }))
    .filter((x) => x.days > 0)
}

/** "1 day" or "12 days". */
export const daysLeft = (days: number): string =>
  days === 1 ? '1 day' : `${days} days`
