import { addDays, dayKey, fromDayKey, weekdayOf } from '../calendar/dates.ts'
import type {
  Checklist,
  ChecklistItem,
  DayChecks,
  TimeBlock,
} from '../calendar/types.ts'
import {
  amountOn,
  doneOn,
  isActiveOn,
  isRestDay,
  itemsFrom,
  notedOn,
  ruleOn,
  spanOn,
} from './checklist.ts'
import { countsAsMiss, isWanted } from './perWeek.ts'
import { freeOn, monthOf, type FreeMiss } from '../streaks/freeMiss.ts'

/** How a day went for one item: done, missed, still open today, or not on. */
export type DayResult = 'done' | 'missed' | 'open' | null

export interface ItemStats {
  item: ChecklistItem
  /** The last `span` days, oldest first. */
  days: {
    day: string
    result: DayResult
    /** How far a counted habit got on a day it wasn't done, up to 1. */
    share?: number
    /** Missed without ending the streak, as the free miss of its month. */
    free?: boolean
  }[]
  /** Days done and days it could have been, among those. Today counts once done. */
  done: number
  counted: number
  /** Days in a row done up to now, not broken by a today still open. */
  streak: number
  /** The longest run of days done, ever. */
  best: number
  /** Whether the free miss of the last day's month was used. */
  freeUsed: boolean
  /** For a counted habit, how much was done a day, over the days counted. */
  average?: number
}

/** What `day` holds for every item of a list alike. */
interface ListDay {
  day: string
  checks: DayChecks[]
  /** The items on the list that day. */
  on: ChecklistItem[]
  /** Ids of the items ticked, or null for a goal, whose steps keep their own. */
  done: string[] | null
  rest: boolean
  /** Whether it isn't over yet, as today or a trip that still goes on. */
  open: boolean
}

/** What `list` holds on `day`, or null when it doesn't count that day. */
export function listDay(
  list: Checklist,
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  today: string,
): ListDay | null {
  if (day > today || !isActiveOn(list, day, blocks)) return null
  return {
    day,
    checks,
    on: itemsFrom(list, day, checks, blocks),
    done: list.kind === 'goal' ? null : doneOn(checks, list.id, day),
    rest: isRestDay(checks, list.id, day),
    open:
      day === today ||
      (list.kind === 'block' && spanOn(list, today, blocks)?.first === day),
  }
}

/** How `item` went on a day of its list. */
export function resultIn(
  listOnDay: ListDay | null,
  item: ChecklistItem,
): DayResult {
  if (!listOnDay || !listOnDay.on.includes(item)) return null
  const { day, done, checks } = listOnDay
  if (done ? done.includes(item.id) : !!item.doneOn && item.doneOn <= day) {
    return 'done'
  }
  // On a day off, what wasn't done doesn't count either way.
  if (listOnDay.rest) return null
  // One for a number of times a week isn't for every day of it.
  if (listOnDay.open) return isWanted(checks, item, day) ? 'open' : null
  return countsAsMiss(checks, item, day) ? 'missed' : null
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
  return resultIn(listDay(list, checks, blocks, day, today), item)
}

/** A streak while it is counted, from the first day on. */
export interface Run {
  run: number
  /** The last day missed that was free, being the first of its month. */
  free?: string
}

/** `before` after a day that went like `result`, on which a miss `isFree`. */
export function nextRun(
  before: Run,
  result: DayResult,
  day: string,
  isFree: (day: string) => boolean,
): Run {
  if (result === 'done') return { ...before, run: before.run + 1 }
  if (result !== 'missed') return before
  const used = before.free && monthOf(before.free) === monthOf(day)
  return isFree(day) && !used
    ? { run: before.run, free: day }
    : { ...before, run: 0 }
}

/**
 * Statistics for each item a list has had in the last `span` days, up to
 * `last` when looking back at an earlier day.
 */
