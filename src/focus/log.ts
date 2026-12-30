import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import type { DayChecks } from '../calendar/types.ts'
import { recordFor, update } from '../checklists/checklist.ts'

/*
 * How long was focused each day. It is kept as a day's record like the energy,
 * under a name no list has, with the minutes of every stretch by its id. So two
 * devices' add up when they sync, and one noted twice counts once.
 */

export const FOCUS = 'focus'

/** The minutes focused on `day`. */
export const focusedOn = (checks: DayChecks[], day: string): number =>
  Object.values(recordFor(checks, FOCUS, day)?.amounts ?? {}).reduce(
    (sum, x) => sum + x,
    0,
  )

/** The checks with a stretch of `minutes` that was started on `day`. */
export function noteFocused(
  checks: DayChecks[],
  day: string,
  id: string,
  minutes: number,
  now = Date.now(),
): DayChecks[] {
  const amounts = { ...recordFor(checks, FOCUS, day)?.amounts, [id]: minutes }
  return update(checks, FOCUS, day, { amounts }, now)
}

/** The first day there was a stretch of focus, if there ever was one. */
export const firstFocusDay = (checks: DayChecks[]): string | undefined =>
  checks
    .filter((x) => x.checklist === FOCUS)
    .map((x) => x.day)
    .sort()[0]

/** The minutes focused over some days. */
export interface FocusStats {
  /** Every day, oldest first. */
  days: { day: string; minutes: number }[]
  total: number
  /** On how many of them there were any. */
  on: number
  /** The total of as many days before these, if there were any. */
  before?: number
}

/** The minutes over the `span` days up to and including `last`. */
export function focusStats(
  checks: DayChecks[],
  last: string,
  span: number,
): FocusStats {
  const end = fromDayKey(last)
  const daysUpTo = (until: Date) =>
    Array.from({ length: span }, (_, i) => {
      const day = dayKey(addDays(until, i + 1 - span))
      return { day, minutes: focusedOn(checks, day) }
    })
  const sum = (days: FocusStats['days']) =>
    days.reduce((n, x) => n + x.minutes, 0)
  const days = daysUpTo(end)
  const before = sum(daysUpTo(addDays(end, -span)))
  return {
    days,
    total: sum(days),
    on: days.filter((x) => x.minutes > 0).length,
    ...(before > 0 ? { before } : {}),
  }
}
