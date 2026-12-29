import { addDays, dayKey, fromDayKey, startOfWeek } from '../calendar/dates.ts'
import type { Checklist, DayChecks, TimeBlock } from '../calendar/types.ts'
import { inOrder } from '../checklists/checklist.ts'
import { dayShare, listStats, type ItemStats } from '../checklists/stats.ts'
import { freeMissOf } from '../streaks/freeMiss.ts'
import { KEPT_BLOCKS, keepsStreak, listOfBlock } from '../streaks/streaks.ts'

/*
 * A week to look back on: how much of the checklists was done on its days, and
 * how each thing on them went.
 */

/** The days of the week that `day` is in, as weeks start on this device. */
export function weekOf(day: string): string[] {
  const first = startOfWeek(fromDayKey(day))
  return Array.from({ length: 7 }, (_, i) => dayKey(addDays(first, i)))
}

/** The same day so many weeks later, or earlier for a number below 0. */
export const weeksAfter = (day: string, weeks: number): string =>
  dayKey(addDays(fromDayKey(day), 7 * weeks))

/** How much was done, of what counted. */
export interface Share {
  done: number
  counted: number
}

/** The items of one checklist, or the time blocks that keep a streak. */
export interface WeekGroup {
  id: string
  title: string
  items: ItemStats[]
}

export interface Week {
  /** Each day, with today's share out of everything on it. */
  days: (Share & { day: string })[]
  /** All of them together, without what is still open today. */
  total: Share
  /** The week before, if there was anything then. */
  before?: Share
  groups: WeekGroup[]
  /** Steps of goals that were done, by day. */
  steps: { id: string; day: string; title: string; goal: string }[]
}

const sum = (shares: Share[]): Share => ({
  done: shares.reduce((n, x) => n + x.done, 0),
  counted: shares.reduce((n, x) => n + x.counted, 0),
})

/** How the week of `day` went, by `today`. */
export function weekReview(
  checklists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  today: string,
): Week {
  const freeMiss = freeMissOf(checklists)
  const days = weekOf(day)
  const lists = inOrder(checklists)
  const daily = lists.filter((x) => x.kind !== 'goal')
  const kept = blocks.filter(keepsStreak).map(listOfBlock)
  const all = [...daily, ...kept]
  const shareOn = (x: string) => dayShare(all, checks, blocks, x, today)
  const shares = days.map(shareOn)
  const before = sum(weekOf(weeksAfter(day, -1)).map(shareOn))

  const statsOf = (list: Checklist) =>
    listStats(list, checks, blocks, today, 7, days[6], freeMiss)
      // Those that were for none of these days have nothing to show.
      .filter((x) => x.days.some((d) => d.result))
  return {
    days: shares.map(({ done, counted, open }, i) => ({
      day: days[i],
      done,
      counted: counted + open,
    })),
    total: sum(shares),
    ...(before.counted > 0 ? { before } : {}),
    groups: [
      ...daily.map((list) => ({
        id: list.id,
        title: list.title,
        items: statsOf(list).map((x) =>
          list.streak === false ? { ...x, streak: 0 } : x,
        ),
      })),
      {
        id: KEPT_BLOCKS,
        title: 'Time blocks',
        items: kept.flatMap(statsOf),
      },
    ].filter((x) => x.items.length > 0),
    steps: lists
      .filter((x) => x.kind === 'goal')
      .flatMap((goal) =>
        goal.items.flatMap(({ id, title, doneOn }) =>
          doneOn && days.includes(doneOn)
            ? [{ id, day: doneOn, title, goal: goal.title }]
            : [],
        ),
      )
      .sort((a, b) => (a.day < b.day ? -1 : 1)),
  }
}
