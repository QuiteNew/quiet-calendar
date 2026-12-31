import { addDays, dayKey, fromDayKey, weekdayOf } from '../calendar/dates.ts'
import type { ChecklistItem, DayChecks } from '../calendar/types.ts'
import { HABITS, doneOn, isRestDay, pauseOn, ruleOn } from './checklist.ts'

/*
 * Habits for a number of times a week, on any days. The week is always from
 * Monday to Sunday, whatever day the calendar starts on: that is set on each
 * device, and a streak has to come out the same on all of them.
 */

/** The days of the week `day` is in, from Monday on. */
function weekOf(day: string): string[] {
  const date = fromDayKey(day)
  const monday = addDays(date, -weekdayOf(date))
  return Array.from({ length: 7 }, (_, i) => dayKey(addDays(monday, i)))
}

const wasDone = (checks: DayChecks[], habit: ChecklistItem) => (day: string) =>
  doneOn(checks, HABITS, day).includes(habit.id)

/** How often the habit was done in the week of `day`, of how often it is for. */
export function weekSoFar(
  checks: DayChecks[],
  habit: ChecklistItem,
  day: string,
): { done: number; of: number } | null {
  const { perWeek } = ruleOn(habit, day)
  if (!perWeek) return null
  const done = weekOf(day).filter(wasDone(checks, habit)).length
  return { done, of: perWeek }
}

/** "2 of 3 this week", for the week of `day` as seen `today`. */
export function weekLabel(
  checks: DayChecks[],
  habit: ChecklistItem,
  day: string,
  today: string,
): string | undefined {
  const week = weekSoFar(checks, habit, day)
  if (!week) return undefined
  const { done, of } = week
  const which = weekOf(day).includes(today) ? 'this week' : 'that week'
  return done > of ? `${done} times ${which}` : `${done} of ${of} ${which}`
}

/** Whether a habit not done on `day` is still to do in its week, or that day. */
export function isWanted(
  checks: DayChecks[],
  habit: ChecklistItem,
  day: string,
): boolean {
  const week = weekSoFar(checks, habit, day)
  return !week || week.done < week.of
}

/**
 * Whether leaving the habit out on `day` is a miss. One for certain days always
 * is, and one for a number of times a week once too few days are left for them.
 * Left out all week, one for 3 times is missed on the last three days. A week
 * it only began in, was on hold or had days off in asks for fewer.
 */
export function countsAsMiss(
  checks: DayChecks[],
  habit: ChecklistItem,
  day: string,
): boolean {
  const { perWeek, from } = ruleOn(habit, day)
  if (!perWeek) return true
  const at = weekdayOf(fromDayKey(day))
  const left = 6 - at
  if (left >= perWeek) return false
  const week = weekOf(day)
  const open = week.filter(
    (x) => x >= from && !pauseOn(habit, x) && !isRestDay(checks, HABITS, x),
  )
  const asked = Math.ceil((perWeek * open.length) / 7)
  const done = week.slice(0, at).filter(wasDone(checks, habit)).length
  return done + left < asked
}
