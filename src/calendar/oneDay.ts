import { addDays, isSameDay, startOfDay } from './dates.ts'
import { blockTimes, occurrenceOn } from './recurrence.ts'
import type { Reminder, TimeBlock } from './types.ts'

/*
 * One day of something that repeats, changed by itself: that day is skipped,
 * and a one-off that starts out the same takes its place.
 */

/** A reminder or time block that isn't in the calendar yet. */
export type NewEntry =
  | { kind: 'reminder'; entry: Omit<Reminder, 'id'> }
  | { kind: 'block'; entry: Omit<TimeBlock, 'id'> }

type Entry =
  { kind: 'reminder'; entry: Reminder } | { kind: 'block'; entry: TimeBlock }

/** What only the repeating entry has, or gets anew when it is saved. */
const OF_THE_REST = [
  'id',
  'updatedAt',
  'zone',
  'days',
  'every',
  'by',
  'interval',
  'until',
  'skipped',
  'streak',
  'rewards',
]

function withoutRepeating<T extends Reminder | TimeBlock>(entry: T) {
  const kept = Object.entries(entry).filter(([k]) => !OF_THE_REST.includes(k))
  return Object.fromEntries(kept) as Omit<T, 'id'>
}

/** `entry` for one time only, from `start` to `end` for a block. */
export const onceAt = (
  { kind, entry }: Entry,
  start: Date,
  end = start,
): NewEntry =>
  kind === 'reminder'
    ? {
        kind,
        entry: { ...withoutRepeating(entry), at: start.toISOString() },
      }
    : {
        kind,
        entry: {
          ...withoutRepeating(entry),
          start: start.toISOString(),
          end: end.toISOString(),
        },
      }

/** `item` as it is on `day` alone, or null when it isn't on that day. */
export function onceOn(item: Entry, day: Date): NewEntry | null {
  if (item.kind === 'reminder') {
    const at = occurrenceOn(item.entry, day)
    return at && onceAt(item, at)
  }
  const from = startOfDay(day)
  const time = blockTimes(item.entry, from, addDays(from, 1)).find((t) =>
    isSameDay(t.start, day),
  )
  return time ? onceAt(item, time.start, time.end) : null
}

/** Whether two entries say the same, a field left out being no different. */
export function saysTheSame(a: object, b: object): boolean {
  const said = (x: object) =>
    JSON.stringify(
      Object.entries(x)
        .filter(([, value]) => value !== undefined)
        .sort(([x], [y]) => (x < y ? -1 : 1)),
    )
  return said(a) === said(b)
}
