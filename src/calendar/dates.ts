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

export function addDays(date: Date, days: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + days)
  return d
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

/** Formats a date as the value a `datetime-local` input expects. */
export function toLocalInputValue(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}`
  )
}

/** "9:30" or "9:30 AM", whichever the device uses. */
export function formatTime(date: Date): string {
  return date.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  })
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