export function listStats(
  list: Checklist,
  checks: DayChecks[],
  blocks: TimeBlock[],
  today: string,
  span = 30,
  last = today,
  freeMiss: FreeMiss = [],
): ItemStats[] {
  const end = fromDayKey(last)
  const recent = Array.from({ length: span }, (_, i) =>
    dayKey(addDays(end, i - span + 1)),
  )
  const items = list.items.filter(
    (item) => !item.until || item.until > recent[0],
  )
  if (items.length === 0) return []

  // Walk every day since the first item came, oldest first, for the runs.
  // Each day is looked up once for all items: once per item, twenty years
  // of a list of six took a tenth of a second.
  const isFree = freeOn(list, blocks, freeMiss)
  const runs = items.map((): Run => ({ run: 0 }))
  const best = items.map(() => 0)
  const free = items.map(() => new Set<string>())
  const first = items.reduce((a, x) => (x.since < a ? x.since : a), last)
  for (let d = fromDayKey(first); d <= end; d = addDays(d, 1)) {
    const day = dayKey(d)
    const listOnDay = listDay(list, checks, blocks, day, today)
    if (!listOnDay) continue
    items.forEach((item, i) => {
      runs[i] = nextRun(runs[i], resultIn(listOnDay, item), day, isFree)
      best[i] = Math.max(best[i], runs[i].run)
      if (runs[i].free === day) free[i].add(day)
    })
  }

  const lately = recent.map((day) => listDay(list, checks, blocks, day, today))
  return items.map((item, i) => {
    const goal = item.track?.goal
    const days = recent.map((day, j) => {
      const result = resultIn(lately[j], item)
      const share =
        goal && result && result !== 'done'
          ? amountOn(checks, item, day) / goal
          : undefined
      return {
        day,
        result,
        ...(share ? { share } : {}),
        ...(free[i].has(day) ? { free: true } : {}),
      }
    })
    const counted = days.filter(
      (x) => x.result === 'done' || x.result === 'missed',
    )
    const total = goal
      ? counted.reduce((n, x) => n + notedOn(checks, item, x.day), 0)
      : 0
    return {
      item,
      days,
      done: days.filter((x) => x.result === 'done').length,
      counted: counted.length,
      // A today still open leaves the run as it was yesterday.
      streak: runs[i].run,
      best: best[i],
      freeUsed: !!runs[i].free && monthOf(runs[i].free!) === monthOf(last),
      ...(goal && counted.length > 0
        ? { average: total / counted.length }
        : {}),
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
 * on it over the days of `stats`, from listStats, counting every item on
 * every day. It takes the statistics the view has already worked out. A habit
 * for a number of times a week is left out, as it is only missed at its end.
 */
export function weekdayShares(stats: ItemStats[]): WeekdayShare[] {
  const shares = Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    done: 0,
    counted: 0,
  }))
  for (const { item, days } of stats) {
    for (const { day, result } of days) {
      if (result !== 'done' && result !== 'missed') continue
      if (ruleOn(item, day).perWeek) continue
      const share = shares[weekdayOf(fromDayKey(day))]
      share.counted++
      if (result === 'done') share.done++
    }
  }
  return shares
}

/** How much was done, of what counted. */
export interface Share {
  done: number
  counted: number
}

/** What was done of what counted, in percent. */
export const percentOf = (x: Share) => Math.round((x.done / x.counted) * 100)

/**
 * How full a day is, in steps up to 4 for everything done, 0 being nothing done
 * and -1 a day without anything to do.
 */
export function fullness(done: number, counted: number): number {
  if (counted === 0) return -1
  if (done === 0) return 0
  if (done === counted) return 4
  return Math.min(3, 1 + Math.floor((done / counted) * 3))
}

/**
 * How `day` went over every list ticked each day: items done, items that
 * counted, which on today leaves out what is still open, and how many are.
 */
export function dayShare(
  lists: Checklist[],
  checks: DayChecks[],
  blocks: TimeBlock[],
  day: string,
  today: string,
): { done: number; counted: number; open: number } {
  let done = 0
  let counted = 0
  let open = 0
  for (const list of lists) {
    if (list.kind === 'goal') continue
    for (const item of list.items) {
      const result = resultOn(list, checks, blocks, item, day, today)
      if (result === 'done') done++
      if (result === 'done' || result === 'missed') counted++
      if (result === 'open') open++
    }
  }
  return { done, counted, open }
}

/**
 * How lists ticked each day went in the `span` days before the last `span`
 * days, to compare the two. Null when there was nothing to count then.
 */
export function shareBefore(
  lists: Checklist[],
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
    for (const list of lists) {
      const listOnDay = listDay(list, checks, blocks, day, today)
      for (const item of list.items) {
        const result = resultIn(listOnDay, item)
        if (result === 'done') done++
        if (result === 'done' || result === 'missed') counted++
      }
    }
  }
  return counted === 0 ? null : done / counted
}
