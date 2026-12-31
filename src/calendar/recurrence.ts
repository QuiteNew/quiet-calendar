import { daysLong, wholeDays } from './allDay.ts'
import { addDays, dayKey, isSameDay, startOfDay, weekdayOf } from './dates.ts'
import { dayNumber } from './repeatRule.ts'
import type { Reminder, TimeBlock, Weekday } from './types.ts'

/** The parts of an entry that say on which days it happens again. */
export type Repeat = Pick<
  Reminder,
  'days' | 'every' | 'by' | 'interval' | 'until' | 'skipped'
>

/** Set for an entry that repeats by the day or the date, not on weekdays. */
export const everyOf = ({ every }: Repeat) =>
  every === 'day' || every === 'month' || every === 'year' ? every : undefined

/** Whether a reminder or time block repeats, in any way. */
export const isRepeating = (entry: Repeat) =>
  !!everyOf(entry) || (entry.days?.length ?? 0) > 0

/** Whether a repeating entry had its last day before `day`. */
export const isOver = (entry: Repeat, day: Date) =>
  isRepeating(entry) && !!entry.until && entry.until < dayKey(day)

/**
 * Which weekday of the month an entry first on `first` is on: 1 for the first
 * to 4, or -1 for the last. Undefined for one that goes by the date.
 */
export function weekdayPlace(by: Repeat['by'], first: Date) {
  if (by !== 'weekday' && by !== 'last') return undefined
  // Not every month has a fifth one, so that is the last.
  const place = Math.ceil(first.getDate() / 7)
  return by === 'last' || place > 4 ? -1 : place
}

/** The day in a month that an entry first on `first` is on. */
function dayIn(year: number, month: number, by: Repeat['by'], first: Date) {
  const last = new Date(year, month + 1, 0)
  const place = weekdayPlace(by, first)
  // Something on the 31st is on the last day of a shorter month.
  if (!place) {
    return new Date(year, month, Math.min(first.getDate(), last.getDate()))
  }
  const back = (weekdayOf(last) - weekdayOf(first) + 7) % 7
  if (place < 0) return new Date(year, month, last.getDate() - back)
  const ahead = (weekdayOf(first) - weekdayOf(new Date(year, month, 1)) + 7) % 7
  return new Date(year, month, 1 + ahead + (place - 1) * 7)
}

/** Which day, week, month or year `day` is in, counted from some fixed one. */
function periodOf(every: Repeat['every'], day: Date): number {
  const [year, month] = [day.getFullYear(), day.getMonth()]
  if (every === 'year') return year
  if (every === 'month') return year * 12 + month
  const date = dayNumber(year, month, day.getDate())
  if (every === 'day') return date
  // From Monday to Sunday, whichever day this device's weeks start on.
  return Math.floor((date - weekdayOf(day)) / 7)
}

/** Whether an entry first on `first` repeats on the start of a day, `day`. */
function repeatsOn(entry: Repeat, first: Date, day: Date): boolean {
  if (day < startOfDay(first)) return false
  if (entry.until && dayKey(day) > entry.until) return false
  if (entry.skipped?.includes(dayKey(day))) return false
  const every = everyOf(entry)
  const apart = periodOf(every, day) - periodOf(every, first)
  if (apart % (entry.interval ?? 1) !== 0) return false
  if (!every) return !!entry.days?.includes(weekdayOf(day) as Weekday)
  if (every === 'day') return true
  if (entry.every === 'year' && day.getMonth() !== first.getMonth()) {
    return false
  }
  const { year, month } = { year: day.getFullYear(), month: day.getMonth() }
  return day.getDate() === dayIn(year, month, entry.by, first).getDate()
}

/** The days from that of `from` up to `to` that a repeating entry is on. */
export function repeatDays(
  entry: Repeat,
  first: Date,
  from: Date,
  to: Date,
): Date[] {
  const days: Date[] = []
  if (entry.every === 'month' || entry.every === 'year') {
    // Straight to its day in each month, or in its one month of the year.
    const months = entry.every === 'year' ? 12 : 1
    const month = entry.every === 'year' ? first.getMonth() : from.getMonth()
    for (let k = 0; ; k += months) {
      const start = new Date(from.getFullYear(), month + k, 1)
      const [y, m] = [start.getFullYear(), start.getMonth()]
      const day = dayIn(y, m, entry.by, first)
      if (!(day <= to)) return days
      if (day >= startOfDay(from) && repeatsOn(entry, first, day)) {
        days.push(day)
      }
    }
  }
  for (let day = startOfDay(from); day <= to; day = addDays(day, 1)) {
    if (repeatsOn(entry, first, day)) days.push(day)
  }
  return days
}

/** When `reminder` goes off on `day`, or null if it doesn't. Ignores follow-ups. */
export function occurrenceOn(reminder: Reminder, day: Date): Date | null {
  const first = new Date(reminder.at)
  if (!isRepeating(reminder)) return isSameDay(first, day) ? first : null
  const at = startOfDay(day)
  if (!repeatsOn(reminder, first, at)) return null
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
  const first = new Date(reminder.at)
  const since = new Date(from - lookBack)
  for (const day of repeatDays(reminder, first, since, new Date(to))) {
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
  const days = daysLong(block)
  const timeFrom = (start: Date) =>
    block.allDay
      ? wholeDays(start, days)
      : { start, end: new Date(start.getTime() + length) }
  const overlaps = (time: { start: Date; end: Date }) =>
    time.start < to && time.end > from
  if (!isRepeating(block)) return [timeFrom(first)].filter(overlaps)
  const times = []
  // Start a day early, for a time that runs past midnight into `from`.
  const since = new Date(from.getTime() - length)
  for (const day of repeatDays(block, first, since, to)) {
    const start = new Date(day)
    start.setHours(first.getHours(), first.getMinutes(), 0, 0)
    const time = timeFrom(start)
    if (overlaps(time)) times.push(time)
  }
  return times
}

/**
 * Whether a time of `block` starts on `day`. Streaks ask this for every day
 * there was, which with blockTimes took a quarter of a second for ten blocks
 * kept for five years.
 */
export function startsOn(block: TimeBlock, day: Date): boolean {
  const first = new Date(block.start)
  return isRepeating(block)
    ? repeatsOn(block, first, startOfDay(day))
    : isSameDay(first, day)
}

/** By the list of blocks, those in place of another one, by its id. */
const inPlace = new WeakMap<TimeBlock[], Map<string, TimeBlock[]>>()

/** The blocks in place of `block` on days that were changed by themselves. */
export function standIns(block: TimeBlock, blocks: TimeBlock[]): TimeBlock[] {
  let known = inPlace.get(blocks)
  if (!known) {
    known = new Map()
    for (const x of blocks) {
      if (!x.standsFor) continue
      known.set(x.standsFor, [...(known.get(x.standsFor) ?? []), x])
    }
    inPlace.set(blocks, known)
  }
  return known.get(block.id) ?? []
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

function timelineOf<T extends Repeat>(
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
