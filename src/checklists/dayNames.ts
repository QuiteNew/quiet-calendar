/*
 * Formatters made once: one per call, for every day of every item, took a
 * third of a second each time the statistics were drawn. A day is a date, not
 * a moment, so they write it as a date in UTC, the same in any time zone.
 */
export const inUtc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' })
const dayFormat = inUtc({ weekday: 'short', day: 'numeric', month: 'short' })

const yearFormat = inUtc({
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

const utcOf = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

/** A local date such as 2026-12-18 as "Fri, Dec 18". */
export const longDate = (day: string) => dayFormat.format(utcOf(day))

/** The same with the year, "Fri, Dec 18, 2026". */
export const longDateAndYear = (day: string) => yearFormat.format(utcOf(day))

const weekdayFormats = {
  short: inUtc({ weekday: 'short' }),
  long: inUtc({ weekday: 'long' }),
}

// 1 January 2024 was a Monday, so weekday `d` is the (1 + d)th.
export const weekdayName = (d: number, weekday: 'short' | 'long') =>
  weekdayFormats[weekday].format(Date.UTC(2024, 0, 1 + d))
