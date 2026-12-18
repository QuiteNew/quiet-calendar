import { DAY_MS, startOfDay } from './dates.ts'
import { isRepeating, occurrenceOn } from './recurrence.ts'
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
  const to = from + DAY_MS
  const items: DayItem[] = []
  for (const r of reminders) {
    const at = occurrenceOn(r, day)
    if (at) items.push({ kind: 'reminder', entry: r, at })
  }
  for (const b of blocks) {
    const at = new Date(b.start)
    const end = new Date(b.end)
    if (at.getTime() < to && end.getTime() > from) {
      items.push({ kind: 'block', entry: b, at, end })
    }
  }
  return items.sort((x, y) => x.at.getTime() - y.at.getTime())
}

/** Whether `item` is still to come or still going at `now`. */
export function isAhead(item: DayItem, now: Date): boolean {
  const until = item.kind === 'block' ? item.end : item.at
  return until.getTime() > now.getTime()
}

/** "25 min", "2 h" or "1 h 30 min". */
export function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (h === 0) return `${rest} min`
  return rest === 0 ? `${h} h` : `${h} h ${rest} min`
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
    const line = alert == null ? length : `${length}, alert ${alert} min before`
    const note = item.entry.description?.trim()
    return note ? `${line} · ${note}` : line
  }
  if (isRepeating(item.entry)) return 'Repeats weekly'
  return item.entry.description ?? ''
}
