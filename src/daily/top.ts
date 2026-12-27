import { addDays, dayKey, fromDayKey } from '../calendar/dates.ts'
import type { DayChecks } from '../calendar/types.ts'
import { recordFor, setText, textOn } from '../checklists/checklist.ts'

/*
 * The three things that matter most on a day. They are kept as a day's record
 * like the ticks of a checklist, under a name no list has, with a text for
 * each of its three places.
 */

export const TOP = 'top'

/** The places, in order, with what an empty one says. */
export const PLACES = [
  { id: '1', hint: 'The one thing' },
  { id: '2', hint: 'Then this' },
  { id: '3', hint: 'And this' },
]

export interface TopItem {
  id: string
  hint: string
  /** What is to be done, or nothing for an empty place. */
  text: string
  done: boolean
}

/** The three places on `day`, also the empty ones. */
export const topOn = (checks: DayChecks[], day: string): TopItem[] =>
  PLACES.map((place) => ({
    ...place,
    text: textOn(checks, TOP, day, place.id),
    done: !!recordFor(checks, TOP, day)?.done.includes(place.id),
  }))

/** What was left undone the day before `day`, while `day` has nothing yet. */
export function leftFromBefore(checks: DayChecks[], day: string): string[] {
  if (topOn(checks, day).some((x) => x.text)) return []
  const before = dayKey(addDays(fromDayKey(day), -1))
  return topOn(checks, before)
    .filter((x) => x.text && !x.done)
    .map((x) => x.text)
}

/** The checks with `texts` as the first places of `day`. */
export const setTop = (
  checks: DayChecks[],
  day: string,
  texts: string[],
  now = Date.now(),
): DayChecks[] =>
  texts
    .slice(0, PLACES.length)
    .reduce(
      (c, text, i) => setText(c, TOP, day, PLACES[i].id, text, now),
      checks,
    )
