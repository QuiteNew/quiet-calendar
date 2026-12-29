import { useMemo } from 'react'
import type { Checklist, DayChecks } from '../calendar/types'
import { rewardsNow, type RewardsNow } from '../streaks/rewards'
import { listStats, type ItemStats } from './stats'

/** How many days back each habit shows. */
const SHOWN_DAYS = 7

/** How a habit has been going, with its rewards when that is up to today. */
export type HabitRun = ItemStats & { rewards?: RewardsNow }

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
): Map<string, HabitRun> {
  return useMemo(
    () =>
      new Map(
        (list ? listStats(list, checks, [], today, SHOWN_DAYS, day) : []).map(
          (x) => [
            x.item.id,
            list && day === today
              ? {
                  ...x,
                  rewards: rewardsNow(
                    list,
                    x.item,
                    checks,
                    [],
                    today,
                    x.streak,
                  ),
                }
              : x,
          ],
        ),
      ),
    [list, checks, day, today],
  )
}
