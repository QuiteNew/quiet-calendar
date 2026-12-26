import { daysLabel, fromDayKey, inWeekOrder } from './dates.ts'
import { everyOf, weekdayPlace, type Repeat } from './recurrence.ts'
import type { Reminder, TimeBlock } from './types.ts'

/** "1st", "22nd", "13th". */
function ordinal(n: number): string {
  const last = n % 100 > 10 && n % 100 < 14 ? 0 : n % 10
  return `${n}${['th', 'st', 'nd', 'rd'][last] ?? 'th'}`
}

/** "Mon and Wed" */
const weekdays = (days: number[]) =>
  new Intl.ListFormat(undefined).format(
    // 1 January 2024 was a Monday, so day `d` of the week is 1 + d.
    inWeekOrder(days).map((d) =>
      new Date(2024, 0, 1 + d).toLocaleDateString(undefined, {
        weekday: 'short',
      }),
    ),
  )

const PLACES = ['first', 'second', 'third', 'fourth']

/**
 * What an entry first on `first` goes by each month or year: "the 5th",
 * "Dec 24", "the first Monday" or "the last Friday of November".
 */
export function onLabel({ every, by }: Repeat, first: Date): string {
  const place = weekdayPlace(by, first)
  if (place) {
    const weekday = first.toLocaleDateString(undefined, { weekday: 'long' })
    const which = `the ${PLACES[place - 1] ?? 'last'} ${weekday}`
    return every === 'month'
      ? which
      : `${which} of ${first.toLocaleDateString(undefined, { month: 'long' })}`
  }
  return every === 'month'
    ? `the ${ordinal(first.getDate())}`
    : first.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
}

/**
 * How a repeating entry first on `first` repeats: "every Mon and Wed", "every
 * other week on Mon", "every month on the first Monday", "every 2 years on
 * Dec 24".
 */
export function everyLabel(entry: Repeat, first: Date): string {
  const every = everyOf(entry)
  const n = entry.interval ?? 1
  const days = weekdays(entry.days ?? [])
  if (!every && n === 1) {
    return entry.days?.length === 7 ? 'every day' : `every ${days}`
  }
  const unit = every ?? 'week'
  const often =
    n === 1
      ? `every ${unit}`
      : n === 2
        ? `every other ${unit}`
        : `every ${n} ${unit}s`
  if (!every) return `${often} on ${days}`
  if (every === 'day') return often
  return `${often} on ${onLabel(entry, first)}`
}

/** ", until Jun 30", with the year if it isn't this one, or nothing. */
export function untilLabel(until: string | undefined): string {
  if (!until) return ''
  const day = fromDayKey(until)
  const thisYear = day.getFullYear() === new Date().getFullYear()
  return `, until ${day.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: thisYear ? undefined : 'numeric',
  })}`
}

/** When a repeating entry happens, such as "Mon and Wed, until Jun 30". */
export function repeatLabel(entry: Reminder | TimeBlock): string {
  const end = untilLabel(entry.until)
  if (!everyOf(entry) && (entry.interval ?? 1) === 1) {
    return daysLabel(entry.days ?? []) + end
  }
  const label = everyLabel(
    entry,
    new Date('at' in entry ? entry.at : entry.start),
  )
  return label.charAt(0).toUpperCase() + label.slice(1) + end
}
