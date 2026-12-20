import { addDays, dayKey, fromDayKey, weekdayOf } from '../calendar/dates.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import { isActiveOn, isDone, isRestDay, itemsOn } from './checklist.ts'

/** How a day went for one item: done, missed, still open today, or not on. */
export type DayResult = 'done' | 'missed' | 'open' | null

export interface ItemStats {
  item: ChecklistItem
  /** The last `span` days, oldest first. */
  days: { day: string; result: DayResult }[]
  /** Days done and days it could have been, among those. Today counts once done. */
  done: number
  counted: number
  /** Days in a row done up to now, not broken by a today still open. */
  streak: number
  /** The longest run of days done, ever. */
  best: number
}

/** How `item` went on `day`. */
export function resultOn(
  list: Checklist,
  checks: DayChecks[],
  blocks: TimeBlock[],
  item: ChecklistItem,
  day: string,
  today: string,
): DayResult {
  if (day > today || !isActiveOn(list, day, blocks)) return null
  if (!itemsOn(list, day).includes(item)) return null
  if (isDone(list, checks, item, day)) return 'done'
  // On a day off, what wasn't done doesn't count either way.
  if (isRestDay(checks, list.id, day)) return null
  return day === today ? 'open' : 'missed'
}

/** Statistics for each item a list has had in the last `span` days. */
export function listStats(
  list: Checklist,
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
  span = 30,
): ItemStats[] {
  const end = fromDayKey(today)
  const recent = Array.from({ length: span }, (_, i) =>
    dayKey(addDays(end, i - span + 1)),
  )
  return list.items
    .filter((item) => !item.until || item.until > recent[0])
    .map((item) => {
      const result = (day: string) =>
        resultOn(list, checks, blocks, item, day, today)
      const days = recent.map((day) => ({ day, result: result(day) }))

      // Walk every day it was on the list, oldest first, for the runs.
      let run = 0
      let best = 0
      for (let d = fromDayKey(item.since); d <= end; d = addDays(d, 1)) {
        const r = result(dayKey(d))
        if (r === 'done') best = Math.max(best, ++run)
        else if (r === 'missed') run = 0
      }
      // A today still open leaves the run as it was yesterday.
      const streak = run

      return {
        item,
        days,
        done: days.filter((x) => x.result === 'done').length,
        counted: days.filter(
          (x) => x.result === 'done' || x.result === 'missed',
        ).length,
        streak,
        best,
      }
    })
}

/** Items left unticked on one day, list by list. */
export interface MissedDay {
  day: string
  missed: { list: Checklist; item: ChecklistItem }[]
}

/** How many days back the Missed view looks. */
export const MISSED_SPAN = 7

/** How many items were missed lately, and goals are overdue, in all. */
export function missedCount(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
): number {
  const days = missedDays(lists, checks, blocks, today, MISSED_SPAN)
  return (
    days.reduce((n, x) => n + x.missed.length, 0) +
    overdueGoals(lists, today).length
  )
}

/**
 * What wasn't ticked on each of the `span` days before today, newest first,
 * leaving out days with nothing missed. Today isn't over, so it isn't here.
 */
export function missedDays(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
  span = 7,
): MissedDay[] {
  const end = fromDayKey(today)
  const days = Array.from({ length: span }, (_, i) =>
    dayKey(addDays(end, -1 - i)),
  )
  const daily = lists.filter((x) => x.kind !== 'goal')
  return days
    .map((day) => ({
      day,
      missed: daily.flatMap((list) =>
        list.items
          .filter(
            (item) =>
              resultOn(list, checks, blocks, item, day, today) === 'missed',
          )
          .map((item) => ({ list, item })),
      ),
    }))
    .filter((x) => x.missed.length > 0)
}

/** Goals past their deadline with steps not done. */
export function overdueGoals(lists: Checklist[], today: string): Checklist[] {
  return lists.filter(
    (x) =>
      x.kind === 'goal' &&
      x.to! < today &&
      x.items.some((item) => !item.until && !item.doneOn),
  )
}

/** How a list went on one weekday over a period: days done of days counted. */
export interface WeekdayShare {
  /** Monday = 0 … Sunday = 6, as stored on entries. */
  weekday: number
  done: number
  counted: number
}

/**
 * For each weekday, how often the items of a list ticked each day were done
 * on it over the last `span` days, counting every item on every day.
 */
export function weekdayShares(
  list: Checklist,
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
  span = 30,
): WeekdayShare[] {
  const shares = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    done: 0,
    counted: 0,
  }))
  for (const stats of listStats(list, checks, blocks, today, span)) {
    for (const { day, result } of stats.days) {
      if (result !== 'done' && result !== 'missed') continue
      const share = shares[weekdayOf(fromDayKey(day))]
      share.counted++
      if (result === 'done') share.done++
    }
  }
  return shares
}

/**
 * How `day` went over every list ticked each day: items done, and items that
 * counted, which on today leaves out what is still open.
 */
export function dayShare(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  today: string,
): { done: number; counted: number } {
  let done = 0
  let counted = 0
  for (const list of lists) {
    if (list.kind === 'goal') continue
    for (const item of list.items) {
      const result = resultOn(list, checks, blocks, item, day, today)
      if (result === 'done') done++
      if (result === 'done' || result === 'missed') counted++
    }
  }
  return { done, counted }
}

/**
 * How a list ticked each day went in the `span` days before the last `span`
 * days, to compare the two. Null when there was nothing to count then.
 */
export function shareBefore(
  list: Checklist,
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
  span: number,
): number | null {
  const end = addDays(fromDayKey(today), -span)
  let done = 0
  let counted = 0
  for (let i = 0; i < span; i++) {
    const day = dayKey(addDays(end, -i))
    for (const item of list.items) {
      const result = resultOn(list, checks, blocks, item, day, today)
      if (result === 'done') done++
      if (result === 'done' || result === 'missed') counted++
    }
  }
  return counted === 0 ? null : done / counted
}
