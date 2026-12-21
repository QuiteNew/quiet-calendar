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

/*
 * Repeating entries can happen on any day, but a one-off only near its own
 * time. Checking every entry for each day shown took most of a second for a
 * month once a calendar held years of them, so each list gets its one-offs
 * sorted by start, once, and a range is looked up by halving.
 */
interface Timeline {
  /** Positions in the list to check every time: repeating entries. */
  always: number[]
  /** One-offs' positions in the list, earliest start first. */
  order: number[]
  /** Their starts, in the same order. */
  starts: number[]
  /** How long the longest one-off lasts, so one begun earlier isn't missed. */
  longest: number
}

const timelines = new WeakMap<object, Timeline>()

function timelineOf<T extends { days?: Weekday[] }>(
  list: T[],
  startOf: (entry: T) => number,
  endOf: (entry: T) => number,
): Timeline {
  const known = timelines.get(list)
  if (known) return known
  const always: number[] = []
  const once: { at: number; start: number }[] = []
  let longest = 0
  list.forEach((entry, at) => {
    const start = startOf(entry)
    const length = endOf(entry) - start
    // Without a usable time it goes through the full check, as before.
    if (isRepeating(entry) || !Number.isFinite(length)) {
      always.push(at)
    } else {
      once.push({ at, start })
      longest = Math.max(longest, length)
    }
  })
  once.sort((a, b) => a.start - b.start)
  const timeline = {
    always,
    order: once.map((x) => x.at),
    starts: once.map((x) => x.start),
    longest,
  }
  timelines.set(list, timeline)
  return timeline
}

/** The first position in `sorted` holding `value` or more. */
function firstFrom(sorted: number[], value: number) {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (sorted[middle] < value) low = middle + 1
    else high = middle
  }
  return low
}

/** The entries of `list` that may happen in [from, to), in list order. */
function around<T>(list: T[], timeline: Timeline, from: number, to: number) {
  const first = firstFrom(timeline.starts, from - timeline.longest)
  const last = firstFrom(timeline.starts, to)
  return [...timeline.always, ...timeline.order.slice(first, last)]
    .sort((a, b) => a - b)
    .map((at) => list[at])
}

/** Reminders that may go off in [from, to): every repeating one, and one-offs in it. */
export function remindersAround(
  reminders: Reminder[],
  from: number,
  to: number,
): Reminder[] {
  const at = (r: Reminder) => Date.parse(r.at)
  return around(reminders, timelineOf(reminders, at, at), from, to)
}

/** Blocks that may overlap [from, to): every repeating one, and one-offs near it. */
export function blocksAround(
  blocks: TimeBlock[],
  from: number,
  to: number,
): TimeBlock[] {
  const timeline = timelineOf(
    blocks,
    (b) => Date.parse(b.start),
    (b) => Date.parse(b.end),
  )
  return around(blocks, timeline, from, to)
}
