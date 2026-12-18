import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import { isActiveOn, isDone, itemsOn } from './checklist.ts'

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
