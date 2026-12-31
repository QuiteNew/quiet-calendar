import { useMemo } from 'react'
import type { Checklist, DayChecks } from '../calendar/types'
import type { FreeMiss } from '../streaks/freeMiss'
import { rewardsNow, type RewardsNow } from '../streaks/rewards'
import { weekLabel } from './perWeek'
import { listStats, type ItemStats } from './stats'

/** How many days back each habit shows. */
const SHOWN_DAYS = 7

/** How a habit has been going, with its rewards when that is up to today. */
export type HabitRun = ItemStats & {
  /** For a number of times a week, how often it was done in that of the day. */
  week?: string
  rewards?: RewardsNow
}

/**
 * Each habit's last days up to `day` and its streak by then, by the habit's
 * id, as in the statistics. Worked out again only when something was ticked:
 * the streaks go through every day since the first habit.
 */
export function useHabitRuns(
  list: Checklist | undefined,
  checks: DayChecks[],
  day: string,
  today: string,
  freeMiss: FreeMiss,
): Map<string, HabitRun> {
  return useMemo(
    () =>
      new Map(
        (list
          ? listStats(list, checks, [], today, SHOWN_DAYS, day, freeMiss)
          : []
        ).map((x) => [
          x.item.id,
          {
            ...x,
            week: weekLabel(checks, x.item, day, today),
            rewards:
              list && day === today
                ? rewardsNow(list, x.item, checks, [], today, freeMiss)
                : undefined,
          },
        ]),
      ),
    [list, checks, day, today, freeMiss],
  )
}
