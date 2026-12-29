import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import type { ChecklistItem, DayChecks } from '../calendar/types.ts'
import { AVOID, checksId } from './checklist.ts'

/*
 * Things to avoid, counted in the days since they last happened. They are the
 * items of a list of their own, on which a tick says that it happened that
 * day. An item's first day is the day the count starts from.
 */

/** How long something has been avoided. */
export interface DaysSince {
  days: number
  /** The longest it ever was, the time up to now included. */
  best: number
  /** The day it last happened, if it did since the count started. */
  last?: string
}

const DAY_MS = 24 * 60 * 60 * 1000

/** How many days `b` is after `a`. As dates, so no clock change matters. */
export const daysBetween = (a: string, b: string) => {
  const at = (day: string) => {
    const d = fromDayKey(day)
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  }
  return Math.round((at(b) - at(a)) / DAY_MS)
}

/** The days `item` happened on, oldest first. */
export const happenedOn = (checks: DayChecks[], item: string): string[] =>
  checks
    .filter((x) => x.checklist === AVOID && x.done.includes(item))
    .map((x) => x.day)
    .sort()

/** Whether `item` happened on `day`. */
export const didHappen = (checks: DayChecks[], item: string, day: string) =>
  checks.some((x) => x.id === checksId(AVOID, day) && x.done.includes(item))

/**
 * How long `item` had been avoided on `day`, with the longest it ever was, or
 * the longest it got to since `bestFrom`.
 */
export function daysSince(
  checks: DayChecks[],
  item: ChecklistItem,
  day: string,
  bestFrom = item.since,
): DaysSince {
  // From before the count started, it says nothing about it.
  const happened = happenedOn(checks, item.id).filter(
    (x) => x >= item.since && x <= day,
  )
  let from = item.since
  let best = 0
  for (const x of happened) {
    if (x >= bestFrom) best = Math.max(best, daysBetween(from, x))
    from = x
  }
  const days = Math.max(0, daysBetween(from, day))
  return { days, best: Math.max(best, days), last: happened.at(-1) }
}

const MARKS = [1, 3, 7, 14, 30, 60, 90, 180, 365]

/** The next number of days worth reaching: later on, every full year. */
export const nextMark = (days: number): number =>
  MARKS.find((x) => x > days) ?? (Math.floor(days / 365) + 1) * 365

/** One day of something to avoid. */
export interface AvoidedDay {
  day: string
  /** The days since it happened, or missing while it wasn't counted. */
  days?: number
  happened: boolean
}

/** How often it happened, in words. */
export const timesHappened = (n: number): string =>
  n === 0
    ? 'did not happen'
    : `happened ${n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`}`

/** The square of a day on which something was to be avoided. */
export const squareOf = ({ day, days, happened }: AvoidedDay) =>
  days === undefined
    ? { day, result: null }
    : {
        day,
        result: happened ? ('missed' as const) : ('done' as const),
        label: happened ? 'happened' : 'did not happen',
      }

/** How `item` went on each day from `first` to `last`, both included. */
export function avoidedDays(
  checks: DayChecks[],
  item: ChecklistItem,
  first: string,
  last: string,
): AvoidedDay[] {
  const happened = new Set(happenedOn(checks, item.id))
  const all: AvoidedDay[] = []
  let days = -1
  // From where its count starts, to know how far it was by the first day.
  let d = fromDayKey(item.since < first ? item.since : first)
  for (; dayKey(d) <= last; d = addDays(d, 1)) {
    const day = dayKey(d)
    const counts = day >= item.since && (!item.until || day < item.until)
    const did = counts && happened.has(day)
    days = did || day === item.since ? 0 : days + 1
    if (day < first) continue
    all.push(counts ? { day, days, happened: did } : { day, happened: false })
  }
  return all
}
