import { effortLabel } from '../energy/effort.ts'
import { alertsBefore, alertsOn } from './alertTimes.ts'
import { alertOnLabel, daysFrom, daysLong, lastDayOf } from './allDay.ts'
import { addDays, dayKey, shortDay, startOfDay } from './dates.ts'
import {
  blockTimes,
  blocksAround,
  everyOf,
  isRepeating,
  occurrenceOn,
  remindersAround,
} from './recurrence.ts'
import { everyLabel, untilLabel } from './repeatLabel.ts'
import type { Reminder, TimeBlock } from './types.ts'

/** One thing on a given day: a reminder going off, or a block of time. */
export type DayItem =
  | { kind: 'reminder'; entry: Reminder; at: Date }
  | {
      kind: 'block'
      entry: TimeBlock
      at: Date
      end: Date
      /** For one of several whole days, which of them the day is. */
      nth?: number
    }

/** Whether it is for whole days, without a time. */
export const isAllDay = (item: DayItem): boolean =>
  item.kind === 'block' && !!item.entry.allDay

/**
 * Everything on `day`: what is all day first, then the rest in time order.
 * Blocks count on every day they touch.
 */
export function itemsOn(
  day: Date,
  reminders: Reminder[],
  blocks: TimeBlock[],
): DayItem[] {
  const from = startOfDay(day).getTime()
  // The next midnight, as a day is 23 or 25 hours when the clocks change.
  const to = addDays(startOfDay(day), 1).getTime()
  const items: DayItem[] = []
  for (const r of remindersAround(reminders, from, to)) {
    const at = occurrenceOn(r, day)
    if (at) items.push({ kind: 'reminder', entry: r, at })
  }
  for (const b of blocksAround(blocks, from, to)) {
    for (const { start, end } of blockTimes(b, new Date(from), new Date(to))) {
      const nth = b.allDay ? daysFrom(start, new Date(from)) + 1 : undefined
      items.push({ kind: 'block', entry: b, at: start, end, nth })
    }
  }
  return items.sort(
    (x, y) =>
      Number(isAllDay(y)) - Number(isAllDay(x)) ||
      x.at.getTime() - y.at.getTime(),
  )
}

/** Whether `item` is still to come or still going at `now`. */
export function isAhead(item: DayItem, now: Date): boolean {
  const until = item.kind === 'block' ? item.end : item.at
  return until.getTime() > now.getTime()
}

/** "1 minute", "5 minutes": the number with its word. */
const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`

/** "25 minutes", "1 hour" or "2 hours 1 minute". */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (h === 0) return count(rest, 'minute')
  const hours = count(h, 'hour')
  return rest === 0 ? hours : `${hours} ${count(rest, 'minute')}`
}

/** "1 day", "2 days", or what isn't whole days as "1 hour 30 minutes". */
export function aheadLabel(minutes: number): string {
  const days = minutes / (24 * 60)
  return days >= 1 && Number.isInteger(days)
    ? count(days, 'day')
    : formatDuration(minutes)
}

/**
 * The short line under a title: how long a block runs and its note, or a
 * reminder's description, and how much it takes.
 */
export function entryMeta(item: DayItem): string {
  const takes = effortLabel(item.entry.effort)
  const line = aboutEntry(item)
  if (!takes) return line
  const alone = takes[0].toUpperCase() + takes.slice(1)
  return line ? `${line} · ${takes}` : alone
}

/** "Day 2 of 5, until Mon, Dec 28", or for a single day nothing. */
function whichDay(at: Date, end: Date, nth: number | undefined): string {
  const days = daysLong({ start: at.toISOString(), end: end.toISOString() })
  if (days === 1) return ''
  const which = nth ? `Day ${nth} of ${days}` : `${days} days`
  return `${which}, until ${shortDay(dayKey(lastDayOf(end)))}`
}

function aboutEntry(item: DayItem): string {
  if (item.kind === 'block' && item.entry.allDay) {
    const { description } = item.entry
    const alerts = alertsOn(item.entry).reverse().map(alertOnLabel)
    const alert = alerts.length > 0 && `alert ${alerts.join(' and ')}`
    const line = [whichDay(item.at, item.end, item.nth), alert]
      .filter(Boolean)
      .join(', ')
    return [line.charAt(0).toUpperCase() + line.slice(1), description?.trim()]
      .filter(Boolean)
      .join(' · ')
  }
  if (item.kind === 'block') {
    const minutes = (item.end.getTime() - item.at.getTime()) / 60_000
    // The earlier one first, as they come.
    const alerts = alertsBefore(item.entry)
      .reverse()
      .map((m) => (m === 0 ? 'as it starts' : `${aheadLabel(m)} before`))
    const length = formatDuration(minutes)
    const line =
      alerts.length === 0 ? length : `${length}, alert ${alerts.join(' and ')}`
    const note = item.entry.description?.trim()
    return note ? `${line} · ${note}` : line
  }
  if (isRepeating(item.entry)) {
    const { entry } = item
    const weekly =
      !everyOf(entry) && entry.days?.length !== 7 && (entry.interval ?? 1) === 1
    const how = weekly ? 'weekly' : everyLabel(entry, new Date(entry.at))
    return `Repeats ${how}${untilLabel(entry.until)}`
  }
  return item.entry.description ?? ''
}
