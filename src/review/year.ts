import { addDays, dayKey } from '../calendar/dates.ts'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import { dayShare, fullness, type Share } from '../checklists/stats.ts'

/** A year of days, by month, with how much of the lists was done on each. */
export interface YearShares {
  /** January first. */
  months: (Share & {
    /** Each day with how full it is, as in the month. */
    days: { day: string; full: number }[]
  })[]
  /** The whole year, without what is still open today. */
  total: Share
  /** On how many days everything was done. */
  whole: number
}

/** How the days of `year` went over `lists`, by `today`. */
export function yearShares(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  year: number,
  today: string,
): YearShares {
  const total: Share = { done: 0, counted: 0 }
  let whole = 0
  const months = Array.from({ length: 12 }, (_, month) => {
    const days: { day: string; full: number }[] = []
    const sum: Share = { done: 0, counted: 0 }
    const first = new Date(year, month, 1)
    for (let d = first; d.getMonth() === month; d = addDays(d, 1)) {
      const day = dayKey(d)
      const { done, counted, open } = dayShare(
        lists,
        checks,
        blocks,
        day,
        today,
      )
      const full = fullness(done, counted + open)
      days.push({ day, full })
      if (full === 4) whole++
      sum.done += done
      sum.counted += counted
    }
    total.done += sum.done
    total.counted += sum.counted
    return { days, ...sum }
  })
  return { months, total, whole }
}
