export const DAY_MS = 24 * 60 * 60 * 1000

/** Midnight at the start of the given day, local time. */
export function startOfDay(date: Date): Date {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

/**
 * The weekday weeks start on, in the same numbering as weekdayOf: 0 for
 * Monday or 6 for Sunday. Set from Settings as the app starts and when it
 * changes; repeat days stored on entries don't depend on it.
 */
let firstWeekday = 0

export function setFirstWeekday(day: 0 | 6): void {
  firstWeekday = day
}

export const getFirstWeekday = () => firstWeekday

/** Where `date` falls in its week as shown: 0 for its first day … 6. */
export function dayOfWeek(date: Date): number {
  return (weekdayOf(date) - firstWeekday + 7) % 7
}

/** The weekdays in the order a week shows them, such as Sunday first. */
export function weekOrder(): number[] {
  return Array.from({ length: 7 }, (_, i) => (firstWeekday + i) % 7)
}

/** Repeat days put in the order a week shows them. */
export function inWeekOrder<T extends number>(days: T[]): T[] {
  const place = (d: number) => (d - firstWeekday + 7) % 7
  return [...days].sort((a, b) => place(a) - place(b))
}

/** Midnight at the start of the week containing `date`, local time. */
export function startOfWeek(date: Date): Date {
  const d = startOfDay(date)
  d.setDate(d.getDate() - dayOfWeek(d))
  return d
}

/**
 * The number of the week with `date` in it, as calendars in Europe count them
 * (ISO 8601): week 1 is the one with the year's first Thursday. A week shown
 * from Sunday has the number of the days from Monday on, which are most of it.
 */
export function weekNumber(date: Date): number {
  const start = startOfWeek(date)
  const toThursday = (3 - firstWeekday + 7) % 7
  const thursday = new Date(
    Date.UTC(
      start.getFullYear(),
      start.getMonth(),
      start.getDate() + toThursday,
    ),
  )
  const newYear = new Date(thursday)
  newYear.setUTCMonth(0, 1)
  return Math.floor((+thursday - +newYear) / (7 * DAY_MS)) + 1
}

/**
 * The same time `days` later. From the start of a day it is the start of
 * the other day: where the clocks skip midnight, that day starts at 1:00,
 * and the hour isn't carried over to the days after it. Going back over a day
 * a place left out, as Samoa did in 2011, lands before it, or it would end up
 * where it came from.
 */
export function addDays(date: Date, days: number): Date {
  const [y, m, to] = [
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
  ]
  let d: Date
  if (date.getTime() === startOfDay(date).getTime()) d = new Date(y, m, to)
  else {
    d = new Date(date)
    d.setDate(to)
  }
  const leftOut =
    days < 0 && d.getDate() !== new Date(Date.UTC(y, m, to)).getUTCDate()
  return leftOut ? addDays(date, days - 1) : d
}

/** The year to write with a date: none when it is this one. */
export const yearIfOther = (date: Date, now = new Date()) =>
  date.getFullYear() === now.getFullYear() ? undefined : ('numeric' as const)

/** A day such as 2026-12-21 as "Mon, Dec 21". */
export function shortDay(day: string): string {
  const date = fromDayKey(day)
  return date.toLocaleDateString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: yearIfOther(date),
  })
}

export function isSameDay(a: Date, b: Date): boolean {
  return startOfDay(a).getTime() === startOfDay(b).getTime()
}

/** Minutes since local midnight. */
export function minutesIntoDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes()
}

/** The local date as 2026-12-21. */
export function dayKey(date: Date): string {
  return toLocalInputValue(date).slice(0, 10)
}

/** Midnight local time on a day written as 2026-12-21. */
export function fromDayKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * The day to be at in what is shown from `first` to `last`: the first of
 * `wanted` that is in there, or else `first`. All are written as 2026-12-21.
 */
export const dayWithin = (
  first: string,
  last: string,
  ...wanted: (string | undefined)[]
) => wanted.find((day) => day && day >= first && day <= last) ?? first

/** Formats a date as the value a `datetime-local` input expects. */
export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  )
}

/*
 * One formatter for every time shown: making one per call took a tenth of a
 * millisecond, which came to seconds when working out a month of alerts. It
 * formats the local hour and minute as if in UTC, so a time zone changed
 * while the app is open still shows local times.
 */
const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'UTC',
})

/** "9:30" or "9:30 AM", whichever the device uses. */
export function formatTime(date: Date): string {
  const clock = Date.UTC(2000, 0, 1, date.getHours(), date.getMinutes())
  return Number.isNaN(clock) ? '' : timeFormat.format(clock)
}

/** An hour on its own, for the side of the grid: "9" or "9 AM". */
export function formatHour(hour: number): string {
  return new Date(2000, 0, 1, hour).toLocaleTimeString(undefined, {
    hour: 'numeric',
  })
}

/** Monday = 0 … Sunday = 6, whichever day the week starts on. */
export function weekdayOf(date: Date): number {
  return (date.getDay() + 6) % 7
}

export const WEEKDAY_LABELS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']

/**
 * The day a key moves to from `day`: arrows by a day or a week, Home and End
 * to the ends of the week, Page Up and Page Down to the same date in the
 * month before or after. Other keys don't move.
 */
export function dayForKey(key: string, day: Date): Date | null {
  const sameDateIn = (by: number) => {
    const length = new Date(day.getFullYear(), day.getMonth() + by + 1, 0)
    const date = Math.min(day.getDate(), length.getDate())
    return new Date(day.getFullYear(), day.getMonth() + by, date)
  }
  switch (key) {
    case 'ArrowLeft':
      return addDays(day, -1)
    case 'ArrowRight':
      return addDays(day, 1)
    case 'ArrowUp':
      return addDays(day, -7)
    case 'ArrowDown':
      return addDays(day, 7)
    case 'Home':
      return startOfWeek(day)
    case 'End':
      return addDays(startOfWeek(day), 6)
    case 'PageUp':
      return sameDateIn(-1)
    case 'PageDown':
      return sameDateIn(1)
  }
  return null
}

/** "Every day", "Weekdays", "Weekends", or the day names: "Mon and Wed". */
export function daysLabel(days: number[]) {
  const key = [...days].sort().join('')
  if (key === '0123456') return 'Every day'
  if (key === '01234') return 'Weekdays'
  if (key === '56') return 'Weekends'
  // 1 January 2024 was a Monday, so day `d` of the week is 1 + d.
  const names = inWeekOrder(days).map((d) =>
    new Date(2024, 0, 1 + d).toLocaleDateString(undefined, {
      weekday: 'short',
    }),
  )
  return new Intl.ListFormat(undefined).format(names)
}
