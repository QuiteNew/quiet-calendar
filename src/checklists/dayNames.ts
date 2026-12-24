/*
 * Formatters made once: one per call, for every day of every item, took a
 * third of a second each time the statistics were drawn. A day is a date, not
 * a moment, so they write it as a date in UTC, the same in any time zone.
 */
export const inUtc = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' })
const dayFormat = inUtc({ weekday: 'short', day: 'numeric', month: 'short' })

/** A local date such as 2026-12-18 as "Fri, Dec 18". */
export const longDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number)
  return dayFormat.format(Date.UTC(y, m - 1, d))
}
