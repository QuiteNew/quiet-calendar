import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import { matches } from '../calendar/search.ts'
import type { DayChecks } from '../calendar/types.ts'
import { LINE, setText, textOn } from '../checklists/checklist.ts'

/*
 * One line about each day, to remember it by. They are kept as a day's record
 * like the top 3, under the name of a list that only has the time of the reminder.
 */

const TEXT = 'text'

export interface DayLine {
  day: string
  text: string
}

export const lineOn = (checks: DayChecks[], day: string): string =>
  textOn(checks, LINE, day, TEXT)

/** The checks with the line of `day` as `text`, or without it. */
export const setLine = (
  checks: DayChecks[],
  day: string,
  text: string,
  now = Date.now(),
): DayChecks[] =>
  // One line, also when several were pasted.
  setText(checks, LINE, day, TEXT, text.replace(/\s*[\r\n]+\s*/g, ' '), now)

/** Every line written for a day before `day`, the latest first. */
export const linesBefore = (checks: DayChecks[], day: string): DayLine[] =>
  checks
    .filter((x) => x.checklist === LINE && x.day < day)
    .map((x) => ({ day: x.day, text: lineOn(checks, x.day) }))
    .filter((x) => x.text)
    .sort((a, b) => (a.day < b.day ? 1 : -1))

/**
 * The days to list for a search: those with a line that has `query` in it. For
 * none it is every day with a line, and yesterday, which may have been
 * forgotten.
 */
export function daysToShow(
  checks: DayChecks[],
  today: string,
  query: string,
): string[] {
  const days = linesBefore(checks, today)
    .filter((x) => matches(query, x.text))
    .map((x) => x.day)
  const yesterday = dayKey(addDays(fromDayKey(today), -1))
  return query.trim() || days[0] === yesterday ? days : [yesterday, ...days]
}
