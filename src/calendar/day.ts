import {
  addDays,
  daysLabel,
  everyLabel,
  startOfDay,
  untilLabel,
} from './dates.ts'
import {
  blockTimes,
  blocksAround,
  everyOf,
  isRepeating,
  occurrenceOn,
  remindersAround,
} from './recurrence.ts'
import type { Reminder, TimeBlock } from './types.ts'

/** One thing on a given day: a reminder going off, or a block of time. */
export type DayItem =
  | { kind: 'reminder'; entry: Reminder; at: Date }
  | { kind: 'block'; entry: TimeBlock; at: Date; end: Date }

/** Everything on `day` in time order. Blocks count on every day they touch. */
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
      items.push({ kind: 'block', entry: b, at: start, end })
    }
  }
  return items.sort((x, y) => x.at.getTime() - y.at.getTime())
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

/**
 * The short line under a title: how long a block runs and its note, or a
 * reminder's description.
 */
export function entryMeta(item: DayItem): string {
  if (item.kind === 'block') {
    const minutes = (item.end.getTime() - item.at.getTime()) / 60_000
    const alert = item.entry.alertMinutesBefore
    const length = formatDuration(minutes)
    const line =
      alert == null
        ? length
        : `${length}, alert ${alert === 0 ? 'as it starts' : `${formatDuration(alert)} before`}`
    const note = item.entry.description?.trim()
    return note ? `${line} · ${note}` : line
  }
  const every = everyOf(item.entry)
  if (isRepeating(item.entry)) {
    const how = every ? everyLabel(every, new Date(item.entry.at)) : 'weekly'
    return `Repeats ${how}${untilLabel(item.entry.until)}`
  }
  return item.entry.description ?? ''
}

/** Which days a repeating entry is on, such as "Mon and Wed, until Jun 30". */
export function repeatLabel(entry: Reminder | TimeBlock): string {
  const every = everyOf(entry)
  const end = untilLabel(entry.until)
  if (!every) return daysLabel(entry.days ?? []) + end
  const first = new Date('at' in entry ? entry.at : entry.start)
  const label = everyLabel(every, first)
  return label.charAt(0).toUpperCase() + label.slice(1) + end
}
