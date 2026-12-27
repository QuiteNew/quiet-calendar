import type { DayChecks } from '../calendar/types.ts'
import { setText, textOn } from '../checklists/checklist.ts'

/*
 * One line about each day, to remember it by. They are kept as a day's record
 * like the top 3, under a name no list has.
 */

export const LINE = 'line'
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
